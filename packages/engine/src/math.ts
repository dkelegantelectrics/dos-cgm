// @invariant [INV-01]

export type Cents = bigint;
export type BasisPoints = number;
export type NormMinutesTenths = number;

export interface WeightedItem {
  readonly id: string;
  readonly weight: bigint;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Mathematical floor division `floor(a / b)` on arbitrary signed `BigInt`.
 */
// @invariant [INV-01]
export function floorDiv(a: bigint, b: bigint): bigint {
  if (b === 0n) {
    throw new RangeError('DIV_BY_ZERO');
  }
  const num = b < 0n ? -a : a;
  const den = b < 0n ? -b : b;
  const q = num / den;
  const r = num % den;
  return r < 0n ? q - 1n : q;
}

/**
 * Computes `floor(amountCents * bps / 10000)` strictly on `BigInt`.
 */
// @invariant [INV-01]
export function floorBps(amountCents: bigint, bps: number | bigint): bigint {
  if (typeof bps === 'number' && !Number.isSafeInteger(bps)) {
    throw new RangeError(`NON_INTEGER_BPS:${String(bps)}`);
  }
  const bpsBig = typeof bps === 'bigint' ? bps : BigInt(bps);
  return floorDiv(amountCents * bpsBig, 10000n);
}

/**
 * Exact formula `rnd(a, b) = floor((2*a + b) / (2*b))` for `a >= 0n, b > 0n` (03 §2.4).
 */
// @invariant [INV-01]
export function roundHalfUpPos(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) {
    throw new RangeError('NUMERATOR_MUST_BE_NON_NEGATIVE');
  }
  if (denominator <= 0n) {
    throw new RangeError('DENOMINATOR_MUST_BE_POSITIVE');
  }
  return (2n * numerator + denominator) / (2n * denominator);
}

/**
 * Sign-symmetric half-away-from-zero division for VAT and credit notes (04 §4.5, §7.4).
 */
// @invariant [INV-01]
export function roundDivHalfAway(n: bigint, d: bigint): bigint {
  if (d === 0n) {
    throw new RangeError('DIV_BY_ZERO');
  }
  const negative = (n < 0n) !== (d < 0n);
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  const q = (an + ad / 2n) / ad;
  return negative ? -q : q;
}

/**
 * Deterministic Largest Remainder distribution (03 §2.5):
 * - Validates all weights >= 0n and unique IDs;
 * - Requires sum(weights) > 0n whenever totalCents !== 0n (`ZERO_WEIGHT_SUM`);
 * - Ties broken strictly by ascending lexicographical `id`;
 * - Output is invariant under input array permutation and sums strictly to `totalCents`.
 */
// @invariant [INV-01]
export function allocateLargestRemainder(
  totalCents: bigint,
  weights: ReadonlyArray<WeightedItem>,
): Map<string, bigint> {
  const seenIds = new Set<string>();
  let weightSum = 0n;

  for (const item of weights) {
    if (seenIds.has(item.id)) {
      throw new RangeError(`DUPLICATE_WEIGHT_ID:${item.id}`);
    }
    seenIds.add(item.id);
    if (item.weight < 0n) {
      throw new RangeError(`NEGATIVE_WEIGHT:${item.id}`);
    }
    weightSum += item.weight;
  }

  if (totalCents === 0n) {
    const zeroMap = new Map<string, bigint>();
    const sortedIds = [...seenIds].sort(compareLex);
    for (const id of sortedIds) {
      zeroMap.set(id, 0n);
    }
    return zeroMap;
  }

  if (weightSum <= 0n) {
    throw new RangeError('ZERO_WEIGHT_SUM');
  }

  const sign = totalCents < 0n ? -1n : 1n;
  const absTotal = totalCents < 0n ? -totalCents : totalCents;

  interface Candidate {
    readonly id: string;
    quotient: bigint;
    readonly remainder: bigint;
  }

  let quotientSum = 0n;
  const candidates: Candidate[] = weights.map((item) => {
    const prod = absTotal * item.weight;
    const quotient = prod / weightSum;
    const remainder = prod % weightSum;
    quotientSum += quotient;
    return { id: item.id, quotient, remainder };
  });

  const missingCents = Number(absTotal - quotientSum);
  candidates.sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return compareLex(a.id, b.id);
  });

  for (let i = 0; i < missingCents; i += 1) {
    const target = candidates[i];
    if (target !== undefined) {
      target.quotient += 1n;
    }
  }

  candidates.sort((a, b) => compareLex(a.id, b.id));
  const out = new Map<string, bigint>();
  for (const cand of candidates) {
    out.set(cand.id, sign * cand.quotient);
  }
  return out;
}

/**
 * Ordered Last-Share Remainder rule (03 §2.5 #4, 04 §4.3, §4.5):
 * `sum(bpsList)` must equal `10000n`; shares `0..n-2` are floored on `|totalCents|`,
 * last share receives the exact signed remainder.
 */
// @invariant [INV-01]
export function splitByBps(totalCents: bigint, bpsList: readonly bigint[]): bigint[] {
  if (bpsList.length === 0) {
    throw new RangeError('BPS_SUM_NOT_10000');
  }
  let bpsSum = 0n;
  for (const b of bpsList) {
    if (b < 0n) {
      throw new RangeError('NEGATIVE_BPS');
    }
    bpsSum += b;
  }
  if (bpsSum !== 10000n) {
    throw new RangeError('BPS_SUM_NOT_10000');
  }

  const sign = totalCents < 0n ? -1n : 1n;
  const abs = totalCents < 0n ? -totalCents : totalCents;
  const out: bigint[] = [];
  let acc = 0n;

  for (let i = 0; i < bpsList.length - 1; i += 1) {
    const bps = bpsList[i]!;
    const part = (abs * bps) / 10000n;
    out.push(sign * part);
    acc += part;
  }
  out.push(sign * (abs - acc));
  return out;
}
