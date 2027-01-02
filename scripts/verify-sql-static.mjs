#!/usr/bin/env node
/**
 * DOS:CGM — SQL Static Verification Gate (sql-static).
 * Statically verifies supabase/migrations/0001_initial_schema.sql against:
 *   - Full single-line (--) and block (/* ... *\/) comment stripping (dollar-quote & string aware)
 *   - Balanced-parenthesis CREATE TABLE parsing + top-level comma column splitting
 *   - 122 CREATE TABLE & 104 CREATE TYPE AS ENUM
 *   - ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY, and >= 1 CREATE POLICY on all 122 tables
 *   - organization_id tenant column + public.gen_uuid_v7() on every table with `id uuid`
 *   - bigint on 100% of *_cents columns (all 112 columns; zero float/numeric/decimal/real/double precision)
 *   - Read-only VIEW ACL (zero GRANT INSERT/UPDATE/DELETE/TRUNCATE/ALL to PUBLIC/anon/authenticated on views)
 *   - Production cleanliness (no auth.* schema/function overrides) & [INV-01]..[INV-09] back-tags
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SQL_PATH = resolve(ROOT, 'supabase/migrations/0001_initial_schema.sql');
const SQL_PATH = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_SQL_PATH;
const isCanonicalMigration = SQL_PATH === DEFAULT_SQL_PATH;
const sql = readFileSync(SQL_PATH, 'utf8');

function stripSqlComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let state = 'CODE'; // CODE | LINE | BLOCK | SQ | DQ | DOLLAR
  let dollarTag = '';
  let blockDepth = 0;

  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : '';

    if (state === 'CODE') {
      if (ch === '-' && next === '-') {
        out += '  ';
        i += 2;
        state = 'LINE';
      } else if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        blockDepth = 1;
        state = 'BLOCK';
      } else if (ch === "'") {
        out += ch;
        i += 1;
        state = 'SQ';
      } else if (ch === '"') {
        out += ch;
        i += 1;
        state = 'DQ';
      } else if (ch === '$') {
        const m = source.slice(i).match(/^\$([A-Za-z0-9_]*)\$/);
        if (m) {
          dollarTag = m[0];
          out += dollarTag;
          i += dollarTag.length;
          state = 'DOLLAR';
        } else {
          out += ch;
          i += 1;
        }
      } else {
        out += ch;
        i += 1;
      }
    } else if (state === 'LINE') {
      if (ch === '\n') {
        out += '\n';
        state = 'CODE';
      } else {
        out += ' ';
      }
      i += 1;
    } else if (state === 'BLOCK') {
      if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        blockDepth += 1;
      } else if (ch === '*' && next === '/') {
        out += '  ';
        i += 2;
        blockDepth -= 1;
        if (blockDepth === 0) {
          state = 'CODE';
        }
      } else {
        out += ch === '\n' ? '\n' : ' ';
        i += 1;
      }
    } else if (state === 'SQ') {
      out += ch;
      if (ch === "'" && next === "'") {
        out += next;
        i += 2;
      } else if (ch === "'") {
        i += 1;
        state = 'CODE';
      } else {
        i += 1;
      }
    } else if (state === 'DQ') {
      out += ch;
      if (ch === '"' && next === '"') {
        out += next;
        i += 2;
      } else if (ch === '"') {
        i += 1;
        state = 'CODE';
      } else {
        i += 1;
      }
    } else if (state === 'DOLLAR') {
      if (source.startsWith(dollarTag, i)) {
        out += dollarTag;
        i += dollarTag.length;
        state = 'CODE';
      } else {
        out += ch;
        i += 1;
      }
    }
  }
  return out;
}

function splitTopLevelCommas(body) {
  const parts = [];
  let depth = 0;
  let start = 0;
  let inSq = false;
  let inDq = false;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (inSq) {
      if (ch === "'" && body[i + 1] === "'") {
        i += 1;
        continue;
      }
      if (ch === "'") inSq = false;
      continue;
    }
    if (inDq) {
      if (ch === '"' && body[i + 1] === '"') {
        i += 1;
        continue;
      }
      if (ch === '"') inDq = false;
      continue;
    }
    if (ch === "'") {
      inSq = true;
      continue;
    }
    if (ch === '"') {
      inDq = true;
      continue;
    }
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
    } else if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

const cleanSql = stripSqlComments(sql);
const errors = [];

// 1. Parse CREATE TYPE ... AS ENUM
const typeRegex = /\bCREATE\s+TYPE\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s+AS\s+ENUM\s*\(([\s\S]*?)\)\s*;/gi;
const enumNames = [];
for (const m of cleanSql.matchAll(typeRegex)) {
  const schema = (m[1] || 'public').toLowerCase();
  const name = m[2].toLowerCase();
  enumNames.push(schema === 'public' ? name : `${schema}.${name}`);
}
const uniqueEnums = new Set(enumNames);
if (isCanonicalMigration && (enumNames.length !== 104 || uniqueEnums.size !== 104)) {
  errors.push(
    `Expected 104 unique CREATE TYPE AS ENUM, found ${enumNames.length} (${uniqueEnums.size} unique).`,
  );
}

// 2. Parse CREATE TABLE across all schemas with balanced parentheses
const tableHeaderRe =
  /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s*\(/gi;
const tables = new Map();
let tm;
while ((tm = tableHeaderRe.exec(cleanSql)) !== null) {
  const schema = (tm[1] || 'public').toLowerCase();
  const rawName = tm[2].toLowerCase();
  const qualified = schema === 'public' ? rawName : `${schema}.${rawName}`;

  let idx = tableHeaderRe.lastIndex;
  let depth = 1;
  let inSq = false;
  let inDq = false;
  while (idx < cleanSql.length && depth > 0) {
    const ch = cleanSql[idx];
    if (inSq) {
      if (ch === "'" && cleanSql[idx + 1] === "'") {
        idx += 2;
        continue;
      }
      if (ch === "'") inSq = false;
      idx += 1;
      continue;
    }
    if (inDq) {
      if (ch === '"' && cleanSql[idx + 1] === '"') {
        idx += 2;
        continue;
      }
      if (ch === '"') inDq = false;
      idx += 1;
      continue;
    }
    if (ch === "'") {
      inSq = true;
      idx += 1;
      continue;
    }
    if (ch === '"') {
      inDq = true;
      idx += 1;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    idx += 1;
  }

  const body = cleanSql.slice(tableHeaderRe.lastIndex, idx - 1);
  if (tables.has(qualified)) {
    errors.push(`Duplicate CREATE TABLE '${qualified}' in ${SQL_PATH}.`);
  }
  tables.set(qualified, { schema, name: rawName, body });
}

if (isCanonicalMigration && tables.size !== 122) {
  errors.push(`Expected 122 CREATE TABLE declarations, found ${tables.size}.`);
}

// 3. Collect ENABLE / FORCE ROW LEVEL SECURITY & CREATE POLICY coverage
const rlsEnabled = new Set();
const rlsForced = new Set();
const policyCoveredTables = new Set();

const normalizeTblKey = (schemaPart, namePart) => {
  const s = (schemaPart || 'public').toLowerCase();
  const n = namePart.toLowerCase();
  return s === 'public' ? n : `${s}.${n}`;
};

for (const m of cleanSql.matchAll(
  /\bALTER\s+TABLE\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi,
)) {
  rlsEnabled.add(normalizeTblKey(m[1], m[2]));
}
for (const m of cleanSql.matchAll(
  /\bALTER\s+TABLE\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/gi,
)) {
  rlsForced.add(normalizeTblKey(m[1], m[2]));
}
for (const m of cleanSql.matchAll(
  /\bCREATE\s+POLICY\s+[a-z0-9_"]+\s+ON\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)/gi,
)) {
  policyCoveredTables.add(normalizeTblKey(m[1], m[2]));
}

for (const m of cleanSql.matchAll(
  /\bforeach\s+t\s+in\s+array\s+array\[([\s\S]*?)\]\s*loop([\s\S]*?)end\s+loop/gi,
)) {
  const arrBody = m[1];
  const loopBody = m[2].toLowerCase();
  const hasEnable = loopBody.includes('enable row level security');
  const hasForce = loopBody.includes('force row level security');
  const hasPolicy = /create\s+policy/i.test(loopBody);
  if (hasEnable || hasForce || hasPolicy) {
    for (const item of arrBody.matchAll(/'([a-z0-9_.]+)'/gi)) {
      const raw = item[1].toLowerCase();
      const t = raw.includes('.') ? raw : normalizeTblKey('public', raw);
      if (hasEnable) rlsEnabled.add(t);
      if (hasForce) rlsForced.add(t);
      if (hasPolicy) policyCoveredTables.add(t);
    }
  }
}

const fnInstallCreatesPolicy =
  /\bfunction\s+(?:[a-z0-9_]+\.)?fn_install_policies\b[\s\S]*?\bcreate\s+policy\b/i.test(cleanSql);

if (fnInstallCreatesPolicy) {
  for (const m of cleanSql.matchAll(/\bfn_install_policies\(\s*'([a-z0-9_]+)'/gi)) {
    const t = m[1].toLowerCase();
    rlsEnabled.add(t);
    rlsForced.add(t);
    policyCoveredTables.add(t);
  }
  for (const m of cleanSql.matchAll(
    /\bfn_install_policies\(\s*t\b[\s\S]*?unnest\(\s*array\[([\s\S]*?)\]\s*\)/gi,
  )) {
    for (const item of m[1].matchAll(/'([a-z0-9_]+)'/gi)) {
      const t = item[1].toLowerCase();
      rlsEnabled.add(t);
      rlsForced.add(t);
      policyCoveredTables.add(t);
    }
  }
}

// 4. Inspect every table's top-level comma-separated column definitions
let centsColumnsChecked = 0;
const forbiddenFloatTypeRe = /\b(numeric|decimal|float4|float8|double\s+precision|real)\b/i;
const hardcodedRateDefaultRe =
  /\b(standard_hour_rate_cents|employer_burden_bps|bwp_share_of_norm_bps|motivation_share_of_norm_bps|debt_recovery_cap_bps|material_markup_bps|price_drift_threshold_bps|roughin_basket_drift_threshold_bps)\b[^,]*\bdefault\b/i;

for (const [tblKey, tblInfo] of tables.entries()) {
  const { body, name } = tblInfo;

  if (!rlsEnabled.has(tblKey)) {
    errors.push(`Table '${tblKey}' is missing ENABLE ROW LEVEL SECURITY.`);
  }
  if (!rlsForced.has(tblKey)) {
    errors.push(`Table '${tblKey}' is missing FORCE ROW LEVEL SECURITY.`);
  }
  if (!policyCoveredTables.has(tblKey)) {
    errors.push(`Table '${tblKey}' is missing at least one CREATE POLICY.`);
  }
  if (name !== 'organizations' && !/\borganization_id\s+uuid\s+not\s+null\b/i.test(body)) {
    errors.push(`Table '${tblKey}' is missing 'organization_id uuid not null'.`);
  }
  if (forbiddenFloatTypeRe.test(body)) {
    errors.push(`Table '${tblKey}' contains forbidden non-integer float/numeric/real type.`);
  }
  if (hardcodedRateDefaultRe.test(body)) {
    errors.push(`Table '${tblKey}' contains a forbidden hardcoded financial/tax rate DEFAULT.`);
  }
  if (/\bvat_bps\b[^,]*\bdefault\s+[1-9][0-9]*/i.test(body)) {
    errors.push(`Table '${tblKey}' hardcodes a non-zero vat_bps rate DEFAULT.`);
  }

  for (const rawEntry of splitTopLevelCommas(body)) {
    const entry = rawEntry.trim();
    if (!entry || /^(constraint|check|unique|primary\s+key|foreign\s+key)\b/i.test(entry)) {
      continue;
    }
    const colMatch = entry.match(/^"?([a-z0-9_]+)"?\s+([a-z0-9_]+(?:\s+precision)?(?:\.[a-z0-9_]+)?)/i);
    if (!colMatch) continue;
    const colName = colMatch[1].toLowerCase();
    const colType = colMatch[2].toLowerCase().replace(/\s+/g, ' ');

    if (colName === 'id' && colType === 'uuid' && !/\bgen_uuid_v7\s*\(\s*\)/i.test(entry)) {
      errors.push(`Column '${tblKey}.id' (uuid) must default to public.gen_uuid_v7().`);
    }

    if (colName.endsWith('_cents') || colName.endsWith('_eur')) {
      if (colName.endsWith('_cents')) {
        centsColumnsChecked += 1;
      }
      if (colType !== 'bigint') {
        errors.push(`Monetary column '${tblKey}.${colMatch[1]}' must be bigint, found '${colMatch[2]}'.`);
      }
    }
  }
}

