import fs from 'node:fs';
import path from 'node:path';

export interface ParsedColumn {
  name: string;
  sqliteType: string;
  pgType: string;
  constraintsSql: string;
  inlinePrimaryKey: boolean;
}

export interface ParsedForeignKey {
  column: string;
  refTable: string;
  refColumn: string;
  onDelete?: string;
}

export interface ParsedTable {
  name: string;
  columns: ParsedColumn[];
  foreignKeys: ParsedForeignKey[];
  tableConstraints: string[];
  rawCreateSql: string;
}

export interface ParsedIndex {
  name: string;
  tableName: string;
  definitionSql: string;
}

export interface ExtractedSchema {
  tables: ParsedTable[];
  indexes: ParsedIndex[];
  ensureColumns: Array<{table: string; column: string; definitionSql: string}>;
}

const BIGINT_COLUMN_NAMES = new Set(['file_size_bytes']);

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingleQuote = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && body[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }
    if (!inSingleQuote) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function mapColumnTypeToPg(colName: string, sqliteType: string): string {
  const upper = sqliteType.toUpperCase();
  if (BIGINT_COLUMN_NAMES.has(colName)) return 'BIGINT';
  if (upper.startsWith('INT')) return 'INTEGER';
  if (upper === 'REAL' || upper === 'FLOAT' || upper === 'DOUBLE') return 'DOUBLE PRECISION';
  if (upper === 'BLOB') return 'BYTEA';
  return 'TEXT';
}

export function extractSchemaFromDbTs(dbTsPath = path.resolve(process.cwd(), 'server/db.ts')): ExtractedSchema {
  const src = fs.readFileSync(dbTsPath, 'utf8');

  // Remove line comments inside SQL template literals carefully before regex matching
  const tables: ParsedTable[] = [];
  const createTableRegex = /CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\n\s*\);/g;
  let match: RegExpExecArray | null;
  while ((match = createTableRegex.exec(src)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const lines = body
      .split('\n')
      .map((l) => l.replace(/--.*$/, '').trim())
      .filter(Boolean)
      .join('\n');

    const entries = splitTopLevelCommas(lines);
    const columns: ParsedColumn[] = [];
    const foreignKeys: ParsedForeignKey[] = [];
    const tableConstraints: string[] = [];

    for (const entry of entries) {
      const upperEntry = entry.toUpperCase();
      if (upperEntry.startsWith('FOREIGN KEY')) {
        const fkMatch =
          /^FOREIGN KEY\s*\(\s*([a-zA-Z0-9_]+)\s*\)\s*REFERENCES\s+([a-zA-Z0-9_]+)\s*\(\s*([a-zA-Z0-9_]+)\s*\)(.*)$/i.exec(
            entry
          );
        if (fkMatch) {
          foreignKeys.push({
            column: fkMatch[1],
            refTable: fkMatch[2],
            refColumn: fkMatch[3],
            onDelete: fkMatch[4]?.trim() || undefined,
          });
        }
        tableConstraints.push(entry);
        continue;
      }
      if (
        upperEntry.startsWith('PRIMARY KEY') ||
        upperEntry.startsWith('UNIQUE') ||
        upperEntry.startsWith('CHECK') ||
        upperEntry.startsWith('CONSTRAINT')
      ) {
        tableConstraints.push(entry);
        continue;
      }

      const colMatch = /^([a-zA-Z0-9_]+)\s+([a-zA-Z]+)(.*)$/.exec(entry);
      if (!colMatch) continue;
      const colName = colMatch[1];
      const sqliteType = colMatch[2].toUpperCase();
      const rest = colMatch[3].trim();
      columns.push({
        name: colName,
        sqliteType,
        pgType: mapColumnTypeToPg(colName, sqliteType),
        constraintsSql: rest,
        inlinePrimaryKey: /\bPRIMARY KEY\b/i.test(rest),
      });
    }

    tables.push({
      name: tableName,
      columns,
      foreignKeys,
      tableConstraints,
      rawCreateSql: match[0],
    });
  }

  // Merge idempotent ensureColumn(...) calls into their target table definitions
  const ensureColumns: Array<{table: string; column: string; definitionSql: string}> = [];
  const ensureRegex = /ensureColumn\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*(?:"([^"]*)"|'([^']*)')\s*\)/g;
  let ensureMatch: RegExpExecArray | null;
  while ((ensureMatch = ensureRegex.exec(src)) !== null) {
    const table = ensureMatch[1];
    const column = ensureMatch[2];
    const definitionSql = ensureMatch[3] ?? ensureMatch[4] ?? 'TEXT';
    ensureColumns.push({table, column, definitionSql});
    const targetTable = tables.find((t) => t.name === table);
    if (targetTable && !targetTable.columns.some((c) => c.name === column)) {
      const typeMatch = /^([a-zA-Z]+)(.*)$/.exec(definitionSql.trim());
      const sqliteType = typeMatch ? typeMatch[1].toUpperCase() : 'TEXT';
      const rest = typeMatch ? typeMatch[2].trim() : '';
      targetTable.columns.push({
        name: column,
        sqliteType,
        pgType: mapColumnTypeToPg(column, sqliteType),
        constraintsSql: rest,
        inlinePrimaryKey: false,
      });
    }
  }

  // Extract performance indexes
  const indexes: ParsedIndex[] = [];
  const idxRegex = /CREATE INDEX IF NOT EXISTS\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_]+)\s*\(([^;]+)\);/g;
  let idxMatch: RegExpExecArray | null;
  while ((idxMatch = idxRegex.exec(src)) !== null) {
    indexes.push({
      name: idxMatch[1],
      tableName: idxMatch[2],
      definitionSql: `CREATE INDEX IF NOT EXISTS ${idxMatch[1]} ON ${idxMatch[2]} (${idxMatch[3].trim()});`,
    });
  }

  return {tables, indexes, ensureColumns};
}

