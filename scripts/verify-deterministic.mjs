#!/usr/bin/env node
// @invariant [INV-01]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const DEFAULT_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const TARGET_ROOT = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_ROOT;

function collectSrcTsFiles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === 'dist-test' ||
      entry === 'test' ||
      entry === '__tests__'
    ) {
      continue;
    }
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectSrcTsFiles(full, acc);
    } else if (
      st.isFile() &&
      (entry.endsWith('.ts') || entry.endsWith('.tsx')) &&
      !entry.endsWith('.spec.ts') &&
      !entry.endsWith('.spec.tsx') &&
      !entry.endsWith('.test.ts') &&
      !entry.endsWith('.test.tsx') &&
      !entry.endsWith('.d.ts')
    ) {
      acc.push(full);
    }
  }
  return acc;
}

function collectWorkspaceSourceFiles(rootDir) {
  const files = [];
  for (const topFolder of ['packages', 'apps']) {
    const baseDir = join(rootDir, topFolder);
    if (!existsSync(baseDir)) continue;
    for (const pkgName of readdirSync(baseDir)) {
      if (topFolder === 'packages' && pkgName === 'db-tests') continue;
      const srcDir = join(baseDir, pkgName, 'src');
      if (existsSync(srcDir) && statSync(srcDir).isDirectory()) {
        collectSrcTsFiles(srcDir, files);
      }
    }
  }
  files.sort();
  return files;
}

const CENTS_NAME_RE = /(?:_cents|Cents)$/;
const MONEY_IDENT_RE = /(?:_cents|Cents|_eur|Eur)$/;
const FORBIDDEN_MATH_METHODS = new Set(['round', 'floor', 'ceil', 'fround']);

function getPropertyNameText(nameNode) {
  if (!nameNode) return null;
  if (
    ts.isIdentifier(nameNode) ||
    ts.isStringLiteral(nameNode) ||
    ts.isNoSubstitutionTemplateLiteral(nameNode)
  ) {
    return nameNode.text;
  }
  return null;
}

function typeContainsNumberKeyword(typeNode) {
  if (!typeNode) return false;
  if (typeNode.kind === ts.SyntaxKind.NumberKeyword) return true;
  let found = false;
  ts.forEachChild(typeNode, (child) => {
    if (!found && typeContainsNumberKeyword(child)) {
      found = true;
    }
  });
  return found;
}

function exprContainsMoneyIdentifier(node) {
  if (!node) return false;
  if (ts.isIdentifier(node) && MONEY_IDENT_RE.test(node.text)) {
    return true;
  }
  if (ts.isPropertyAccessExpression(node) && MONEY_IDENT_RE.test(node.name.text)) {
    return true;
  }
  if (
    ts.isElementAccessExpression(node) &&
    node.argumentExpression &&
    ts.isStringLiteral(node.argumentExpression) &&
    MONEY_IDENT_RE.test(node.argumentExpression.text)
  ) {
    return true;
  }
  let found = false;
  ts.forEachChild(node, (child) => {
    if (!found && exprContainsMoneyIdentifier(child)) {
      found = true;
    }
  });
  return found;
}

function unwrapParens(node) {
  let cur = node;
  while (cur && ts.isParenthesizedExpression(cur)) {
    cur = cur.expression;
  }
  return cur;
}

function isDimensionlessCentsRatio(node) {
  const inner = unwrapParens(node);
  if (
    inner &&
    ts.isBinaryExpression(inner) &&
    inner.operatorToken.kind === ts.SyntaxKind.SlashToken
  ) {
    return (
      exprContainsMoneyIdentifier(inner.left) && exprContainsMoneyIdentifier(inner.right)
    );
  }
  return false;
}

function exprContainsZodNumberCall(node) {
  if (!node) return false;
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === 'z' &&
    node.expression.name.text === 'number'
  ) {
    return true;
  }
  let found = false;
  ts.forEachChild(node, (child) => {
    if (!found && exprContainsZodNumberCall(child)) {
      found = true;
    }
  });
  return found;
}

function isRulesRegistryFile(rel, sourceFile) {
  if (
    rel === 'packages/snapshots/src/rules.ts' ||
    rel === 'packages/engine/src/rules.ts' ||
    rel.endsWith('/rules.ts')
  ) {
    return true;
  }
  let declaresRulesSchema = false;
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      (node.name.text === 'RulesParametersSchema' ||
        /Rules(?:Parameters|Snapshot|Version)?Schema/.test(node.name.text))
    ) {
      declaresRulesSchema = true;
      return;
    }
    if (!declaresRulesSchema) {
      ts.forEachChild(node, visit);
    }
  };
  ts.forEachChild(sourceFile, visit);
  return declaresRulesSchema;
}

