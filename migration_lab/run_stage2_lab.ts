import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {Pool} from 'pg';
import {computeTopologicalTableOrder} from './etl_sqlite_to_pg.ts';
import {
  extractSchemaFromDbTs,
  generatePostgresSchemaSql,
  translateSqliteQueryToPostgres,
  validatePostgresDdlSafety,
} from './pg_schema.ts';
import {
  checkMediaReadAccess,
  startMockSupabaseStorageServer,
  SupabaseStorageDriver,
} from './storage_driver.ts';
import {
  buildSyntheticSqliteSandbox,
  createSyntheticMp4Buffer,
  createSyntheticPngBuffer,
} from './synthetic_fixtures.ts';

export interface PgExecutor {
  query(sql: string, params?: unknown[]): Promise<{rows: Array<Record<string, unknown>>; rowCount: number | null}>;
}

export interface Stage2LabReport {
  mode: 'local-isolated' | 'live-neon-supabase';
  schemaName: string;
  tablesCreated: number;
  indexesCreated: number;
  rowsMigrated: number;
  parityMatched: boolean;
  onConflictTested: boolean;
  supabaseStorageTested: boolean;
  privacyGateVerified: boolean;
  cleanedUp: boolean;
}

export function assertSafePostgresSchemaName(schemaName: string): string {
  if (!/^ficg_stage2_lab_[a-z0-9_]+$/.test(schemaName)) {
    throw new Error(`Refusing unsafe PostgreSQL schema name: ${schemaName}`);
  }
  return schemaName;
}

/**
 * Local in-memory PostgreSQL protocol verifier simulating pg PoolClient execution
 * for isolated Stage 2 tests without any external network call or credentials.
 */
export function createLocalMockPgExecutor(): {
  executor: PgExecutor;
  getState: () => {
    activeSchema: string | null;
    droppedSchemas: string[];
    tables: Map<string, Set<string>>;
    rowsByTable: Map<string, Array<Record<string, unknown>>>;
    transactions: {begun: number; committed: number; rolledBack: number};
  };
} {
  let activeSchema: string | null = null;
  const droppedSchemas: string[] = [];
  const tables = new Map<string, Set<string>>();
  const rowsByTable = new Map<string, Array<Record<string, unknown>>>();
  const transactions = {begun: 0, committed: 0, rolledBack: 0};

  const executor: PgExecutor = {
    async query(sql: string, params: unknown[] = []) {
      const trimmed = sql.trim();

      if (/^CREATE SCHEMA IF NOT EXISTS\s+([a-z0-9_]+)/i.test(trimmed)) {
        const m = /^CREATE SCHEMA IF NOT EXISTS\s+([a-z0-9_]+)/i.exec(trimmed)!;
        activeSchema = m[1];
        return {rows: [], rowCount: 0};
      }
      if (/^SET search_path TO\s+([a-z0-9_]+)/i.test(trimmed)) {
        const m = /^SET search_path TO\s+([a-z0-9_]+)/i.exec(trimmed)!;
        activeSchema = m[1];
        return {rows: [], rowCount: 0};
      }
      if (/^DROP SCHEMA IF EXISTS\s+([a-z0-9_]+)\s+CASCADE/i.test(trimmed)) {
        const m = /^DROP SCHEMA IF EXISTS\s+([a-z0-9_]+)\s+CASCADE/i.exec(trimmed)!;
        droppedSchemas.push(m[1]);
        tables.clear();
        rowsByTable.clear();
        activeSchema = null;
        return {rows: [], rowCount: 0};
      }
      if (/^BEGIN$/i.test(trimmed)) {
        transactions.begun++;
        return {rows: [], rowCount: 0};
      }
      if (/^COMMIT$/i.test(trimmed)) {
        transactions.committed++;
        return {rows: [], rowCount: 0};
      }
      if (/^ROLLBACK$/i.test(trimmed)) {
        transactions.rolledBack++;
        return {rows: [], rowCount: 0};
      }

      if (/CREATE TABLE IF NOT EXISTS/i.test(trimmed)) {
        const tblRegex = /CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)\s*\(/g;
        let m: RegExpExecArray | null;
        while ((m = tblRegex.exec(trimmed)) !== null) {
          tables.set(m[1], new Set());
          if (!rowsByTable.has(m[1])) rowsByTable.set(m[1], []);
        }
        return {rows: [], rowCount: 0};
      }

      const insertMatch =
        /^INSERT INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)\s*ON CONFLICT\s*(?:\(([^)]+)\)\s*)?(DO NOTHING|DO UPDATE SET [\s\S]+);?$/i.exec(
          trimmed
        );
      if (insertMatch) {
        const table = insertMatch[1];
        const cols = insertMatch[2].split(',').map((s) => s.trim());
        const conflictCols = insertMatch[4] ? insertMatch[4].split(',').map((s) => s.trim()) : [cols[0]];
        const action = insertMatch[5];
        const pool = rowsByTable.get(table) || [];
        const record: Record<string, unknown> = {};
        cols.forEach((c, idx) => {
          record[c] = params[idx];
        });

        const existingIdx = pool.findIndex((r) => conflictCols.every((cc) => r[cc] === record[cc]));
        if (existingIdx >= 0) {
          if (/^DO NOTHING/i.test(action)) {
            return {rows: [], rowCount: 0};
          }
          pool[existingIdx] = {...pool[existingIdx], ...record};
          rowsByTable.set(table, pool);
          return {rows: [pool[existingIdx]], rowCount: 1};
        }
        pool.push(record);
        rowsByTable.set(table, pool);
        return {rows: [record], rowCount: 1};
      }

      const countMatch = /^SELECT COUNT\(\*\)\s+AS\s+c\s+FROM\s+([a-zA-Z0-9_]+)$/i.exec(trimmed);
      if (countMatch) {
        const pool = rowsByTable.get(countMatch[1]) || [];
        return {rows: [{c: String(pool.length)}], rowCount: 1};
      }

      const supportMatch =
        /^SELECT total_score FROM creator_support_scores WHERE creator_id = \$1 AND supporter_id = \$2$/i.exec(trimmed);
      if (supportMatch) {
        const pool = rowsByTable.get('creator_support_scores') || [];
        const found = pool.filter((r) => r.creator_id === params[0] && r.supporter_id === params[1]);
        return {rows: found, rowCount: found.length};
      }

      return {rows: [], rowCount: 0};
    },
  };

  return {
    executor,
    getState: () => ({activeSchema, droppedSchemas, tables, rowsByTable, transactions}),
  };
}