if (isCanonicalMigration && centsColumnsChecked !== 112) {
  errors.push(`Expected 112 bigint *_cents columns across 122 tables, found ${centsColumnsChecked}.`);
}

// 5. Global check against monetary *_cents / *_eur casts or variables typed as numeric/float/real/double precision
for (const m of cleanSql.matchAll(
  /\b([a-z0-9_]*(?:_cents|_eur))\b\s*(?:::|\s+)(numeric|decimal|float4|float8|double\s+precision|real)\b/gi,
)) {
  errors.push(`Forbidden non-integer monetary type/cast '${m[1]} ${m[2]}' ([INV-01]).`);
}

// 6. Read-only VIEW ACL check: forbid GRANT INSERT/UPDATE/DELETE/TRUNCATE/ALL on any VIEW to PUBLIC/anon/authenticated
const viewNames = new Set();
const unqualifiedViewNames = new Set();
for (const m of cleanSql.matchAll(
  /\bCREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)/gi,
)) {
  const vSchema = (m[1] || 'public').toLowerCase();
  const vName = m[2].toLowerCase();
  viewNames.add(`${vSchema}.${vName}`);
  if (vSchema === 'public') {
    unqualifiedViewNames.add(vName);
  }
}

for (const gm of cleanSql.matchAll(
  /\bGRANT\s+([^;]+?)\s+ON\s+(?:TABLE\s+)?([^;]+?)\s+TO\s+([^;]+?);/gi,
)) {
  const privs = gm[1].toLowerCase();
  const targetsRaw = gm[2].toLowerCase();
  const grantees = gm[3].toLowerCase();

  const hasMutatingPriv = /\b(insert|update|delete|truncate|all)\b/.test(privs);
  const targetsUntrustedRole = /\b(public|anon|authenticated)\b/.test(grantees);
  if (!hasMutatingPriv || !targetsUntrustedRole) continue;

  if (/\ball\s+tables\s+in\s+schema\b/.test(targetsRaw)) {
    errors.push(
      `Forbidden broad mutating GRANT '${gm[1].trim()}' ON ALL TABLES (includes VIEWs) TO '${gm[3].trim()}'.`,
    );
    continue;
  }

  for (const tPart of targetsRaw.split(',')) {
    const cleanTarget = tPart.trim().replace(/^table\s+/, '');
    if (viewNames.has(cleanTarget) || unqualifiedViewNames.has(cleanTarget)) {
      errors.push(
        `Forbidden mutating GRANT '${gm[1].trim()}' on VIEW '${cleanTarget}' TO '${gm[3].trim()}'.`,
      );
    }
  }
}

// 7. Production cleanliness & [INV-01..09] back-tags
if (/\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?auth\b/i.test(cleanSql)) {
  errors.push('0001_initial_schema.sql must not CREATE SCHEMA auth (belongs strictly in test shim).');
}
if (/\bcreate\s+(?:or\s+replace\s+)?function\s+auth\./i.test(cleanSql)) {
  errors.push('0001_initial_schema.sql must not overwrite auth.* functions.');
}

if (isCanonicalMigration) {
  for (let i = 1; i <= 9; i += 1) {
    const tag = `[INV-0${i}]`;
    if (!sql.includes(tag)) {
      errors.push(`0001_initial_schema.sql is missing invariant back-tag ${tag}.`);
    }
  }
}

if (errors.length > 0) {
  console.error(`[SQL-STATIC FAIL] ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const verifiedPoliciesCount = [...tables.keys()].filter((t) => policyCoveredTables.has(t)).length;

console.log(
  `SQL-Static = 0 errors (${tables.size} tables, ${uniqueEnums.size} ENUMs, ${centsColumnsChecked} bigint *_cents columns, ${verifiedPoliciesCount} RLS policies)`,
);
