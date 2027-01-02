// @invariant [INV-01], [INV-03], [INV-04]
import { createHash } from 'node:crypto';

export type ZeroCentsContractId = 'CTR-01' | 'CTR-04' | 'CTR-05';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Deterministic canonical JSON encoder ([INV-01], [INV-03]):
 * - Object keys sorted recursively in UTF-16/ASCII lexicographical order;
 * - Zero whitespace;
 * - `bigint` encoded as base-10 string of digits ("135000");
 * - `undefined` object properties omitted;
 * - `NaN`, `Infinity`, unsafe integers, and non-integer `number` rejected with `NON_DETERMINISTIC_NUMBER`.
 */
// @invariant [INV-01], [INV-03]
export function canonicalJson(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (typeof value === 'bigint') {
    return JSON.stringify(value.toString(10));
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
      throw new Error(
        `NON_DETERMINISTIC_NUMBER: value '${String(value)}' is not a safe integer`,
      );
    }
    return Object.is(value, -0) ? '0' : String(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const encodedItems = value.map((item) =>
      item === undefined ? 'null' : canonicalJson(item),
    );
    return `[${encodedItems.join(',')}]`;
  }
  if (isPlainRecord(value)) {
    const sortedKeys = Object.keys(value).sort(compareLex);
    const entries: string[] = [];
    for (const key of sortedKeys) {
      const propVal = value[key];
      if (propVal === undefined) {
        continue;
      }
      entries.push(`${JSON.stringify(key)}:${canonicalJson(propVal)}`);
    }
    return `{${entries.join(',')}}`;
  }

  throw new TypeError(
    `NON_CANONICAL_VALUE: unsupported value type '${typeof value}' in canonicalJson`,
  );
}

// @invariant [INV-03]
export function computeSnapshotPayloadHash(payload: unknown): string {
  const canonical = canonicalJson(payload);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

const FORBIDDEN_MONETARY_TOKENS: ReadonlySet<string> = new Set([
  'cents',
  'eur',
  'price',
  'margin',
  'payout',
  'wage',
  'salary',
]);

function hasForbiddenMonetaryToken(key: string): boolean {
  const snakeNormalized = key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2');
  const tokens = snakeNormalized.split(/[^A-Za-z0-9]+/);
  for (const rawToken of tokens) {
    if (rawToken.length > 0 && FORBIDDEN_MONETARY_TOKENS.has(rawToken.toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function findZeroCentsViolations(payload: unknown, pathPrefix = ''): string[] {
  const violations: string[] = [];
  if (Array.isArray(payload)) {
    payload.forEach((item, index) => {
      const nextPath = `${pathPrefix}[${index}]`;
      violations.push(...findZeroCentsViolations(item, nextPath));
    });
    return violations;
  }
  if (typeof payload === 'object' && payload !== null) {
    const record = payload as Record<string, unknown>;
    const keys = Object.keys(record).sort(compareLex);
    for (const key of keys) {
      const fullPath = pathPrefix.length > 0 ? `${pathPrefix}.${key}` : key;
      if (hasForbiddenMonetaryToken(key)) {
        violations.push(fullPath);
      }
      violations.push(...findZeroCentsViolations(record[key], fullPath));
    }
  }
  return violations;
}

// @invariant [INV-04]
export function assertZeroCentsPayload(
  contractId: ZeroCentsContractId,
  payload: unknown,
): void {
  const violations = findZeroCentsViolations(payload);
  if (violations.length > 0) {
    throw new Error(
      `ZERO_CENTS_VIOLATION [${contractId}]: forbidden monetary field(s) ${violations.join(', ')}`,
    );
  }
}