export function generatePostgresSchemaSql(extracted: ExtractedSchema): string {
  const chunks: string[] = [
    '-- FICG Stage 1 Isolated PostgreSQL (Neon-compatible) Schema',
    '-- Generated purely for offline/sandbox migration verification.',
    '',
  ];

  for (const table of extracted.tables) {
    const colLines = table.columns.map((c) => {
      const suffix = c.constraintsSql ? ` ${c.constraintsSql}` : '';
      return `  ${c.name} ${c.pgType}${suffix}`;
    });
    const constraintLines = table.tableConstraints.map((tc) => `  ${tc}`);
    const allLines = [...colLines, ...constraintLines];
    chunks.push(`CREATE TABLE IF NOT EXISTS ${table.name} (\n${allLines.join(',\n')}\n);`);
    chunks.push('');
  }

  for (const idx of extracted.indexes) {
    chunks.push(idx.definitionSql);
  }
  chunks.push('');

  return chunks.join('\n');
}

export function validatePostgresDdlSafety(pgSql: string): {valid: boolean; issues: string[]} {
  const issues: string[] = [];
  const forbidden: Array<{pattern: RegExp; reason: string}> = [
    {pattern: /\bPRAGMA\b/i, reason: 'SQLite PRAGMA directive found in PostgreSQL DDL'},
    {pattern: /\bAUTOINCREMENT\b/i, reason: 'SQLite AUTOINCREMENT found instead of PostgreSQL GENERATED/SERIAL'},
    {pattern: /\bINSERT\s+OR\s+IGNORE\b/i, reason: 'SQLite INSERT OR IGNORE found'},
    {pattern: /\bINSERT\s+OR\s+REPLACE\b/i, reason: 'SQLite INSERT OR REPLACE found'},
    {pattern: /\bBEGIN\s+IMMEDIATE\b/i, reason: 'SQLite BEGIN IMMEDIATE found'},
    {pattern: /\blastInsertRowid\b/i, reason: 'SQLite lastInsertRowid reference found'},
  ];
  for (const item of forbidden) {
    if (item.pattern.test(pgSql)) {
      issues.push(item.reason);
    }
  }
  return {valid: issues.length === 0, issues};
}

export function convertQuestionParamsToDollar(sql: string): string {
  let index = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (!inSingleQuote && ch === '?') {
      index++;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

export function translateSqliteQueryToPostgres(
  sqliteSql: string,
  conflictTargets: Record<string, string[]> = {}
): string {
  let out = sqliteSql.trim();

  if (/^INSERT\s+OR\s+IGNORE\s+INTO\s+/i.test(out)) {
    out = out.replace(/^INSERT\s+OR\s+IGNORE\s+INTO\s+/i, 'INSERT INTO ');
    out = out.replace(/;?\s*$/, ' ON CONFLICT DO NOTHING');
  } else if (/^INSERT\s+OR\s+REPLACE\s+INTO\s+/i.test(out)) {
    const m = /^INSERT\s+OR\s+REPLACE\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]+)\);?$/i.exec(
      out
    );
    if (m) {
      const table = m[1];
      const cols = m[2].split(',').map((s) => s.trim());
      const valuesExpr = m[3];
      const conflictCols = conflictTargets[table] || [cols[0]];
      const conflictSet = new Set(conflictCols);
      const updateCols = cols.filter((c) => !conflictSet.has(c));
      const updateClause =
        updateCols.length > 0
          ? ` DO UPDATE SET ${updateCols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}`
          : ' DO NOTHING';
      out = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${valuesExpr}) ON CONFLICT (${conflictCols.join(
        ', '
      )})${updateClause}`;
    }
  }

  out = convertQuestionParamsToDollar(out);
  return out;
}