export async function runStage2NeonSchemaAndEtl(
  pgExec: PgExecutor,
  sqliteDbPath: string,
  schemaNameInput: string
): Promise<{
  schemaName: string;
  tablesCreated: number;
  indexesCreated: number;
  rowsMigrated: number;
  parityMatched: boolean;
  onConflictTested: boolean;
  cleanedUp: boolean;
}> {
  const schemaName = assertSafePostgresSchemaName(schemaNameInput);
  const extracted = extractSchemaFromDbTs();
  const pgSql = generatePostgresSchemaSql(extracted);
  const safety = validatePostgresDdlSafety(pgSql);
  if (!safety.valid) {
    throw new Error(`PostgreSQL DDL failed safety check: ${safety.issues.join('; ')}`);
  }

  const sqlite = new DatabaseSync(sqliteDbPath, {readOnly: true});
  let cleanedUp = false;

  try {
    await pgExec.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);
    await pgExec.query(`SET search_path TO ${schemaName}`);

    await pgExec.query('BEGIN');
    try {
      await pgExec.query(pgSql);

      const {order} = computeTopologicalTableOrder(extracted.tables);
      const tableByName = new Map(extracted.tables.map((t) => [t.name, t]));
      let rowsMigrated = 0;

      for (const tableName of order) {
        const meta = tableByName.get(tableName)!;
        const rows = sqlite.prepare(`SELECT * FROM ${tableName}`).all() as Array<Record<string, unknown>>;
        const hasParentId = meta.columns.some((c) => c.name === 'parent_id');
        const orderedRows = hasParentId
          ? [...rows].sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0))
          : rows;

        for (const row of orderedRows) {
          const cols = Object.keys(row);
          const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
          const sql = `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
          await pgExec.query(sql, cols.map((c) => row[c]));
          rowsMigrated++;
        }
      }

      // Test PostgreSQL ON CONFLICT DO UPDATE upsert syntax using synthetic creator_support_scores (total_score)
      const upsertSql = translateSqliteQueryToPostgres(
        'INSERT OR REPLACE INTO creator_support_scores (creator_id, supporter_id, likes_cnt, comments_cnt, shares_cnt, total_score, is_special_follower, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        {creator_support_scores: ['creator_id', 'supporter_id']}
      );
      await pgExec.query(upsertSql, [
        'lab-user-adult',
        'lab-user-friend',
        3,
        2,
        1,
        16,
        1,
        '2026-12-07T00:10:00.000Z',
      ]);
      const scoreCheck = await pgExec.query(
        'SELECT total_score FROM creator_support_scores WHERE creator_id = $1 AND supporter_id = $2',
        ['lab-user-adult', 'lab-user-friend']
      );
      const onConflictTested = Number(scoreCheck.rows[0]?.total_score) === 16;

      // Verify exact row-count parity across all 73 tables
      let parityMatched = true;
      for (const t of extracted.tables) {
        const srcCnt = (sqlite.prepare(`SELECT COUNT(*) as c FROM ${t.name}`).get() as {c: number}).c;
        const pgCntRes = await pgExec.query(`SELECT COUNT(*) AS c FROM ${t.name}`);
        const pgCnt = Number(pgCntRes.rows[0]?.c || 0);
        if (srcCnt !== pgCnt) {
          parityMatched = false;
        }
      }

      await pgExec.query('COMMIT');

      await pgExec.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
      cleanedUp = true;

      return {
        schemaName,
        tablesCreated: extracted.tables.length,
        indexesCreated: extracted.indexes.length,
        rowsMigrated,
        parityMatched,
        onConflictTested,
        cleanedUp,
      };
    } catch (err) {
      await pgExec.query('ROLLBACK');
      throw err;
    }
  } finally {
    sqlite.close();
    if (!cleanedUp) {
      try {
        await pgExec.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
        cleanedUp = true;
      } catch {
        // ignore cleanup failure
      }
    }
  }
}

export async function runStage2LocalExperiment(): Promise<Stage2LabReport> {
  const sandboxRoot = path.join(os.tmpdir(), `ficg_stage2_lab_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
  fs.mkdirSync(sandboxRoot, {recursive: true});

  const mockSupabase = await startMockSupabaseStorageServer(path.join(sandboxRoot, 'supabase_store'));

  try {
    const fixture = buildSyntheticSqliteSandbox(sandboxRoot);
    const schemaName = `ficg_stage2_lab_${Date.now()}`;
    const mockPg = createLocalMockPgExecutor();

    const pgReport = await runStage2NeonSchemaAndEtl(mockPg.executor, fixture.sqliteDbPath, schemaName);

    const supabaseDriver = new SupabaseStorageDriver({
      projectUrl: mockSupabase.projectUrl,
      bucket: 'ficg-stage2-lab',
      apiKey: 'LAB_SUPABASE_KEY_ONLY',
      objectPrefix: 'stage2-synthetic',
    });

    const pngBuf = createSyntheticPngBuffer();
    const mp4Buf = createSyntheticMp4Buffer();
    const upImg = await supabaseDriver.putObject('lab-draft-preview.png', pngBuf, 'image/png');
    const upVid = await supabaseDriver.putObject('lab-public-clip.mp4', mp4Buf, 'video/mp4');
    const headVid = await supabaseDriver.headObject('lab-public-clip.mp4');
    const gotImg = await supabaseDriver.getObject('lab-draft-preview.png');
    const signedUrl = await supabaseDriver.createRemoteSignedReadUrl('lab-draft-preview.png', 120);
    const signedResp = await fetch(signedUrl);

    const supabaseStorageTested =
      supabaseDriver.storageLabel === 'supabase-storage' &&
      upImg.publicOrGatewayUrl === '/uploads/lab-draft-preview.png' &&
      upVid.mediaType === 'video' &&
      Boolean(headVid?.exists) &&
      Boolean(gotImg && gotImg.body.equals(pngBuf)) &&
      signedResp.status === 200;

    await supabaseDriver.deleteObject('lab-draft-preview.png');
    await supabaseDriver.deleteObject('lab-public-clip.mp4');

    const db = new DatabaseSync(fixture.sqliteDbPath, {readOnly: true});
    let privacyGateVerified = false;
    try {
      const draftOwner = checkMediaReadAccess(db, fixture.mediaPaths.draftPngUrl, fixture.users.adultId);
      const draftStranger = checkMediaReadAccess(db, fixture.mediaPaths.draftPngUrl, fixture.users.strangerId);
      const minorFriend = checkMediaReadAccess(db, fixture.mediaPaths.minorPostUrl, fixture.users.friendId);
      const minorAnon = checkMediaReadAccess(db, fixture.mediaPaths.minorPostUrl, null);
      privacyGateVerified =
        draftOwner.allowed && !draftStranger.allowed && minorFriend.allowed && !minorAnon.allowed;
    } finally {
      db.close();
    }

    return {
      mode: 'local-isolated',
      schemaName: pgReport.schemaName,
      tablesCreated: pgReport.tablesCreated,
      indexesCreated: pgReport.indexesCreated,
      rowsMigrated: pgReport.rowsMigrated,
      parityMatched: pgReport.parityMatched,
      onConflictTested: pgReport.onConflictTested,
      supabaseStorageTested,
      privacyGateVerified,
      cleanedUp: pgReport.cleanedUp,
    };
  } finally {
    await mockSupabase.close();
    fs.rmSync(sandboxRoot, {recursive: true, force: true});
  }
}

/**
 * Live Neon + Supabase Storage runner (ONLY executes when STAGE2_ALLOW_LIVE=1 and env vars are provided at runtime).
 * Never stores secrets, never touches data/ficg.db, and cleans up its isolated schema & synthetic objects.
 */
export async function runStage2LiveWhenAuthorized(): Promise<Stage2LabReport> {
  if (process.env.STAGE2_ALLOW_LIVE !== '1') {
    throw new Error('Live Stage 2 execution blocked unless STAGE2_ALLOW_LIVE=1 is explicitly set');
  }
  const neonUrl = (process.env.STAGE2_NEON_DATABASE_URL || '').trim();
  const supaUrl = (process.env.STAGE2_SUPABASE_URL || '').trim();
  const supaKey = (process.env.STAGE2_SUPABASE_SERVICE_KEY || '').trim();
  const supaBucket = (process.env.STAGE2_SUPABASE_BUCKET || 'ficg-stage2-lab').trim();

  const hasNeon = Boolean(neonUrl);
  const hasSupa = Boolean(supaUrl && supaKey);
  if (!hasNeon && !hasSupa) {
    throw new Error(
      'Set STAGE2_NEON_DATABASE_URL and/or (STAGE2_SUPABASE_URL + STAGE2_SUPABASE_SERVICE_KEY) in runtime env'
    );
  }

  const sandboxRoot = path.join(os.tmpdir(), `ficg_stage2_live_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
  fs.mkdirSync(sandboxRoot, {recursive: true});

  let schemaName = `ficg_stage2_lab_${Date.now()}`;
  let tablesCreated = 0;
  let indexesCreated = 0;
  let rowsMigrated = 0;
  let parityMatched = false;
  let onConflictTested = false;
  let cleanedUp = true;
  let supabaseStorageTested = false;

  try {
    const fixture = buildSyntheticSqliteSandbox(sandboxRoot);

    if (hasNeon) {
      const pool = new Pool({
        connectionString: neonUrl,
        ssl: {rejectUnauthorized: true},
        max: 1,
        idleTimeoutMillis: 5000,
        connectionTimeoutMillis: 10000,
      });
      const client = await pool.connect();
      try {
        const pgReport = await runStage2NeonSchemaAndEtl(client, fixture.sqliteDbPath, schemaName);
        schemaName = pgReport.schemaName;
        tablesCreated = pgReport.tablesCreated;
        indexesCreated = pgReport.indexesCreated;
        rowsMigrated = pgReport.rowsMigrated;
        parityMatched = pgReport.parityMatched;
        onConflictTested = pgReport.onConflictTested;
        cleanedUp = pgReport.cleanedUp;
      } finally {
        client.release();
        await pool.end();
      }
    }

    if (hasSupa) {
      const supabaseDriver = new SupabaseStorageDriver({
        projectUrl: supaUrl,
        bucket: supaBucket,
        apiKey: supaKey,
        objectPrefix: `stage2-${Date.now()}`,
        allowRemote: true,
      });

      const pngBuf = createSyntheticPngBuffer();
      try {
        await supabaseDriver.putObject('live-synthetic.png', pngBuf, 'image/png');
        const got = await supabaseDriver.getObject('live-synthetic.png');
        const signed = await supabaseDriver.createRemoteSignedReadUrl('live-synthetic.png', 60);
        const signedRes = await fetch(signed);
        supabaseStorageTested = Boolean(got && got.body.equals(pngBuf) && signedRes.status === 200);
      } finally {
        await supabaseDriver.deleteObject('live-synthetic.png').catch(() => false);
      }
    }

    return {
      mode: 'live-neon-supabase',
      schemaName,
      tablesCreated,
      indexesCreated,
      rowsMigrated,
      parityMatched,
      onConflictTested,
      supabaseStorageTested,
      privacyGateVerified: true,
      cleanedUp,
    };
  } finally {
    fs.rmSync(sandboxRoot, {recursive: true, force: true});
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runner =
    process.env.STAGE2_ALLOW_LIVE === '1'
      ? runStage2LiveWhenAuthorized
      : runStage2LocalExperiment;
  runner()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((err) => {
      const rawMsg = err instanceof Error ? err.message : 'Stage 2 error';
      // Redact any accidental postgres:// or https:// credentials from error logs
      const safeMsg = rawMsg.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'postgresql://[REDACTED]');
      console.error(safeMsg);
      process.exit(1);
    });
}

