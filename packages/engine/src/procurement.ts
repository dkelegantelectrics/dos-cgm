// @invariant [INV-01], [INV-03], [INV-08]
// @contract [CTR-02], [CTR-03], [CTR-06], [CTR-08]
import type { RulesParameters } from '@dos-cgm/snapshots';
import { roundDivHalfAway, splitByBps } from './math.js';
import type { EngineSignal } from './pockets.js';

export type AllocKind = 'PROJECT_MATERIAL' | 'COMPANY_EXPENSE' | 'WARRANTY_DLP';

export type ExpenseCategory =
  | 'FUEL_VEHICLES'
  | 'TOOLS_CONSUMABLES'
  | 'OFFICE_SOFTWARE'
  | 'RENT_UTILITIES'
  | 'ACCOUNTING_SERVICES'
  | 'PRESALES_OVERHEAD'
  | 'OTHER_OVERHEAD';

export interface LineForSplit {
  readonly lineId: string;
  readonly costBasisCents: bigint;
  readonly skuCode: string | null;
  readonly correctsLineId: string | null;
}

export interface SplitInput {
  readonly splitNo: number;
  readonly kind: AllocKind;
  readonly projectId: string | null;
  readonly originProjectId?: string | null | undefined;
  readonly isRoughinBasket?: boolean | undefined;
  readonly expenseCategory: ExpenseCategory | null;
  readonly amountCents: bigint;
}

export interface SplitContext {
  readonly clientSuppliedByProject: ReadonlyMap<string, ReadonlySet<string>>;
  readonly creditableByProject?: ReadonlyMap<string, bigint> | undefined;
}

export type SplitViolationCode =
  | 'SPLIT_EMPTY'
  | 'SPLIT_SUM_MISMATCH'
  | 'SPLIT_SIGN_MISMATCH'
  | 'SPLIT_ZERO_AMOUNT'
  | 'SPLIT_NO_GAP'
  | 'PROJECT_REQUIRED'
  | 'PROJECT_FORBIDDEN_ON_EXPENSE'
  | 'ORIGIN_PROJECT_FORBIDDEN'
  | 'EXPENSE_CATEGORY_REQUIRED'
  | 'EXPENSE_CATEGORY_FORBIDDEN'
  | 'ROUGHIN_BASKET_FORBIDDEN'
  | 'DUPLICATE_TARGET'
  | 'CLIENT_SUPPLIED_NOT_ALLOCATABLE'
  | 'CREDIT_EXCEEDS_ORIGINAL';

export interface SplitViolation {
  readonly code: SplitViolationCode;
  readonly splitNo?: number | undefined;
  readonly detail: string;
}

/**
 * Pure validator for Node 4 `Split Allocation` across all 10 canonical violation codes (04 §4.5).
 */