const files = collectWorkspaceSourceFiles(TARGET_ROOT);
const errors = [];

for (const filePath of files) {
  const rel = relative(TARGET_ROOT, filePath).replace(/\\/g, '/');
  const raw = readFileSync(filePath, 'utf8');
  const scriptKind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(rel, raw, ts.ScriptTarget.Latest, true, scriptKind);
  const checkRulesDefaults = isRulesRegistryFile(rel, sf);

  const report = (node, message) => {
    const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    errors.push(`[${rel}:${pos.line + 1}] ${message}`);
  };

  const walk = (node) => {
    // 1. Forbidden CallExpressions
    if (ts.isCallExpression(node)) {
      const callee = unwrapParens(node.expression);

      // parseFloat(...) / Number.parseFloat(...) / globalThis.parseFloat(...)
      if (
        (ts.isIdentifier(callee) && callee.text === 'parseFloat') ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 'parseFloat')
      ) {
        report(node, 'Forbidden parseFloat() in deterministic source ([INV-01]).');
      }

      // <expr>.toFixed(...)
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'toFixed') {
        report(node, 'Forbidden .toFixed() in deterministic source ([INV-01]).');
      }

      // Math.round / Math.floor / Math.ceil / Math.fround
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === 'Math' &&
        FORBIDDEN_MATH_METHODS.has(callee.name.text)
      ) {
        report(
          node,
          `Forbidden Math.${callee.name.text}() in deterministic source ([INV-01]).`,
        );
      }

      // Dangerous Number(...) coercion on monetary *_cents / *Cents / *_eur values
      const isNumberCtorCall =
        (ts.isIdentifier(callee) && callee.text === 'Number') ||
        (ts.isPropertyAccessExpression(callee) &&
          ts.isIdentifier(callee.expression) &&
          callee.expression.text === 'globalThis' &&
          callee.name.text === 'Number');
      if (isNumberCtorCall && node.arguments.length > 0) {
        const arg0 = node.arguments[0];
        if (exprContainsMoneyIdentifier(arg0) && !isDimensionlessCentsRatio(arg0)) {
          report(
            node,
            'Forbidden Number(...) coercion on monetary *_cents/*Cents value ([INV-01]).',
          );
        }
      }

      // Anti-Anchoring: zero .default(...) inside RulesParametersSchema definition files
      if (
        checkRulesDefaults &&
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === 'default'
      ) {
        report(
          node,
          'Forbidden .default() in RulesParametersSchema registry (Anti-Anchoring Rule G, [CTR-08]).',
        );
      }
    }

    // 2. Unary + coercion on monetary *_cents / *Cents
    if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.PlusToken &&
      exprContainsMoneyIdentifier(node.operand)
    ) {
      report(node, 'Forbidden unary + number coercion on monetary *_cents/*Cents ([INV-01]).');
    }

    // 3. *_cents / *Cents typed as number instead of bigint
    if (
      ts.isPropertySignature(node) ||
      ts.isPropertyDeclaration(node) ||
      ts.isParameter(node) ||
      ts.isVariableDeclaration(node)
    ) {
      const propName = getPropertyNameText(node.name);
      if (propName && CENTS_NAME_RE.test(propName) && typeContainsNumberKeyword(node.type)) {
        report(
          node,
          `Forbidden *_cents / *Cents ('${propName}') typed as number instead of bigint ([INV-01]).`,
        );
      }
    }

    // 4. *_cents / *Cents Zod property defined with z.number()
    if (ts.isPropertyAssignment(node)) {
      const propName = getPropertyNameText(node.name);
      if (
        propName &&
        CENTS_NAME_RE.test(propName) &&
        exprContainsZodNumberCall(node.initializer)
      ) {
        report(
          node,
          `Forbidden *_cents / *Cents ('${propName}') Zod field defined with z.number() ([INV-01]).`,
        );
      }
    }

    ts.forEachChild(node, walk);
  };

  ts.forEachChild(sf, walk);
}

if (errors.length > 0) {
  console.error(`[LINT-DETERMINISTIC FAIL] ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `AST Lint-Deterministic = 0 errors (${files.length} production TS/TSX files scanned: zero float/parseFloat/toFixed/Number(*_cents)/.default() on rates)`,
);
