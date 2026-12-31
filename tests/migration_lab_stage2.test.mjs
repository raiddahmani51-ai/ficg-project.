import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {Pool} from 'pg';
import {
  assertSafePostgresSchemaName,
  createLocalMockPgExecutor,
  runStage2LiveWhenAuthorized,
  runStage2LocalExperiment,
  runStage2NeonSchemaAndEtl,
} from '../migration_lab/run_stage2_lab.ts';
import {
  checkMediaReadAccess,
  startMockSupabaseStorageServer,
  SupabaseStorageDriver,
} from '../migration_lab/storage_driver.ts';
import {
  buildSyntheticSqliteSandbox,
  createSyntheticMp4Buffer,
  createSyntheticPngBuffer,
} from '../migration_lab/synthetic_fixtures.ts';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

test('Stage 2 isolated Neon schema + Supabase Storage lab passes locally without secrets or modifying data/ficg.db', async () => {
  const originalDbPath = path.resolve(process.cwd(), 'data/ficg.db');
  const originalDbExists = fs.existsSync(originalDbPath);
  const baselineSha = originalDbExists ? sha256File(originalDbPath) : null;

  assert.equal(typeof Pool, 'function', 'pg Pool should be installed and importable');

  // 1. Live execution guard must block external runs without explicit STAGE2_ALLOW_LIVE=1
  await assert.rejects(() => runStage2LiveWhenAuthorized(), /Live Stage 2 execution blocked/);

  // 2. Schema isolation guard must reject public or unsafe schema names
  assert.throws(() => assertSafePostgresSchemaName('public'), /Refusing unsafe PostgreSQL schema name/);
  assert.throws(() => assertSafePostgresSchemaName('ficg_stage2_lab_1; DROP TABLE users'), /Refusing unsafe/);
  assert.equal(assertSafePostgresSchemaName('ficg_stage2_lab_test_1'), 'ficg_stage2_lab_test_1');

  // 3. Test Neon schema isolation, transaction rollback on error, and 73-table ETL parity locally
  const sandboxRoot = `/tmp/ficg_stage2_test_${Date.now()}`;
  const fixture = buildSyntheticSqliteSandbox(sandboxRoot);
  const mockSupa = await startMockSupabaseStorageServer(path.join(sandboxRoot, 'supabase_bucket'));

  try {
    const mockPg = createLocalMockPgExecutor();
    const schemaName = 'ficg_stage2_lab_unit_1';
    const pgRes = await runStage2NeonSchemaAndEtl(mockPg.executor, fixture.sqliteDbPath, schemaName);
    const pgState = mockPg.getState();

    assert.equal(pgRes.schemaName, schemaName);
    assert.equal(pgRes.tablesCreated, 73);
    assert.equal(pgRes.indexesCreated, 29);
    assert.ok(pgRes.rowsMigrated >= 25);
    assert.equal(pgRes.parityMatched, true);
    assert.equal(pgRes.onConflictTested, true);
    assert.equal(pgRes.cleanedUp, true);
    assert.equal(pgState.transactions.begun, 1);
    assert.equal(pgState.transactions.committed, 1);
    assert.equal(pgState.transactions.rolledBack, 0);
    assert.deepEqual(pgState.droppedSchemas, [schemaName]);

    // Rollback check if a query fails mid-transaction
    const failingExecutor = {
      async query(sql, params) {
        if (/^INSERT INTO\s+community_posts/i.test(sql.trim())) {
          throw new Error('SIMULATED_PG_INSERT_FAILURE');
        }
        return mockPg.executor.query(sql, params);
      },
    };
    await assert.rejects(
      () => runStage2NeonSchemaAndEtl(failingExecutor, fixture.sqliteDbPath, 'ficg_stage2_lab_rollback'),
      /SIMULATED_PG_INSERT_FAILURE/
    );
    assert.equal(mockPg.getState().transactions.rolledBack, 1);
    assert.ok(mockPg.getState().droppedSchemas.includes('ficg_stage2_lab_rollback'));

    // 4. Test Supabase Storage driver security & lifecycle against local mock server
    assert.throws(
      () =>
        new SupabaseStorageDriver({
          projectUrl: 'https://demo-project.supabase.co',
          bucket: 'ficg-stage2-lab',
          apiKey: 'dummy',
        }),
      /refuses external Supabase endpoint/
    );
    assert.throws(
      () =>
        new SupabaseStorageDriver({
          projectUrl: 'http://demo-project.supabase.co',
          bucket: 'ficg-stage2-lab',
          apiKey: 'dummy',
          allowRemote: true,
        }),
      /must use HTTPS/
    );

    const supa = new SupabaseStorageDriver({
      projectUrl: mockSupa.projectUrl,
      bucket: 'ficg-stage2-lab',
      apiKey: 'LAB_SUPABASE_KEY_ONLY',
      objectPrefix: 'stage2-unit',
    });

    const fakeBytes = Buffer.from('invalid-file-signature-payload');
    await assert.rejects(() => supa.putObject('fake.png', fakeBytes, 'image/png'), /INVALID_MEDIA_SIGNATURE/);

    const pngBuf = createSyntheticPngBuffer();
    const mp4Buf = createSyntheticMp4Buffer();
    const upPng = await supa.putObject('unit-draft.png', pngBuf, 'image/png');
    const upMp4 = await supa.putObject('unit-clip.mp4', mp4Buf, 'video/mp4');
    assert.equal(upPng.publicOrGatewayUrl, '/uploads/unit-draft.png');
    assert.equal(upMp4.mediaType, 'video');

    const headMp4 = await supa.headObject('unit-clip.mp4');
    assert.equal(headMp4?.exists, true);
    assert.equal(headMp4?.sizeBytes, mp4Buf.length);

    const gotPng = await supa.getObject('unit-draft.png');
    assert.ok(gotPng?.body.equals(pngBuf));

    const signedUrl = await supa.createRemoteSignedReadUrl('unit-draft.png', 120);
    const okSignedRes = await fetch(signedUrl);
    assert.equal(okSignedRes.status, 200);
    const badSignedRes = await fetch(`${signedUrl}tamper`);
    assert.equal(badSignedRes.status, 403);

    // Local signed helper check (valid, tampered, expired)
    const localSigned = supa.createSignedReadUrl('unit-draft.png', 60);
    assert.equal(supa.verifySignedReadUrl(localSigned).valid, true);
    assert.equal(supa.verifySignedReadUrl(localSigned, Date.now() + 120_000).reason, 'EXPIRED_URL');

    assert.equal(await supa.deleteObject('unit-clip.mp4'), true);
    assert.equal(await supa.headObject('unit-clip.mp4'), null);

    // 5. Privacy gate enforcement check
    const synthDb = new DatabaseSync(fixture.sqliteDbPath, {readOnly: true});
    try {
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.draftPngUrl, fixture.users.adultId).allowed, true);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.draftPngUrl, fixture.users.strangerId).status, 403);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.minorPostUrl, fixture.users.friendId).allowed, true);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.minorPostUrl, null).status, 403);
    } finally {
      synthDb.close();
    }

    // 6. Full end-to-end Stage 2 local runner
    const full = await runStage2LocalExperiment();
    assert.equal(full.mode, 'local-isolated');
    assert.equal(full.tablesCreated, 73);
    assert.equal(full.indexesCreated, 29);
    assert.equal(full.parityMatched, true);
    assert.equal(full.onConflictTested, true);
    assert.equal(full.supabaseStorageTested, true);
    assert.equal(full.privacyGateVerified, true);
    assert.equal(full.cleanedUp, true);
  } finally {
    await mockSupa.close();
    fs.rmSync(sandboxRoot, {recursive: true, force: true});
  }

  // 7. Confirm Stage 2 source files do NOT invoke Cloudflare R2
  const stage2Src = fs.readFileSync('migration_lab/run_stage2_lab.ts', 'utf8');
  assert.doesNotMatch(stage2Src, /CloudflareR2S3Driver|r2\.cloudflarestorage\.com/);

  // 8. Verify original data/ficg.db remained untouched byte-for-byte
  if (originalDbExists) {
    const afterSha = sha256File(originalDbPath);
    assert.equal(afterSha, baselineSha, 'Original data/ficg.db was modified unexpectedly');
    const origDb = new DatabaseSync(originalDbPath, {readOnly: true});
    try {
      const res = origDb.prepare('PRAGMA integrity_check').get();
      assert.equal(res.integrity_check, 'ok');
    } finally {
      origDb.close();
    }
  }
});