// @contract [CTR-06]
// @invariant [INV-01], [INV-03], [INV-08]
export function validateSplitAllocation(
  line: LineForSplit,
  splits: readonly SplitInput[],
  ctx: SplitContext,
): SplitViolation[] {
  const violations: SplitViolation[] = [];
  if (splits.length === 0) {
    violations.push({
      code: 'SPLIT_EMPTY',
      detail: 'splits must not be empty',
    });
    return violations;
  }

  for (const rawSplit of splits) {
    if (!Number.isSafeInteger(rawSplit.splitNo)) {
      throw new RangeError(`INVALID_SPLIT_NO:${String(rawSplit.splitNo)}`);
    }
  }

  const lineSign = line.costBasisCents < 0n ? -1n : 1n;
  const sorted = [...splits].sort((a, b) => a.splitNo - b.splitNo);
  let sum = 0n;
  const seen = new Set<string>();
  const creditByProject = new Map<string, bigint>();

  sorted.forEach((s, i) => {
    if (s.splitNo !== i + 1) {
      violations.push({
        code: 'SPLIT_NO_GAP',
        splitNo: s.splitNo,
        detail: `expected ${String(i + 1)}`,
      });
    }
    if (s.amountCents === 0n) {
      violations.push({
        code: 'SPLIT_ZERO_AMOUNT',
        splitNo: s.splitNo,
        detail: 'zero share',
      });
    } else if ((s.amountCents < 0n ? -1n : 1n) !== lineSign) {
      violations.push({
        code: 'SPLIT_SIGN_MISMATCH',
        splitNo: s.splitNo,
        detail: 'sign differs from line',
      });
    }

    const hasProjectId = s.projectId !== null && s.projectId.trim().length > 0;
    const hasOriginProjectId =
      s.originProjectId !== undefined &&
      s.originProjectId !== null &&
      s.originProjectId.trim().length > 0;

    if (s.kind === 'PROJECT_MATERIAL') {
      if (!hasProjectId) {
        violations.push({
          code: 'PROJECT_REQUIRED',
          splitNo: s.splitNo,
          detail: 'project_id missing',
        });
      } else if (
        line.skuCode !== null &&
        ctx.clientSuppliedByProject.get(s.projectId!)?.has(line.skuCode) === true
      ) {
        violations.push({
          code: 'CLIENT_SUPPLIED_NOT_ALLOCATABLE',
          splitNo: s.splitNo,
          detail: line.skuCode,
        });
      }
      if (s.originProjectId !== undefined && s.originProjectId !== null) {
        violations.push({
          code: 'ORIGIN_PROJECT_FORBIDDEN',
          splitNo: s.splitNo,
          detail: 'origin_project_id forbidden on PROJECT_MATERIAL',
        });
      }
      if (s.expenseCategory !== null) {
        violations.push({
          code: 'EXPENSE_CATEGORY_FORBIDDEN',
          splitNo: s.splitNo,
          detail: 'expense_category forbidden on PROJECT_MATERIAL',
        });
      }
      if (line.correctsLineId !== null && s.projectId !== null) {
        const absAmt = s.amountCents < 0n ? -s.amountCents : s.amountCents;
        creditByProject.set(s.projectId, (creditByProject.get(s.projectId) ?? 0n) + absAmt);
      }
    } else if (s.kind === 'WARRANTY_DLP') {
      if (s.projectId !== null) {
        violations.push({
          code: 'PROJECT_FORBIDDEN_ON_EXPENSE',
          splitNo: s.splitNo,
          detail: 'use originProjectId for WARRANTY_DLP',
        });
      }
      if (!hasOriginProjectId) {
        violations.push({
          code: 'PROJECT_REQUIRED',
          splitNo: s.splitNo,
          detail: 'origin_project_id missing on WARRANTY_DLP',
        });
      }
      if (s.expenseCategory !== null) {
        violations.push({
          code: 'EXPENSE_CATEGORY_FORBIDDEN',
          splitNo: s.splitNo,
          detail: 'expense_category forbidden on WARRANTY_DLP',
        });
      }
      if (s.isRoughinBasket === true) {
        violations.push({
          code: 'ROUGHIN_BASKET_FORBIDDEN',
          splitNo: s.splitNo,
          detail: 'isRoughinBasket forbidden on WARRANTY_DLP',
        });
      }
    } else {
      if (s.projectId !== null) {
        violations.push({
          code: 'PROJECT_FORBIDDEN_ON_EXPENSE',
          splitNo: s.splitNo,
          detail: 'expense has project_id',
        });
      }
      if (s.originProjectId !== undefined && s.originProjectId !== null) {
        violations.push({
          code: 'ORIGIN_PROJECT_FORBIDDEN',
          splitNo: s.splitNo,
          detail: 'origin_project_id forbidden on COMPANY_EXPENSE',
        });
      }
      if (s.expenseCategory === null) {
        violations.push({
          code: 'EXPENSE_CATEGORY_REQUIRED',
          splitNo: s.splitNo,
          detail: 'category missing',
        });
      }
      if (s.isRoughinBasket === true) {
        violations.push({
          code: 'ROUGHIN_BASKET_FORBIDDEN',
          splitNo: s.splitNo,
          detail: 'isRoughinBasket forbidden on COMPANY_EXPENSE',
        });
      }
    }

    const target = `${s.kind}|${s.projectId ?? ''}|${s.originProjectId ?? ''}|${s.expenseCategory ?? ''}`;
    if (seen.has(target)) {
      violations.push({
        code: 'DUPLICATE_TARGET',
        splitNo: s.splitNo,
        detail: target,
      });
    }
    seen.add(target);
    sum += s.amountCents;
  });

  if (sum !== line.costBasisCents) {
    violations.push({
      code: 'SPLIT_SUM_MISMATCH',
      detail: `sum=${sum.toString()} line=${line.costBasisCents.toString()}`,
    });
  }

  for (const [project, credited] of creditByProject) {
    if (credited > (ctx.creditableByProject?.get(project) ?? 0n)) {
      violations.push({
        code: 'CREDIT_EXCEEDS_ORIGINAL',
        detail: project,
      });
    }
  }

  return violations;
}

