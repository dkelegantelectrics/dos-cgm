#!/usr/bin/env node
/**
 * DOS:CGM Stage 1A — SQL Static Verification Gate (sql-static).
 * Statically verifies supabase/migrations/0001_initial_schema.sql against:
 *   - 122 CREATE TABLE & 104 CREATE TYPE AS ENUM
 *   - ENABLE ROW LEVEL SECURITY & FORCE ROW LEVEL SECURITY on all 122 tables
 *   - organization_id tenant column coverage (organizations uses primary key id)
 *   - bigint on 100% of *_cents columns (zero float/numeric/decimal money)
 *   - zero hardcoded tax/financial rate defaults
 *   - production cleanliness (no auth.* schema/function overrides)
 *   - -- @invariant [INV-01]..[INV-09] back-tags
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SQL_PATH = resolve(ROOT, 'supabase/migrations/0001_initial_schema.sql');
const sql = readFileSync(SQL_PATH, 'utf8');

const errors = [];

// 1. Parse CREATE TYPE ... AS ENUM
const typeRegex = /CREATE\s+TYPE\s+(?:public\.)?([a-z0-9_]+)\s+AS\s+ENUM\s*\(([\s\S]*?)\)\s*;/gi;
const enumNames = [];
for (const m of sql.matchAll(typeRegex)) {
  enumNames.push(m[1].toLowerCase());
}
const uniqueEnums = new Set(enumNames);
if (enumNames.length !== 104 || uniqueEnums.size !== 104) {
  errors.push(`Expected 104 unique CREATE TYPE AS ENUM, found ${enumNames.length} (${uniqueEnums.size} unique).`);
}

// 2. Parse CREATE TABLE
const tableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z0-9_]+)\s*\(([\s\S]*?)\)\s*;/gi;
const tables = new Map();
for (const m of sql.matchAll(tableRegex)) {
  const name = m[1].toLowerCase();
  const body = m[2];
  if (tables.has(name)) {
    errors.push(`Duplicate CREATE TABLE '${name}' in 0001_initial_schema.sql.`);
  }
  tables.set(name, body);
}
if (tables.size !== 122) {
  errors.push(`Expected 122 CREATE TABLE declarations, found ${tables.size}.`);
}

// 3. Collect ENABLE / FORCE ROW LEVEL SECURITY coverage
const rlsEnabled = new Set();
const rlsForced = new Set();

for (const m of sql.matchAll(/ALTER\s+TABLE\s+(?:public\.)?([a-z0-9_]+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi)) {
  rlsEnabled.add(m[1].toLowerCase());
}
for (const m of sql.matchAll(/ALTER\s+TABLE\s+(?:public\.)?([a-z0-9_]+)\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/gi)) {
  rlsForced.add(m[1].toLowerCase());
}

// foreach t in array array[...] loops that run enable/force row level security
for (const m of sql.matchAll(/foreach\s+t\s+in\s+array\s+array\[([\s\S]*?)\]\s*loop([\s\S]*?)end\s+loop/gi)) {
  const arrBody = m[1];
  const loopBody = m[2].toLowerCase();
  const hasEnable = loopBody.includes('enable row level security');
  const hasForce = loopBody.includes('force row level security');
  if (hasEnable || hasForce) {
    for (const tm of arrBody.matchAll(/'([a-z0-9_]+)'/gi)) {
      const t = tm[1].toLowerCase();
      if (hasEnable) rlsEnabled.add(t);
      if (hasForce) rlsForced.add(t);
    }
  }
}

// fn_install_policies('tbl', ...) and fn_install_policies(t, ...) from unnest(array[...])
for (const m of sql.matchAll(/fn_install_policies\(\s*'([a-z0-9_]+)'/gi)) {
  const t = m[1].toLowerCase();
  rlsEnabled.add(t);
  rlsForced.add(t);
}
for (const m of sql.matchAll(/fn_install_policies\(\s*t\b[\s\S]*?unnest\(\s*array\[([\s\S]*?)\]\s*\)/gi)) {
  for (const tm of m[1].matchAll(/'([a-z0-9_]+)'/gi)) {
    const t = tm[1].toLowerCase();
    rlsEnabled.add(t);
    rlsForced.add(t);
  }
}

let centsColumnsChecked = 0;
const forbiddenFloatTypeRe = /\b(numeric|decimal|float4|float8|double\s+precision|real)\b/i;
const hardcodedRateDefaultRe =
  /\b(standard_hour_rate_cents|employer_burden_bps|bwp_share_of_norm_bps|motivation_share_of_norm_bps|debt_recovery_cap_bps|material_markup_bps|price_drift_threshold_bps|roughin_basket_drift_threshold_bps)\b[^\n,]*\bdefault\b/i;

for (const [tbl, body] of tables.entries()) {
  if (!rlsEnabled.has(tbl)) {
    errors.push(`Table '${tbl}' is missing ENABLE ROW LEVEL SECURITY.`);
  }
  if (!rlsForced.has(tbl)) {
    errors.push(`Table '${tbl}' is missing FORCE ROW LEVEL SECURITY.`);
  }
  if (tbl !== 'organizations' && !/\borganization_id\s+uuid\s+not\s+null\b/i.test(body)) {
    errors.push(`Table '${tbl}' is missing 'organization_id uuid not null'.`);
  }

  // Strip single-line SQL comments before scanning column definitions
  const cleanBody = body.replace(/--[^\n]*/g, '');
  if (forbiddenFloatTypeRe.test(cleanBody)) {
    errors.push(`Table '${tbl}' contains forbidden non-integer float/numeric type.`);
  }
  if (hardcodedRateDefaultRe.test(cleanBody)) {
    errors.push(`Table '${tbl}' contains a forbidden hardcoded financial/tax rate DEFAULT.`);
  }
  // Check vat_bps never defaults to a non-zero tax rate (1900 / 500)
  if (/\bvat_bps\b[^\n,]*\bdefault\s+[1-9][0-9]*/i.test(cleanBody)) {
    errors.push(`Table '${tbl}' hardcodes a non-zero vat_bps rate DEFAULT.`);
  }

  for (const rawLine of cleanBody.split('\n')) {
    const line = rawLine.trim();
    if (!line || /^(constraint|check|unique|primary\s+key|foreign\s+key)\b/i.test(line)) {
      continue;
    }
    const colMatch = line.match(/^([a-z0-9_]+)\s+([a-z0-9_]+)/i);
    if (colMatch && colMatch[1].toLowerCase().endsWith('_cents')) {
      centsColumnsChecked += 1;
      const colType = colMatch[2].toLowerCase();
      if (colType !== 'bigint') {
        errors.push(`Column '${tbl}.${colMatch[1]}' must be bigint, found '${colMatch[2]}'.`);
      }
    }
  }
}

// 4. Production cleanliness: 0001 must not redefine Supabase auth.* schema/functions
const cleanSqlNoComments = sql.replace(/--[^\n]*/g, '');
if (/\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?auth\b/i.test(cleanSqlNoComments)) {
  errors.push('0001_initial_schema.sql must not CREATE SCHEMA auth (belongs strictly in test shim).');
}
if (/\bcreate\s+(?:or\s+replace\s+)?function\s+auth\./i.test(cleanSqlNoComments)) {
  errors.push('0001_initial_schema.sql must not overwrite auth.* functions.');
}

// 5. Invariant tag coverage [INV-01]..[INV-09]
for (let i = 1; i <= 9; i += 1) {
  const tag = `[INV-0${i}]`;
  if (!sql.includes(tag)) {
    errors.push(`0001_initial_schema.sql is missing invariant back-tag ${tag}.`);
  }
}

if (errors.length > 0) {
  console.error(`[SQL-STATIC FAIL] ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `SQL-Static = 0 errors (${tables.size} tables, ${uniqueEnums.size} ENUMs, ${centsColumnsChecked} bigint *_cents columns, RLS ENABLE+FORCE 100%, [INV-01..09] tagged)`
);
