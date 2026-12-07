import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {runOfflineTopologicalEtl} from './etl_sqlite_to_pg.ts';
import {
  extractSchemaFromDbTs,
  generatePostgresSchemaSql,
  translateSqliteQueryToPostgres,
  validatePostgresDdlSafety,
} from './pg_schema.ts';
import {
  checkMediaReadAccess,
  CloudflareR2S3Driver,
  startMockR2Server,
} from './storage_driver.ts';
import {
  buildSyntheticSqliteSandbox,
  createSyntheticMp4Buffer,
  createSyntheticPngBuffer,
} from './synthetic_fixtures.ts';

export interface Stage1LabSummary {
  sandboxRoot: string;
  tablesCount: number;
  indexesCount: number;
  pgDdlValid: boolean;
  etlParityPassed: boolean;
  totalRowsMigrated: number;
  r2UploadVerified: boolean;
  privacyGateVerified: boolean;
}

export async function runStage1Experiment(): Promise<Stage1LabSummary> {
  const sandboxRoot = `/tmp/ficg_stage1_lab_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  fs.mkdirSync(sandboxRoot, {recursive: true});

  const mockR2 = await startMockR2Server(path.join(sandboxRoot, 'r2_bucket_store'));

  try {
    // 1. Extract live schema (read-only) and verify Neon/PostgreSQL DDL + query translation
    const extracted = extractSchemaFromDbTs();
    const pgSql = generatePostgresSchemaSql(extracted);
    const ddlSafety = validatePostgresDdlSafety(pgSql);
    if (!ddlSafety.valid) {
      throw new Error(`Invalid Postgres DDL: ${ddlSafety.issues.join('; ')}`);
    }

    const sampleReplace = translateSqliteQueryToPostgres(
      'INSERT OR REPLACE INTO follow_requests (id, requester_id, target_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
      {follow_requests: ['requester_id', 'target_id']}
    );
    if (!sampleReplace.includes('ON CONFLICT (requester_id, target_id) DO UPDATE SET')) {
      throw new Error(`Unexpected query translation output: ${sampleReplace}`);
    }

    // 2. Build completely synthetic SQLite DB inside /tmp
    const fixture = buildSyntheticSqliteSandbox(sandboxRoot);

    // 3. Verify topological ETL & 100% data parity across all 73 tables
    const etl = runOfflineTopologicalEtl(fixture.sqliteDbPath, extracted);
    if (!etl.parityPassed) {
      throw new Error(`ETL parity failed: ${etl.fkIntegrityErrors.join('; ')}`);
    }

    // 4. Exercise Cloudflare R2 driver against local mock server in /tmp
    const r2 = new CloudflareR2S3Driver({
      endpoint: mockR2.endpoint,
      bucket: 'ficg-lab-media',
      accessKeyId: 'LAB_ACCESS_KEY_ONLY',
      secretAccessKey: 'LAB_SECRET_KEY_ONLY',
    });

    const pngBuf = createSyntheticPngBuffer();
    const mp4Buf = createSyntheticMp4Buffer();
    const upPng = await r2.putObject('lab-draft-preview.png', pngBuf, 'image/png');
    const upMp4 = await r2.putObject('lab-public-clip.mp4', mp4Buf, 'video/mp4');
    const headPng = await r2.headObject('lab-draft-preview.png');
    const gotMp4 = await r2.getObject('lab-public-clip.mp4');

    const r2UploadVerified =
      upPng.storageProvider === 'cloudflare-r2' &&
      upPng.publicOrGatewayUrl === '/uploads/lab-draft-preview.png' &&
      Boolean(headPng?.exists) &&
      Boolean(gotMp4 && gotMp4.body.equals(mp4Buf));

    // 5. Verify FICG privacy rules before issuing signed R2 URLs
    const db = new DatabaseSync(fixture.sqliteDbPath, {readOnly: true});
    let privacyGateVerified = false;
    try {
      const draftOwner = checkMediaReadAccess(db, fixture.mediaPaths.draftPngUrl, fixture.users.adultId);
      const draftStranger = checkMediaReadAccess(db, fixture.mediaPaths.draftPngUrl, fixture.users.strangerId);
      const minorFriend = checkMediaReadAccess(db, fixture.mediaPaths.minorPostUrl, fixture.users.friendId);
      const minorStranger = checkMediaReadAccess(db, fixture.mediaPaths.minorPostUrl, fixture.users.strangerId);
      const minorAnon = checkMediaReadAccess(db, fixture.mediaPaths.minorPostUrl, null);
      privacyGateVerified =
        draftOwner.allowed &&
        !draftStranger.allowed &&
        minorFriend.allowed &&
        !minorStranger.allowed &&
        !minorAnon.allowed;
    } finally {
      db.close();
    }

    await r2.deleteObject('lab-public-clip.mp4');

    return {
      sandboxRoot,
      tablesCount: extracted.tables.length,
      indexesCount: extracted.indexes.length,
      pgDdlValid: ddlSafety.valid,
      etlParityPassed: etl.parityPassed,
      totalRowsMigrated: etl.totalRowsMigrated,
      r2UploadVerified,
      privacyGateVerified,
    };
  } finally {
    await mockR2.close();
    fs.rmSync(sandboxRoot, {recursive: true, force: true});
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runStage1Experiment()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