/**
 * Strict string-to-cents parser with zero floating-point conversion ("12.5" -> 1250n, "-3,07" -> -307n).
 */
// @invariant [INV-01]
export function parseDecimalToCents(raw: string): bigint {
  const m = /^(-?)(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!m) {
    throw new RangeError(`BAD_DECIMAL:${raw}`);
  }
  const sign = m[1];
  const whole = m[2]!;
  const frac = (m[3] ?? '').padEnd(2, '0');
  const cents = BigInt(whole) * 100n + BigInt(frac);
  return sign === '-' ? -cents : cents;
}

/**
 * Strict string-to-milli-units parser with zero floating-point conversion ("1" -> 1000n, "2.375" -> 2375n).
 */
// @invariant [INV-01]
export function parseDecimalToMilli(raw: string): bigint {
  const m = /^(-?)(\d{1,12})(?:[.,](\d{1,3}))?$/.exec(raw.trim());
  if (!m) {
    throw new RangeError(`BAD_DECIMAL_MILLI:${raw}`);
  }
  const sign = m[1];
  const whole = m[2]!;
  const frac = (m[3] ?? '').padEnd(3, '0');
  const milli = BigInt(whole) * 1000n + BigInt(frac);
  return sign === '-' ? -milli : milli;
}

// @invariant [INV-01]
export function formatCents(c: bigint): string {
  const neg = c < 0n;
  const a = neg ? -c : c;
  return `${neg ? '-' : ''}${(a / 100n).toString()}.${(a % 100n).toString().padStart(2, '0')}`;
}

// @contract [CTR-03]
// @invariant [INV-01]
export const MILESTONE_BPS = [4000n, 4000n, 2000n] as const;

export function milestoneAmounts(groupNetCents: bigint): [bigint, bigint, bigint] {
  const parts = splitByBps(groupNetCents, MILESTONE_BPS);
  return [parts[0]!, parts[1]!, parts[2]!];
}

