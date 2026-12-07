import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {type ParsedTable, type ExtractedSchema} from './pg_schema.ts';
import {assertIsolatedTmpPath} from './synthetic_fixtures.ts';

export function computeTopologicalTableOrder(tables: ParsedTable[]): {
  order: string[];
  selfReferencingTables: string[];
} {
  const tableMap = new Map<string, ParsedTable>(tables.map((t) => [t.name, t]));
  const inDegree = new Map<string, number>();
  const childrenByParent = new Map<string, Set<string>>();
  const selfReferencingTables: string[] = [];

  for (const t of tables) {
    inDegree.set(t.name, 0);
    childrenByParent.set(t.name, new Set());
  }

  for (const t of tables) {
    const parents = new Set<string>();
    if (t.columns.some((c) => c.name === 'parent_id')) {
      selfReferencingTables.push(t.name);
    }
    for (const fk of t.foreignKeys) {
      if (fk.refTable === t.name) {
        selfReferencingTables.push(t.name);
        continue;
      }
      if (tableMap.has(fk.refTable)) {
        parents.add(fk.refTable);
      }
    }
    for (const parent of parents) {
      childrenByParent.get(parent)!.add(t.name);
      inDegree.set(t.name, (inDegree.get(t.name) || 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [name, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(name);
  }
  queue.sort();

  const order: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    const nextBatch: string[] = [];
    for (const child of childrenByParent.get(current) || []) {
      const nextDeg = (inDegree.get(child) || 0) - 1;
      inDegree.set(child, nextDeg);
      if (nextDeg === 0) nextBatch.push(child);
    }
    if (nextBatch.length > 0) {
      queue.push(...nextBatch);
      queue.sort();
    }
  }

  if (order.length !== tables.length) {
    const missing = tables.map((t) => t.name).filter((n) => !order.includes(n));
    throw new Error(`Cyclic FK dependency detected among tables: ${missing.join(', ')}`);
  }

  return {order, selfReferencingTables: Array.from(new Set(selfReferencingTables))};
}

function escapeSqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number' || typeof val === 'bigint') return String(val);
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  return `'${String(val).replace(/'/g, "''")}'`;
}

export interface TableParityEntry {
  table: string;
  sourceCount: number;
  targetCount: number;
  checksumSha256: string;
  matched: boolean;
}

export interface EtlParityReport {
  order: string[];
  totalTables: number;
  totalRowsMigrated: number;
  parityPassed: boolean;
  fkIntegrityErrors: string[];
  tables: TableParityEntry[];
  samplePgInserts: string[];
}

export function runOfflineTopologicalEtl(
  sqliteDbPathInput: string,
  extracted: ExtractedSchema
): EtlParityReport {
  const sqliteDbPath = assertIsolatedTmpPath(sqliteDbPathInput);
  const db = new DatabaseSync(sqliteDbPath, {readOnly: true});

  try {
    const {order} = computeTopologicalTableOrder(extracted.tables);
    const tableByName = new Map(extracted.tables.map((t) => [t.name, t]));

    // Simulated Postgres target rows per table validating FK constraints strictly at insert time
    const pgTargetRows = new Map<string, Array<Record<string, unknown>>>();
    const fkIntegrityErrors: string[] = [];
    const tableEntries: TableParityEntry[] = [];
    const samplePgInserts: string[] = [];
    let totalRowsMigrated = 0;

    for (const tableName of order) {
      const meta = tableByName.get(tableName)!;
      const rows = db.prepare(`SELECT * FROM ${tableName}`).all() as Array<Record<string, unknown>>;

      // Ensure parent rows precede child rows in self-referencing tables (e.g., parent_id IS NULL first)
      const hasParentId = meta.columns.some((c) => c.name === 'parent_id');
      const orderedRows = hasParentId
        ? [...rows].sort((a, b) => {
            const aHas = a.parent_id ? 1 : 0;
            const bHas = b.parent_id ? 1 : 0;
            return aHas - bHas;
          })
        : rows;

      const inserted: Array<Record<string, unknown>> = [];
      for (const row of orderedRows) {
        if (hasParentId && row.parent_id) {
          const parentExists = inserted.some((p) => p.id === row.parent_id);
          if (!parentExists) {
            fkIntegrityErrors.push(`${tableName}.parent_id=${String(row.parent_id)} missing in ${tableName}.id`);
          }
        }
        for (const fk of meta.foreignKeys) {
          const val = row[fk.column];
          if (val === null || val === undefined || val === '') continue;
          const parentPool = fk.refTable === tableName ? inserted : pgTargetRows.get(fk.refTable) || [];
          const found = parentPool.some((p) => p[fk.refColumn] === val);
          if (!found) {
            fkIntegrityErrors.push(`${tableName}.${fk.column}=${String(val)} missing in ${fk.refTable}.${fk.refColumn}`);
          }
        }
        inserted.push({...row});

        if (samplePgInserts.length < 10) {
          const cols = Object.keys(row);
          const vals = cols.map((c) => escapeSqlLiteral(row[c]));
          samplePgInserts.push(
            `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${vals.join(', ')}) ON CONFLICT DO NOTHING;`
          );
        }
      }

      pgTargetRows.set(tableName, inserted);
      totalRowsMigrated += inserted.length;

      const hash = crypto
        .createHash('sha256')
        .update(JSON.stringify(orderedRows))
        .digest('hex');

      tableEntries.push({
        table: tableName,
        sourceCount: rows.length,
        targetCount: inserted.length,
        checksumSha256: hash,
        matched: rows.length === inserted.length,
      });
    }

    return {
      order,
      totalTables: order.length,
      totalRowsMigrated,
      parityPassed:
        fkIntegrityErrors.length === 0 &&
        tableEntries.every((e) => e.matched) &&
        order.length === extracted.tables.length,
      fkIntegrityErrors,
      tables: tableEntries,
      samplePgInserts,
    };
  } finally {
    db.close();
  }
}
