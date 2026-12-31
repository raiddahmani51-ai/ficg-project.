import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {computeTopologicalTableOrder, runOfflineTopologicalEtl} from '../migration_lab/etl_sqlite_to_pg.ts';
import {
  extractSchemaFromDbTs,
  generatePostgresSchemaSql,
  translateSqliteQueryToPostgres,
  validatePostgresDdlSafety,
} from '../migration_lab/pg_schema.ts';
import {runStage1Experiment} from '../migration_lab/run_stage1_lab.ts';
import {
  checkMediaReadAccess,
  CloudflareR2S3Driver,
  LocalTempStorageDriver,
  startMockR2Server,
} from '../migration_lab/storage_driver.ts';
import {
  assertIsolatedTmpPath,
  buildSyntheticSqliteSandbox,
  createSyntheticMp4Buffer,
  createSyntheticPngBuffer,
} from '../migration_lab/synthetic_fixtures.ts';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

test('Stage 1 isolated PostgreSQL & Cloudflare R2 migration lab passes and leaves original data/ficg.db untouched', async () => {
  const originalDbPath = path.resolve(process.cwd(), 'data/ficg.db');
  const originalDbExists = fs.existsSync(originalDbPath);
  const baselineSha = originalDbExists ? sha256File(originalDbPath) : null;

  // 1. Verify schema extraction & PostgreSQL DDL conversion
  const extracted = extractSchemaFromDbTs();
  assert.equal(extracted.tables.length, 75, `Expected 75 tables, got ${extracted.tables.length}`);
  assert.equal(extracted.indexes.length, 29, `Expected 29 explicit indexes, got ${extracted.indexes.length}`);

  const usersTable = extracted.tables.find((t) => t.name === 'users');
  assert.ok(usersTable?.columns.some((c) => c.name === 'birth_year'));
  assert.ok(usersTable?.columns.some((c) => c.name === 'token_version'));

  const mediaTable = extracted.tables.find((t) => t.name === 'media_assets');
  const fileSizeCol = mediaTable?.columns.find((c) => c.name === 'file_size_bytes');
  assert.equal(fileSizeCol?.pgType, 'BIGINT');

  const pgSql = generatePostgresSchemaSql(extracted);
  const safety = validatePostgresDdlSafety(pgSql);
  assert.equal(safety.valid, true, safety.issues.join('; '));

  // Verify SQLite-to-PostgreSQL query translation rules
  assert.equal(
    translateSqliteQueryToPostgres('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)'),
    'INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING'
  );
  assert.equal(
    translateSqliteQueryToPostgres(
      'INSERT OR REPLACE INTO store_reviews (id, store_id, reviewer_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      {store_reviews: ['store_id', 'reviewer_id']}
    ),
    'INSERT INTO store_reviews (id, store_id, reviewer_id, rating, comment, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (store_id, reviewer_id) DO UPDATE SET id = EXCLUDED.id, rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = EXCLUDED.created_at'
  );

  // 2. Verify sandbox path confinement refuses workspace/production paths
  assert.throws(() => assertIsolatedTmpPath('data/ficg.db'), /Refusing non-\/tmp path/);
  assert.throws(() => buildSyntheticSqliteSandbox('./data'), /Refusing non-\/tmp path/);

  // 3. Build synthetic /tmp DB & verify topological ETL across all 75 tables
  const sandboxRoot = `/tmp/ficg_stage1_unit_${Date.now()}`;
  const fixture = buildSyntheticSqliteSandbox(sandboxRoot);
  const mockR2 = await startMockR2Server(path.join(sandboxRoot, 'r2_mock'));

  try {
    const topo = computeTopologicalTableOrder(extracted.tables);
    assert.equal(topo.order.length, 75);
    assert.ok(topo.order.indexOf('users') < topo.order.indexOf('community_posts'));
    assert.ok(topo.order.indexOf('community_posts') < topo.order.indexOf('post_comments'));
    assert.ok(topo.order.indexOf('short_videos') < topo.order.indexOf('video_comments'));
    assert.ok(topo.selfReferencingTables.includes('post_comments'));
    assert.ok(topo.selfReferencingTables.includes('video_comments'));

    const parity = runOfflineTopologicalEtl(fixture.sqliteDbPath, extracted);
    assert.equal(parity.parityPassed, true, parity.fkIntegrityErrors.join('; '));
    assert.equal(parity.totalTables, 75);
    assert.ok(parity.totalRowsMigrated >= 25);
    assert.equal(parity.fkIntegrityErrors.length, 0);

    // 4. Unified MediaStorageDriver: refuse real external endpoints in Stage 1 lab
    assert.throws(
      () =>
        new CloudflareR2S3Driver({
          endpoint: 'https://account123.r2.cloudflarestorage.com',
          bucket: 'ficg-prod',
          accessKeyId: 'x',
          secretAccessKey: 'y',
        }),
      /refuses external R2 network endpoint/
    );

    const r2Driver = new CloudflareR2S3Driver({
      endpoint: mockR2.endpoint,
      bucket: 'ficg-stage1-bucket',
      accessKeyId: 'LAB_KEY_ID',
      secretAccessKey: 'LAB_SECRET_KEY',
    });
    const localDriver = new LocalTempStorageDriver(path.join(sandboxRoot, 'local_driver'));

    const fakeBytes = Buffer.from('not-a-valid-png-or-mp4-header-payload');
    await assert.rejects(() => r2Driver.putObject('bad.png', fakeBytes, 'image/png'), /INVALID_MEDIA_SIGNATURE/);
    await assert.rejects(() => r2Driver.putObject('bad.exe', fakeBytes, 'application/x-msdownload'), /UNSUPPORTED_MEDIA_TYPE/);
    await assert.rejects(() => localDriver.putObject('empty.png', Buffer.alloc(0), 'image/png'), /EMPTY_MEDIA_FILE/);

    const pngBuf = createSyntheticPngBuffer();
    const mp4Buf = createSyntheticMp4Buffer();

    for (const driver of [localDriver, r2Driver]) {
      const upImg = await driver.putObject('sample.png', pngBuf, 'image/png');
      assert.equal(upImg.publicOrGatewayUrl, '/uploads/sample.png');
      assert.equal(upImg.mediaType, 'image');

      const upVid = await driver.putObject('sample.mp4', mp4Buf, 'video/mp4');
      assert.equal(upVid.mediaType, 'video');

      const headVid = await driver.headObject('sample.mp4');
      assert.equal(headVid?.exists, true);
      assert.equal(headVid?.sizeBytes, mp4Buf.length);

      const gotImg = await driver.getObject('sample.png');
      assert.ok(gotImg?.body.equals(pngBuf));

      // Signed URL validation (valid, tampered, expired)
      const signed = driver.createSignedReadUrl('sample.png', 120);
      assert.equal(driver.verifySignedReadUrl(signed).valid, true);
      assert.equal(driver.verifySignedReadUrl(`${signed}tamper`).valid, false);
      assert.equal(driver.verifySignedReadUrl(signed, Date.now() + 200_000).reason, 'EXPIRED_URL');

      assert.equal(await driver.deleteObject('sample.mp4'), true);
      assert.equal(await driver.headObject('sample.mp4'), null);
    }

    // 5. Privacy gate before issuing R2 signed URLs
    const synthDb = new DatabaseSync(fixture.sqliteDbPath, {readOnly: true});
    try {
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.draftPngUrl, fixture.users.adultId).allowed, true);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.draftPngUrl, fixture.users.strangerId).status, 403);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.draftPngUrl, null).status, 403);

      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.minorPostUrl, fixture.users.minorId).allowed, true);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.minorPostUrl, fixture.users.friendId).allowed, true);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.minorPostUrl, fixture.users.strangerId).status, 403);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.minorPostUrl, null).status, 403);

      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.privateAvatarUrl, fixture.users.friendId).allowed, true);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.privateAvatarUrl, fixture.users.strangerId).status, 403);

      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.publicClipUrl, fixture.users.strangerId).status, 403);
      assert.equal(checkMediaReadAccess(synthDb, fixture.mediaPaths.publicClipUrl, fixture.users.friendId).allowed, true);
    } finally {
      synthDb.close();
    }

    // 6. Full end-to-end Stage 1 runner
    const summary = await runStage1Experiment();
    assert.equal(summary.tablesCount, 75);
    assert.equal(summary.pgDdlValid, true);
    assert.equal(summary.etlParityPassed, true);
    assert.equal(summary.r2UploadVerified, true);
    assert.equal(summary.privacyGateVerified, true);
    assert.equal(fs.existsSync(summary.sandboxRoot), false, 'Temp sandbox should auto-clean');
  } finally {
    await mockR2.close();
    fs.rmSync(sandboxRoot, {recursive: true, force: true});
  }

  // 7. Original data/ficg.db must be byte-for-byte identical & intact
  if (originalDbExists) {
    const afterSha = sha256File(originalDbPath);
    assert.equal(afterSha, baselineSha, 'Original data/ficg.db hash changed unexpectedly');
    const origCheck = new DatabaseSync(originalDbPath, {readOnly: true});
    try {
      const integ = origCheck.prepare('PRAGMA integrity_check').get();
      assert.equal(integ.integrity_check, 'ok');
    } finally {
      origCheck.close();
    }
  }
});