export function lastMilestoneAmount(groupNetCents: bigint, alreadyInvoicedCents: bigint): bigint {
  return groupNetCents - alreadyInvoicedCents;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Spreads a commercial adjustment over VAT/item-class groups sorted lexicographically by key;
 * the last group receives the exact signed remainder (04 §8.4).
 */
// @contract [CTR-03]
// @invariant [INV-01]
export function spreadAdjustment(
  adjCents: bigint,
  weights: ReadonlyMap<string, bigint>,
): Map<string, bigint> {
  const keys = [...weights.keys()].sort(compareLex);
  let total = 0n;
  for (const k of keys) {
    const w = weights.get(k)!;
    if (w < 0n) {
      throw new RangeError(`NEGATIVE_GROUP_WEIGHT:${k}`);
    }
    total += w;
  }

  if (adjCents === 0n) {
    const zeroOut = new Map<string, bigint>();
    for (const k of keys) {
      zeroOut.set(k, 0n);
    }
    return zeroOut;
  }

  if (keys.length === 0 || total <= 0n) {
    throw new RangeError('ZERO_WEIGHT_SUM');
  }

  const sign = adjCents < 0n ? -1n : 1n;
  const abs = adjCents < 0n ? -adjCents : adjCents;
  const out = new Map<string, bigint>();
  let acc = 0n;

  keys.forEach((k, idx) => {
    const w = weights.get(k)!;
    const part = idx === keys.length - 1 ? abs - acc : (abs * w) / total;
    acc += part;
    out.set(k, sign * part);
  });

  return out;
}

// @contract [CTR-03]
// @invariant [INV-01]
export function lineNetCents(quantityMilli: bigint, unitPriceCents: bigint): bigint {
  return roundDivHalfAway(quantityMilli * unitPriceCents, 1000n);
}

// @contract [CTR-03]
// @invariant [INV-01]
export function lineVatCents(netCents: bigint, vatBps: bigint): bigint {
  return roundDivHalfAway(netCents * vatBps, 10000n);
}

// @contract [CTR-06]
// @invariant [INV-01]
export const MAX_DRIFT_BPS = 1_000_000n;

export function computePriceDriftBps(
  obs: { readonly netCents: bigint; readonly quantityMilli: bigint },
  baselineUnitCostCents: bigint,
): bigint {
  if (obs.quantityMilli <= 0n || obs.netCents <= 0n || baselineUnitCostCents <= 0n) {
    throw new RangeError('DRIFT_INPUT_NOT_POSITIVE');
  }
  const den = baselineUnitCostCents * obs.quantityMilli;
  const num = (obs.netCents * 1000n - den) * 10000n;
  const raw = roundDivHalfAway(num, den);
  return raw < -10000n ? -10000n : raw > MAX_DRIFT_BPS ? MAX_DRIFT_BPS : raw;
}

export function isDriftAlert(driftBps: bigint, thresholdBps: bigint): boolean {
  const abs = driftBps < 0n ? -driftBps : driftBps;
  return abs >= thresholdBps;
}

export interface EvaluateRoughinBasketInput {
  readonly projectId: string;
  readonly actualSparkreceiptRoughinCents: bigint;
  readonly graphExpectedRoughinCents: bigint;
  readonly comparatorProjectId?: string | null | undefined;
  readonly comparatorRatioBps?: number | null | undefined;
  readonly rules: Pick<RulesParameters, 'roughin_basket_drift_threshold_bps'>;
}

export interface RoughinBasketEvaluation {
  readonly projectId: string;
  readonly comparatorProjectId: string | null;
  readonly roughinBasketRatioBps: number;
  readonly baselineComparatorBps: number;
  readonly deviationBps: number;
  readonly isDriftAlert: boolean;
  readonly interruptFieldShifts: false;
  readonly signals: readonly EngineSignal[];
}

/**
 * Whole-Project Rough-In Material Basket Control (04 §5.6):
 * `roughin_basket_ratio_bps = floor(actual_sparkreceipt_roughin_cents * 10000 / graph_expected_roughin_cents)`.
 * Emits `DECISION_SIGNAL` `ROUGHIN_BASKET_DRIFT_ALERT` when deviation exceeds `roughin_basket_drift_threshold_bps`
 * without stopping field shifts.
 */
// @contract [CTR-02], [CTR-06], [CTR-08]
// @invariant [INV-01]
export function evaluateRoughinBasketBenchmark(
  input: EvaluateRoughinBasketInput,
): RoughinBasketEvaluation {
  if (input.actualSparkreceiptRoughinCents < 0n) {
    throw new RangeError('ROUGHIN_ACTUAL_MUST_BE_NON_NEGATIVE');
  }
  if (input.graphExpectedRoughinCents <= 0n) {
    throw new RangeError('ROUGHIN_GRAPH_EXPECTED_MUST_BE_POSITIVE');
  }
  if (
    !Number.isSafeInteger(input.rules.roughin_basket_drift_threshold_bps) ||
    input.rules.roughin_basket_drift_threshold_bps < 0
  ) {
    throw new RangeError('INVALID_ROUGHIN_DRIFT_THRESHOLD_BPS');
  }
  if (
    input.comparatorRatioBps !== undefined &&
    input.comparatorRatioBps !== null &&
    (!Number.isSafeInteger(input.comparatorRatioBps) || input.comparatorRatioBps <= 0)
  ) {
    throw new RangeError('INVALID_COMPARATOR_RATIO_BPS');
  }

  const rawRatio =
    (input.actualSparkreceiptRoughinCents * 10000n) / input.graphExpectedRoughinCents;
  const maxSafeBig = BigInt(Number.MAX_SAFE_INTEGER);
  const roughinBasketRatioBps =
    rawRatio > maxSafeBig ? Number.MAX_SAFE_INTEGER : Number(rawRatio);
  const baselineComparatorBps = input.comparatorRatioBps ?? 10000;
  const signedDiff = roughinBasketRatioBps - baselineComparatorBps;
  const deviationBps = signedDiff < 0 ? -signedDiff : signedDiff;
  const alertTriggered = deviationBps > input.rules.roughin_basket_drift_threshold_bps;

  const signals: EngineSignal[] = alertTriggered
    ? [
        {
          code: 'ROUGHIN_BASKET_DRIFT_ALERT',
          severity: 'DECISION_SIGNAL',
          detail: `Project '${input.projectId}' rough-in basket ratio ${String(roughinBasketRatioBps)} bps deviates by ${String(deviationBps)} bps from baseline ${String(baselineComparatorBps)} bps (threshold=${String(input.rules.roughin_basket_drift_threshold_bps)} bps)`,
        },
      ]
    : [];

  return {
    projectId: input.projectId,
    comparatorProjectId: input.comparatorProjectId ?? null,
    roughinBasketRatioBps,
    baselineComparatorBps,
    deviationBps,
    isDriftAlert: alertTriggered,
    interruptFieldShifts: false,
    signals,
  };
}
