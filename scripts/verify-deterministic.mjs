#!/usr/bin/env node
// @invariant [INV-01]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PACKAGES_DIR = join(ROOT_DIR, 'packages');

/**
 * Strip JS/TS single-line and block comments while preserving line breaks
 * and keeping string/template literals intact so line numbers stay exact.
 */
function stripComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let state = 'CODE'; // CODE | SINGLE_Q | DOUBLE_Q | TEMPLATE | LINE_COMMENT | BLOCK_COMMENT

  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : '';

    if (state === 'CODE') {
      if (ch === '/' && next === '/') {
        out += '  ';
        i += 2;
        state = 'LINE_COMMENT';
      } else if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        state = 'BLOCK_COMMENT';
      } else if (ch === "'") {
        out += ch;
        i += 1;
        state = 'SINGLE_Q';
      } else if (ch === '"') {
        out += ch;
        i += 1;
        state = 'DOUBLE_Q';
      } else if (ch === '`') {
        out += ch;
        i += 1;
        state = 'TEMPLATE';
      } else {
        out += ch;
        i += 1;
      }
    } else if (state === 'LINE_COMMENT') {
      if (ch === '\n') {
        out += '\n';
        state = 'CODE';
      } else {
        out += ' ';
      }
      i += 1;
    } else if (state === 'BLOCK_COMMENT') {
      if (ch === '*' && next === '/') {
        out += '  ';
        i += 2;
        state = 'CODE';
      } else {
        out += ch === '\n' ? '\n' : ' ';
        i += 1;
      }
    } else if (state === 'SINGLE_Q') {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += source[i + 1];
        i += 2;
      } else {
        if (ch === "'") state = 'CODE';
        i += 1;
      }
    } else if (state === 'DOUBLE_Q') {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += source[i + 1];
        i += 2;
      } else {
        if (ch === '"') state = 'CODE';
        i += 1;
      }
    } else if (state === 'TEMPLATE') {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += source[i + 1];
        i += 2;
      } else {
        if (ch === '`') state = 'CODE';
        i += 1;
      }
    }
  }
  return out;
}

function collectSrcTsFiles(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'dist-test' || entry === 'test') {
      continue;
    }
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectSrcTsFiles(full, acc);
    } else if (
      st.isFile() &&
      entry.endsWith('.ts') &&
      !entry.endsWith('.spec.ts') &&
      !entry.endsWith('.test.ts') &&
      !entry.endsWith('.d.ts')
    ) {
      acc.push(full);
    }
  }
  return acc;
}

const pkgNames = readdirSync(PACKAGES_DIR).filter((name) => {
  if (name === 'db-tests') return false;
  const srcDir = join(PACKAGES_DIR, name, 'src');
  try {
    return statSync(srcDir).isDirectory();
  } catch {
    return false;
  }
});

const files = [];
for (const pkg of pkgNames) {
  collectSrcTsFiles(join(PACKAGES_DIR, pkg, 'src'), files);
}
files.sort();

const errors = [];

const FORBIDDEN_CALLS = [
  { re: /\bparseFloat\s*\(/g, label: 'parseFloat()' },
  { re: /\.toFixed\s*\(/g, label: '.toFixed()' },
  { re: /\bMath\.round\s*\(/g, label: 'Math.round()' },
  { re: /\bMath\.floor\s*\(/g, label: 'Math.floor()' },
  { re: /\bMath\.ceil\s*\(/g, label: 'Math.ceil()' },
];

const CENTS_NUMBER_PATTERNS = [
  {
    re: /\b[A-Za-z0-9_]*(?:_cents|Cents)\??\s*:\s*(?:readonly\s+)?number\b/g,
    label: '*_cents / *Cents typed as number instead of bigint',
  },
  {
    re: /\b[A-Za-z0-9_]*(?:_cents|Cents)\s*:\s*z\.number\s*\(/g,
    label: '*_cents / *Cents Zod field defined with z.number() instead of CentsBigIntSchema / z.bigint()',
  },
];

const RULES_FILES = new Set([
  'packages/snapshots/src/rules.ts',
  'packages/engine/src/rules.ts',
]);

for (const filePath of files) {
  const rel = relative(ROOT_DIR, filePath).replace(/\\/g, '/');
  const raw = readFileSync(filePath, 'utf8');
  const clean = stripComments(raw);
  const lines = clean.split('\n');

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    for (const rule of FORBIDDEN_CALLS) {
      rule.re.lastIndex = 0;
      if (rule.re.test(line)) {
        errors.push(`[${rel}:${lineNo}] Forbidden ${rule.label} in deterministic source ([INV-01]).`);
      }
    }
    for (const pat of CENTS_NUMBER_PATTERNS) {
      pat.re.lastIndex = 0;
      if (pat.re.test(line)) {
        errors.push(`[${rel}:${lineNo}] Forbidden ${pat.label} ([INV-01]).`);
      }
    }
    if (RULES_FILES.has(rel) && /\.default\s*\(/.test(line)) {
      errors.push(
        `[${rel}:${lineNo}] Forbidden .default() in RulesParametersSchema registry (Anti-Anchoring Rule G, [CTR-08]).`,
      );
    }
  });
}

if (errors.length > 0) {
  console.error(`[LINT-DETERMINISTIC FAIL] ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Lint-Deterministic = 0 errors (${files.length} production TS files scanned: zero float/parseFloat/toFixed/.default() on rates)`,
);
