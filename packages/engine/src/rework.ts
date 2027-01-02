// @invariant [INV-01], [INV-03], [INV-04], [INV-05], [INV-06]
// @contract [CTR-04], [CTR-06], [CTR-08]
import type { ApprovalStatus, EmployeeRole, RulesParameters } from '@dos-cgm/snapshots';
import type { LedgerTransactionInput } from './ledger.js';
import { floorBps, roundHalfUpPos } from './math.js';
import type { EngineSignal } from './pockets.js';
import {
  assertDirectorApproval,
  resolveDirectorApprovalMeta,
  type DirectorApprovalMeta,
} from './rules.js';

const PERIOD_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export const REWORK_CAUSES = [
  'SELF_DEFECT',
  'THIRD_PARTY_DAMAGE',
  'UNCOMMUNICATED_CHANGE',
  'CALIBRATION',
  'CLIENT_CHANGE',
] as const;
export type ReworkCause = (typeof REWORK_CAUSES)[number];

export const REWORK_QUEUES = ['SELF_REWORK', 'REWORK_ASSIGNEE'] as const;
export type ReworkQueue = (typeof REWORK_QUEUES)[number];

export const EOP_SETTLEMENT_STATUSES = [
  'NOT_ELIGIBLE',
  'PENDING_MONTH_CLOSE',
  'SETTLED',
] as const;
export type EopSettlementStatus = (typeof EOP_SETTLEMENT_STATUSES)[number];

export const BONUS_DEBT_STATUSES = ['OPEN', 'CLEARED', 'WRITTEN_OFF'] as const;
export type BonusDebtStatus = (typeof BONUS_DEBT_STATUSES)[number];

export const REWORK_ADVISOR_FLAGS = [
  'SAME_SITE',
  'GRADE_FIT',
  'GRADE_MISMATCH',
  'CRITICAL_PATH_RISK',
  'OFF_SITE_TRAVEL',
  'BUSY_OTHER_SITE',
  'ZERO_DEFECT_ACTIVE',
  'ADMISSION_OK',
  'ADMISSION_SOFT_WARNING',
] as const;
export type ReworkAdvisorFlag = (typeof REWORK_ADVISOR_FLAGS)[number];

export interface DefectRatesBpsResult {
  readonly batchDefectRateBps: number;
  readonly nodeTotalDefectRateBps: number;
}

/**
 * Computes rework cost `rnd(W_rework * R * K, 600 * 10000)` strictly in `BigInt` cents (03 §5.2).
 */
// @invariant [INV-01]
export function computeReworkCostCents(
  wReworkMinutesTenths: number,
  standardHourRateCents: bigint,
  conditionsBps = 10000,
): bigint {
  if (!Number.isSafeInteger(wReworkMinutesTenths) || wReworkMinutesTenths < 0) {
    throw new RangeError(`INVALID_W_REWORK_MINUTES_TENTHS:${String(wReworkMinutesTenths)}`);
  }
  if (standardHourRateCents <= 0n) {
    throw new RangeError('STANDARD_HOUR_RATE_MUST_BE_POSITIVE');
  }
  if (!Number.isSafeInteger(conditionsBps) || conditionsBps <= 0) {
    throw new RangeError(`INVALID_CONDITIONS_BPS:${String(conditionsBps)}`);
  }
  return roundHalfUpPos(
    BigInt(wReworkMinutesTenths) * standardHourRateCents * BigInt(conditionsBps),
    600n * 10000n,
  );
}

/**
 * Computes deterministic defect rate basis points for the inspected batch and total node (`00 §5`, `TV-01 D16`).
 */
// @invariant [INV-01]
export function computeDefectRatesBps(params: {
  readonly defectQtyMilli: number;
  readonly batchQtyMilli: number;
  readonly nodeTotalQtyMilli: number;
}): DefectRatesBpsResult {
  const { defectQtyMilli, batchQtyMilli, nodeTotalQtyMilli } = params;
  if (!Number.isSafeInteger(defectQtyMilli) || defectQtyMilli < 0) {
    throw new RangeError('INVALID_DEFECT_QTY');
  }
  if (!Number.isSafeInteger(batchQtyMilli) || batchQtyMilli <= 0) {
    throw new RangeError('INVALID_BATCH_QTY');
  }
  if (!Number.isSafeInteger(nodeTotalQtyMilli) || nodeTotalQtyMilli <= 0) {
    throw new RangeError('INVALID_NODE_TOTAL_QTY');
  }
  if (defectQtyMilli > batchQtyMilli || defectQtyMilli > nodeTotalQtyMilli) {
    throw new RangeError('DEFECT_QTY_EXCEEDS_TOTAL');
  }

  return {
    batchDefectRateBps: Number((BigInt(defectQtyMilli) * 10000n) / BigInt(batchQtyMilli)),
    nodeTotalDefectRateBps: Number(
      (BigInt(defectQtyMilli) * 10000n) / BigInt(nodeTotalQtyMilli),
    ),
  };
}

export interface BonusDebtRecord {
  readonly debtId: string;
  readonly employeeId: string;
  readonly originProjectId: string;
  readonly openedPeriod: string;
  readonly openingCents: bigint;
  readonly recoveredCents: bigint;
  readonly writtenOffCents: bigint;
  readonly remainingCents: bigint;
  readonly recoveryCapBps: number;
  readonly status: BonusDebtStatus;
}

export interface EvaluateReworkEventInput {
  readonly reworkId: string;
  readonly projectId: string;
  readonly originProjectId?: string | undefined;
  readonly periodKey: string;
  readonly rulesVersionId?: string | undefined;
  readonly cause: ReworkCause;
  readonly queue?: ReworkQueue | null | undefined;
  readonly wReworkMinutesTenths?: number | undefined;
  readonly standardHourRateCents?: bigint | undefined;
  readonly conditionsBps?: number | undefined;
  readonly cReworkCents?: bigint | undefined;
  readonly faultEmployeeId?: string | null | undefined;
  readonly faultEmployeeStreakBefore?: number | undefined;
  readonly faultMilestoneHeldCents?: bigint | undefined;
  readonly assigneeEmployeeId?: string | null | undefined;
  readonly assigneeGrossWithReworkCents?: bigint | undefined;
  readonly assigneeGrossWithoutReworkCents?: bigint | undefined;
  readonly debtRecoveryCapBps?: number | undefined;
  readonly directorApproval?: DirectorApprovalMeta | undefined;
  readonly status?: ApprovalStatus | undefined;
  readonly approvedByRole?: EmployeeRole | undefined;
  readonly reason?: string | null | undefined;
}

export interface EvaluateReworkEventResult {
  readonly reworkId: string;
  readonly projectId: string;
  readonly originProjectId: string;
  readonly cause: ReworkCause;
  readonly queue: ReworkQueue | null;
  readonly cReworkCents: bigint;
  readonly deductedFromHeldCents: bigint;
  readonly subrogatedFromBufferCents: bigint;
  readonly debtOpenedCents: bigint;
  readonly assigneeMarginalCents: bigint;
  readonly returnedToBufferCents: bigint;
  readonly bufferDeltaCents: bigint;
  readonly additionalPieceMinutesTenths: number;
  readonly resetZeroDefectStreak: boolean;
  readonly faultEmployeeStreakAfter: number;
  readonly bonusDebtRecord: BonusDebtRecord | null;
  readonly ledgerTransactions: readonly LedgerTransactionInput[];
  readonly signals: readonly EngineSignal[];
}

function resolveReworkCostFromInput(input: EvaluateReworkEventInput): bigint {
  if (input.cReworkCents !== undefined) {
    if (input.cReworkCents < 0n) {
      throw new RangeError('NEGATIVE_C_REWORK_CENTS');
    }
    if (
      input.wReworkMinutesTenths !== undefined &&
      input.standardHourRateCents !== undefined
    ) {
      const computed = computeReworkCostCents(
        input.wReworkMinutesTenths,
        input.standardHourRateCents,
        input.conditionsBps ?? 10000,
      );
      if (computed !== input.cReworkCents) {
        throw new Error(
          `REWORK_COST_MISMATCH: expected ${computed.toString()} !== provided ${input.cReworkCents.toString()}`,
        );
      }
    }
    return input.cReworkCents;
  }

  if (
    input.wReworkMinutesTenths === undefined ||
    input.standardHourRateCents === undefined
  ) {
    throw new Error('REWORK_COST_INPUT_REQUIRED');
  }
  return computeReworkCostCents(
    input.wReworkMinutesTenths,
    input.standardHourRateCents,
    input.conditionsBps ?? 10000,
  );
}

/**
 * Evaluates rework cause separation, Queue 1 (`SELF_REWORK`) vs Queue 2 (`REWORK_ASSIGNEE`),
 * immediate `3. Buffer / AWP` subrogation on `originProjectId` (`Rule B`), and marginal assignee cost (`03 §5`).
 */
// @invariant [INV-01], [INV-05], [INV-06]
export function evaluateReworkEvent(
  input: EvaluateReworkEventInput,
): EvaluateReworkEventResult {
  if (input.reworkId.trim().length === 0) {
    throw new Error('REWORK_ID_REQUIRED');
  }
  if (input.projectId.trim().length === 0) {
    throw new Error('PROJECT_ID_REQUIRED');
  }
  if (input.originProjectId !== undefined && input.originProjectId.trim().length === 0) {
    throw new Error('ORIGIN_PROJECT_ID_REQUIRED');
  }

  const originProjectId = (input.originProjectId ?? input.projectId).trim();
  const cReworkCents = resolveReworkCostFromInput(input);
  const streakBefore = input.faultEmployeeStreakBefore ?? 0;
  const rulesVersionId = input.rulesVersionId ?? 'RV_ACTIVE';

  if (input.cause !== 'SELF_DEFECT') {
    const chargesBuffer =
      input.cause === 'UNCOMMUNICATED_CHANGE' || input.cause === 'CALIBRATION';
    const bufferDeltaCents = chargesBuffer ? -cReworkCents : 0n;
    const signals: EngineSignal[] =
      input.cause === 'UNCOMMUNICATED_CHANGE'
        ? [
            {
              code: 'UNCOMMUNICATED_CHANGE',
              severity: 'DECISION_SIGNAL',
              detail: `reworkId=${input.reworkId} projectId=${input.projectId} bufferChargeCents=${cReworkCents.toString()}`,
            },
          ]
        : [];

    return {
      reworkId: input.reworkId,
      projectId: input.projectId,
      originProjectId,
      cause: input.cause,
      queue: null,
      cReworkCents,
      deductedFromHeldCents: 0n,
      subrogatedFromBufferCents: 0n,
      debtOpenedCents: 0n,
      assigneeMarginalCents: cReworkCents,
      returnedToBufferCents: 0n,
      bufferDeltaCents,
      additionalPieceMinutesTenths: input.wReworkMinutesTenths ?? 0,
      resetZeroDefectStreak: false,
      faultEmployeeStreakAfter: streakBefore,
      bonusDebtRecord: null,
      ledgerTransactions: [],
      signals,
    };
  }

  // SELF_DEFECT
  const faultEmployeeId = (input.faultEmployeeId ?? '').trim();
  if (faultEmployeeId.length === 0) {
    throw new Error('FAULT_EMPLOYEE_ID_REQUIRED');
  }
  const queue = input.queue ?? null;
  if (queue === null) {
    throw new Error('SELF_DEFECT_QUEUE_REQUIRED');
  }

  if (queue === 'SELF_REWORK') {
    // Queue 1: shift base pay untouched ([P0]), 0 additional piecework minutes, 0 cent deduction/debt, streak -> 0
    return {
      reworkId: input.reworkId,
      projectId: input.projectId,
      originProjectId,
      cause: 'SELF_DEFECT',
      queue: 'SELF_REWORK',
      cReworkCents,
      deductedFromHeldCents: 0n,
      subrogatedFromBufferCents: 0n,
      debtOpenedCents: 0n,
      assigneeMarginalCents: 0n,
      returnedToBufferCents: 0n,
      bufferDeltaCents: 0n,
      additionalPieceMinutesTenths: 0,
      resetZeroDefectStreak: true,
      faultEmployeeStreakAfter: 0,
      bonusDebtRecord: null,
      ledgerTransactions: [],
      signals: [],
    };
  }

  // Queue 2: REWORK_ASSIGNEE — requires explicit DIRECTOR approval & reason ([INV-06])
  const reasonTrimmed = assertDirectorApproval(
    resolveDirectorApprovalMeta({
      directorApproval: input.directorApproval,
      status: input.status,
      actorRole: input.approvedByRole,
      reason: input.reason,
    }),
    `REWORK_ASSIGNEE '${input.reworkId}'`,
  );

  const faultMilestoneHeldCents = input.faultMilestoneHeldCents ?? 0n;
  if (faultMilestoneHeldCents < 0n) {
    throw new RangeError('NEGATIVE_FAULT_MILESTONE_HELD');
  }

  // Step 1: Absorb up to 100% of unpaid HELD on the defective milestone
  const deductedFromHeldCents =
    cReworkCents < faultMilestoneHeldCents ? cReworkCents : faultMilestoneHeldCents;

  // Step 2: Immediate subrogation from P3_BUFFER_AWP of originProjectId (Rule B, [P1])
  const deficitCents = cReworkCents - deductedFromHeldCents;
  const subrogatedFromBufferCents = deficitCents;
  const debtOpenedCents = deficitCents;

  // Step 3: Assignee marginal cost M = max(0, Gross_with - Gross_without)
  let assigneeMarginalCents = cReworkCents;
  if (
    input.assigneeGrossWithReworkCents !== undefined &&
    input.assigneeGrossWithoutReworkCents !== undefined
  ) {
    const diff =
      input.assigneeGrossWithReworkCents - input.assigneeGrossWithoutReworkCents;
    assigneeMarginalCents = diff > 0n ? diff : 0n;
  }

  const returnedToBufferCents =
    assigneeMarginalCents < deductedFromHeldCents
      ? deductedFromHeldCents - assigneeMarginalCents
      : 0n;

  const bufferDeltaCents = returnedToBufferCents - subrogatedFromBufferCents;

  const ledgerTransactions: LedgerTransactionInput[] = [];
  if (deductedFromHeldCents > 0n) {
    ledgerTransactions.push({
      id: `TX-RWK-DEDUCT-${input.reworkId}`,
      employeeId: faultEmployeeId,
      projectId: input.projectId,
      originProjectId,
      periodKey: input.periodKey,
      bucket: 'HELD',
      txType: 'REWORK_DEDUCT',
      amountCents: -deductedFromHeldCents,
      sourceRef: input.reworkId,
      rulesVersionId,
      status: 'APPROVED',
      reason: reasonTrimmed,
    });
  }

  let bonusDebtRecord: BonusDebtRecord | null = null;
  if (debtOpenedCents > 0n) {
    if (input.debtRecoveryCapBps === undefined) {
      throw new Error('RULES_PARAMETER_MISSING: debtRecoveryCapBps');
    }
    const recoveryCapBps = input.debtRecoveryCapBps;
    if (
      !Number.isSafeInteger(recoveryCapBps) ||
      recoveryCapBps < 0 ||
      recoveryCapBps > 5000
    ) {
      throw new RangeError(`INVALID_DEBT_RECOVERY_CAP_BPS:${String(recoveryCapBps)}`);
    }

    bonusDebtRecord = {
      debtId: `DEBT-${input.reworkId}`,
      employeeId: faultEmployeeId,
      originProjectId,
      openedPeriod: input.periodKey,
      openingCents: debtOpenedCents,
      recoveredCents: 0n,
      writtenOffCents: 0n,
      remainingCents: debtOpenedCents,
      recoveryCapBps,
      status: 'OPEN',
    };

    ledgerTransactions.push({
      id: `TX-DEBT-OPEN-${input.reworkId}`,
      employeeId: faultEmployeeId,
      projectId: input.projectId,
      originProjectId,
      periodKey: input.periodKey,
      bucket: 'DEBT',
      txType: 'BONUS_DEBT_OPEN',
      amountCents: -debtOpenedCents,
      sourceRef: input.reworkId,
      rulesVersionId,
      status: 'APPROVED',
      reason: reasonTrimmed,
    });
  }

  return {
    reworkId: input.reworkId,
    projectId: input.projectId,
    originProjectId,
    cause: 'SELF_DEFECT',
    queue: 'REWORK_ASSIGNEE',
    cReworkCents,
    deductedFromHeldCents,
    subrogatedFromBufferCents,
    debtOpenedCents,
    assigneeMarginalCents,
    returnedToBufferCents,
    bufferDeltaCents,
    additionalPieceMinutesTenths: input.wReworkMinutesTenths ?? 0,
    resetZeroDefectStreak: true,
    faultEmployeeStreakAfter: 0,
    bonusDebtRecord,
    ledgerTransactions,
    signals: [],
  };
}

export interface AvailableBonusPoolBreakdown {
  readonly availExcessCents?: bigint | undefined;
  readonly zeroDefectAvailCents?: bigint | undefined;
  readonly escrowReleaseCents?: bigint | undefined;
  readonly eopBonusCents?: bigint | undefined;
  readonly netDeferredCreditAvailCents?: bigint | undefined;
}

export interface DebtRecoveryRoutingItem {
  readonly debtId: string;
  readonly originProjectId: string;
  readonly originProjectSettlementStatus: EopSettlementStatus;
  readonly targetPocket: 'P3_BUFFER_AWP' | 'P6_COMPANY_EXPENSES';
  readonly targetProjectId: string | null;
  readonly recoveredCents: bigint;
}

export interface DebtWriteOffItem {
  readonly debtId: string;
  readonly originProjectId: string;
  readonly unrecoveredLossCents: bigint;
}

export interface RecoverBonusDebtInput {
  readonly employeeId: string;
  readonly periodKey: string;
  readonly rulesVersionId?: string | undefined;
  readonly availableBonusPool: AvailableBonusPoolBreakdown | bigint;
  readonly debtRecoveryCapBps: number;
  readonly openDebts: readonly BonusDebtRecord[];
  readonly originProjectStatuses?:
    | ReadonlyMap<string, EopSettlementStatus>
    | Readonly<Record<string, EopSettlementStatus>>
    | undefined;
  readonly isOffboarding?: boolean | undefined;
  readonly directorApproval?: DirectorApprovalMeta | undefined;
  readonly approvalStatus?: ApprovalStatus | undefined;
  readonly approvedByRole?: EmployeeRole | undefined;
  readonly reason?: string | undefined;
}

export interface RecoverBonusDebtResult {
  readonly availableBonusPoolCents: bigint;
  readonly capCents: bigint;
  readonly totalOpenDebtBeforeCents: bigint;
  readonly debtRecoveryCents: bigint;
  readonly remainingOpenDebtAfterCents: bigint;
  readonly unrecoveredLossCents: bigint;
  readonly retainedAvailableBonusCents: bigint;
  readonly recoveryRoutings: readonly DebtRecoveryRoutingItem[];
  readonly writeOffs: readonly DebtWriteOffItem[];
  readonly updatedDebts: readonly BonusDebtRecord[];
  readonly ledgerTransactions: readonly LedgerTransactionInput[];
}

function computeAvailableBonusPoolCents(
  pool: AvailableBonusPoolBreakdown | bigint,
): bigint {
  if (typeof pool === 'bigint') {
    if (pool < 0n) {
      throw new RangeError('NEGATIVE_AVAILABLE_BONUS_POOL');
    }
    return pool;
  }
  const availExcess = pool.availExcessCents ?? 0n;
  const zeroDefect = pool.zeroDefectAvailCents ?? 0n;
  const escrowRelease = pool.escrowReleaseCents ?? 0n;
  const eopBonus = pool.eopBonusCents ?? 0n;
  const netDeferred = pool.netDeferredCreditAvailCents ?? 0n;

  if (
    availExcess < 0n ||
    zeroDefect < 0n ||
    escrowRelease < 0n ||
    eopBonus < 0n ||
    netDeferred < 0n
  ) {
    throw new RangeError('NEGATIVE_AVAILABLE_BONUS_COMPONENT');
  }
  return availExcess + zeroDefect + escrowRelease + eopBonus + netDeferred;
}

function requireSettlementStatus(
  statuses: RecoverBonusDebtInput['originProjectStatuses'],
  originProjectId: string,
): EopSettlementStatus {
  let found: EopSettlementStatus | undefined;
  if (statuses instanceof Map) {
    found = statuses.get(originProjectId);
  } else if (statuses !== undefined) {
    const rec = statuses as Readonly<Record<string, EopSettlementStatus>>;
    found = rec[originProjectId];
  }
  if (found === undefined) {
    throw new Error(
      `ORIGIN_PROJECT_STATUS_REQUIRED: missing settlement status for originProjectId='${originProjectId}'`,
    );
  }
  return found;
}

/**
 * Unified `debt_recovery_cap_bps` (`<= 5000 bps`, `floor`) strictly on approved `AVAILABLE` bonuses
 * identically for active monthly runs AND offboarding (`Rule C`, `03 §5.3`, `[P0]`, `[P3]`, `[INV-03]`, `[INV-05]`, `[INV-06]`):
 * - Base pay (`B_shadow + B_live`) and newly accrued `HELD` escrow are never touched;
 * - Debts opened in the current month (`debt.openedPeriod === periodKey`) are never recovered from `AVAILABLE` in the same month;
 * - FIFO recovery routes to `P3_BUFFER_AWP` of `originProjectId` while open, or `P6_COMPANY_EXPENSES` if `SETTLED`;
 * - On offboarding (`isOffboarding === true`), writes off remaining balance via `DEBT_WRITE_OFF -> unrecovered_loss`.
 */
// @invariant [INV-01], [INV-03], [INV-05], [INV-06]
export function recoverBonusDebt(input: RecoverBonusDebtInput): RecoverBonusDebtResult {
  if (!PERIOD_KEY_RE.test(input.periodKey)) {
    throw new Error(`INVALID_PERIOD_KEY:${input.periodKey}`);
  }
  if (
    !Number.isSafeInteger(input.debtRecoveryCapBps) ||
    input.debtRecoveryCapBps < 0 ||
    input.debtRecoveryCapBps > 5000
  ) {
    throw new RangeError(
      `INVALID_DEBT_RECOVERY_CAP_BPS:${String(input.debtRecoveryCapBps)}`,
    );
  }

  const availableBonusPoolCents = computeAvailableBonusPoolCents(input.availableBonusPool);
  const capCents = floorBps(availableBonusPoolCents, input.debtRecoveryCapBps);
  const isOffboarding = input.isOffboarding === true;
  const rulesVersionId = input.rulesVersionId ?? 'RV_ACTIVE';

  let totalOpenDebtBeforeCents = 0n;
  for (const debt of input.openDebts) {
    if (debt.status === 'OPEN' && debt.remainingCents > 0n) {
      if (!PERIOD_KEY_RE.test(debt.openedPeriod)) {
        throw new Error(`INVALID_DEBT_OPENED_PERIOD:${debt.openedPeriod}`);
      }
      if (debt.openedPeriod > input.periodKey) {
        throw new Error(
          `FUTURE_DEBT_PERIOD_INVALID: debt '${debt.debtId}' openedPeriod=${debt.openedPeriod} > periodKey=${input.periodKey}`,
        );
      }
      if (
        debt.recoveryCapBps !== undefined &&
        (!Number.isSafeInteger(debt.recoveryCapBps) ||
          debt.recoveryCapBps < 0 ||
          debt.recoveryCapBps > 5000)
      ) {
        throw new RangeError(
          `INVALID_DEBT_RECOVERY_CAP_BPS:${String(debt.recoveryCapBps)}`,
        );
      }
      requireSettlementStatus(input.originProjectStatuses, debt.originProjectId);
      totalOpenDebtBeforeCents += debt.remainingCents;
    }
  }

  let remainingGlobalCap = capCents;
  let actualDebtRecoveryCents = 0n;
  let approvedHitlReason: string | null = null;

  const ensureHitlReason = (context: string): string => {
    if (approvedHitlReason !== null) {
      return approvedHitlReason;
    }
    approvedHitlReason = assertDirectorApproval(
      resolveDirectorApprovalMeta({
        directorApproval: input.directorApproval,
        status: input.approvalStatus,
        actorRole: input.approvedByRole,
        reason: input.reason,
      }),
      context,
    );
    return approvedHitlReason;
  };

  const recoveryRoutings: DebtRecoveryRoutingItem[] = [];
  const writeOffs: DebtWriteOffItem[] = [];
  const updatedDebts: BonusDebtRecord[] = [];
  const ledgerTransactions: LedgerTransactionInput[] = [];
  let remainingOpenDebtAfterCents = 0n;
  let unrecoveredLossCents = 0n;

  for (const debt of input.openDebts) {
    if (debt.status !== 'OPEN' || debt.remainingCents <= 0n) {
      updatedDebts.push(debt);
      continue;
    }

    const originStatus = requireSettlementStatus(
      input.originProjectStatuses,
      debt.originProjectId,
    );

    let take = 0n;
    if (debt.openedPeriod < input.periodKey) {
      const effectiveCapBps =
        debt.recoveryCapBps !== undefined &&
        debt.recoveryCapBps < input.debtRecoveryCapBps
          ? debt.recoveryCapBps
          : input.debtRecoveryCapBps;
      const perDebtCapCents = floorBps(availableBonusPoolCents, effectiveCapBps);
      const maxForDebt =
        remainingGlobalCap < perDebtCapCents ? remainingGlobalCap : perDebtCapCents;
      take = maxForDebt < debt.remainingCents ? maxForDebt : debt.remainingCents;
      remainingGlobalCap -= take;
      actualDebtRecoveryCents += take;
    }

    if (take > 0n) {
      const reason = ensureHitlReason(
        `BONUS_DEBT_RECOVERY employee=${input.employeeId} debt=${debt.debtId}`,
      );
      const isSettled = originStatus === 'SETTLED';
      recoveryRoutings.push({
        debtId: debt.debtId,
        originProjectId: debt.originProjectId,
        originProjectSettlementStatus: originStatus,
        targetPocket: isSettled ? 'P6_COMPANY_EXPENSES' : 'P3_BUFFER_AWP',
        targetProjectId: isSettled ? null : debt.originProjectId,
        recoveredCents: take,
      });

      ledgerTransactions.push(
        {
          id: `TX-DEBT-REC-AVAIL-${input.periodKey}-${debt.debtId}`,
          employeeId: input.employeeId,
          projectId: isSettled ? null : debt.originProjectId,
          originProjectId: debt.originProjectId,
          periodKey: input.periodKey,
          bucket: 'AVAILABLE',
          txType: 'BONUS_DEBT_RECOVERY',
          amountCents: -take,
          sourceRef: debt.debtId,
          rulesVersionId,
          status: 'APPROVED',
          reason,
        },
        {
          id: `TX-DEBT-REC-DEBT-${input.periodKey}-${debt.debtId}`,
          employeeId: input.employeeId,
          projectId: isSettled ? null : debt.originProjectId,
          originProjectId: debt.originProjectId,
          periodKey: input.periodKey,
          bucket: 'DEBT',
          txType: 'BONUS_DEBT_RECOVERY',
          amountCents: take,
          sourceRef: debt.debtId,
          rulesVersionId,
          status: 'APPROVED',
          reason,
        },
      );
    }

    const afterRecovery = debt.remainingCents - take;

    if (isOffboarding && afterRecovery > 0n) {
      const reason = ensureHitlReason(
        `DEBT_WRITE_OFF employee=${input.employeeId} debt=${debt.debtId}`,
      );
      unrecoveredLossCents += afterRecovery;
      writeOffs.push({
        debtId: debt.debtId,
        originProjectId: debt.originProjectId,
        unrecoveredLossCents: afterRecovery,
      });
      ledgerTransactions.push({
        id: `TX-DEBT-WRITEOFF-${input.periodKey}-${debt.debtId}`,
        employeeId: input.employeeId,
        projectId: null,
        originProjectId: debt.originProjectId,
        periodKey: input.periodKey,
        bucket: 'DEBT',
        txType: 'DEBT_WRITE_OFF',
        amountCents: afterRecovery,
        sourceRef: debt.debtId,
        rulesVersionId,
        status: 'APPROVED',
        reason,
      });
      updatedDebts.push({
        ...debt,
        recoveredCents: debt.recoveredCents + take,
        writtenOffCents: debt.writtenOffCents + afterRecovery,
        remainingCents: 0n,
        status: 'WRITTEN_OFF',
      });
    } else {
      remainingOpenDebtAfterCents += afterRecovery;
      updatedDebts.push({
        ...debt,
        recoveredCents: debt.recoveredCents + take,
        remainingCents: afterRecovery,
        status: afterRecovery === 0n ? 'CLEARED' : 'OPEN',
      });
    }
  }

  return {
    availableBonusPoolCents,
    capCents,
    totalOpenDebtBeforeCents,
    debtRecoveryCents: actualDebtRecoveryCents,
    remainingOpenDebtAfterCents,
    unrecoveredLossCents,
    retainedAvailableBonusCents: availableBonusPoolCents - actualDebtRecoveryCents,
    recoveryRoutings,
    writeOffs,
    updatedDebts,
    ledgerTransactions,
  };
}

export interface ReworkCandidateInput {
  readonly candidateEmployeeId: string;
  readonly queue: ReworkQueue;
  readonly hasSameSite: boolean;
  readonly hasGradeFit: boolean;
  readonly hasGradeMismatch?: boolean | undefined;
  readonly hasCriticalPathRisk?: boolean | undefined;
  readonly offSiteTravelKm?: number | undefined;
  readonly hasBusyOtherSite?: boolean | undefined;
  readonly hasZeroDefectActive?: boolean | undefined;
  readonly hasStageAdmission?: boolean | undefined;
  readonly admissionGateMode?: 'HARD_GATE' | 'SOFT_WARNING' | undefined;
  readonly gradeMismatchCostCents?: bigint | undefined;
  readonly estimatedMarginalPayoutCents?: bigint | undefined;
}

export interface ScoreReworkCandidatesInput {
  readonly reworkId: string;
  readonly wReworkMinutesTenths: number;
  readonly cReworkCents: bigint;
  readonly faultMilestoneHeldCents: bigint;
  readonly rules: Pick<RulesParameters, 'zero_defect_bps'>;
  readonly candidates: readonly ReworkCandidateInput[];
}

export interface ReworkCandidateEngineeringRank {
  readonly rank: number;
  readonly reworkId: string;
  readonly candidateEmployeeId: string;
  readonly queue: ReworkQueue;
  readonly score: number;
  readonly wReworkMinutesTenths: number;
  readonly offSiteTravelKm: number;
  readonly flags: readonly ReworkAdvisorFlag[];
  readonly selectable: boolean;
}

export interface ReworkCandidateDirectorScore extends ReworkCandidateEngineeringRank {
  readonly payoutCents: bigint;
  readonly deductCents: bigint;
  readonly netCompanyEffectCents: bigint;
  readonly gradeMismatchCostCents: bigint;
}

/**
 * Deterministic `rework_advisor` candidate ranker (`03 §5.5`):
 * `S_c = 100000*[SELF_REWORK] + 20000*[SAME_SITE] + 5000*[GRADE_FIT] - 8000*[GRADE_MISMATCH]
 *        - 20000*[CRITICAL_PATH_RISK] - 200*min(30, km_c) - 1000*[ZERO_DEFECT_ACTIVE]`.
 * Filters out unadmitted candidates on `HARD_GATE`; marks `BUSY_OTHER_SITE` as `selectable: false`;
 * sorts by descending `score`, tie-breaking by ascending `candidateEmployeeId`.
 */
// @invariant [INV-01], [INV-04], [INV-06]
export function scoreReworkCandidates(
  input: ScoreReworkCandidatesInput,
): ReworkCandidateDirectorScore[] {
  if (!Number.isSafeInteger(input.wReworkMinutesTenths) || input.wReworkMinutesTenths < 0) {
    throw new RangeError('INVALID_W_REWORK_MINUTES_TENTHS');
  }
  if (input.cReworkCents < 0n || input.faultMilestoneHeldCents < 0n) {
    throw new RangeError('NEGATIVE_REWORK_ADVISOR_CENTS');
  }

  const availableDeductCents =
    input.cReworkCents < input.faultMilestoneHeldCents
      ? input.cReworkCents
      : input.faultMilestoneHeldCents;

  interface UnrankedItem {
    readonly candidateEmployeeId: string;
    readonly queue: ReworkQueue;
    readonly score: number;
    readonly offSiteTravelKm: number;
    readonly flags: readonly ReworkAdvisorFlag[];
    readonly selectable: boolean;
    readonly payoutCents: bigint;
    readonly deductCents: bigint;
    readonly netCompanyEffectCents: bigint;
    readonly gradeMismatchCostCents: bigint;
  }

  const evaluated: UnrankedItem[] = [];

  for (const cand of input.candidates) {
    const admitted = cand.hasStageAdmission ?? true;
    const gateMode = cand.admissionGateMode ?? 'HARD_GATE';
    if (!admitted && gateMode === 'HARD_GATE') {
      continue;
    }

    const travelKm = cand.offSiteTravelKm ?? 0;
    if (!Number.isSafeInteger(travelKm) || travelKm < 0) {
      throw new RangeError(`INVALID_TRAVEL_KM:${cand.candidateEmployeeId}`);
    }

    const hasGradeMismatch = cand.hasGradeMismatch === true;
    const hasCriticalPathRisk = cand.hasCriticalPathRisk === true;
    const hasBusyOtherSite = cand.hasBusyOtherSite === true;
    const hasZeroDefectActive = cand.hasZeroDefectActive === true;

    const clampedKm = travelKm > 30 ? 30 : travelKm;
    const score =
      (cand.queue === 'SELF_REWORK' ? 100000 : 0) +
      (cand.hasSameSite ? 20000 : 0) +
      (cand.hasGradeFit ? 5000 : 0) -
      (hasGradeMismatch ? 8000 : 0) -
      (hasCriticalPathRisk ? 20000 : 0) -
      200 * clampedKm -
      (hasZeroDefectActive ? 1000 : 0);

    const flags: ReworkAdvisorFlag[] = [];
    if (cand.hasSameSite) flags.push('SAME_SITE');
    if (cand.hasGradeFit) flags.push('GRADE_FIT');
    if (hasGradeMismatch) flags.push('GRADE_MISMATCH');
    if (hasCriticalPathRisk) flags.push('CRITICAL_PATH_RISK');
    if (travelKm > 0) flags.push('OFF_SITE_TRAVEL');
    if (hasBusyOtherSite) flags.push('BUSY_OTHER_SITE');
    if (hasZeroDefectActive) flags.push('ZERO_DEFECT_ACTIVE');
    if (!admitted && gateMode === 'SOFT_WARNING') {
      flags.push('ADMISSION_SOFT_WARNING');
    }

    const gradeMismatchCostCents = cand.gradeMismatchCostCents ?? 0n;
    if (gradeMismatchCostCents < 0n) {
      throw new RangeError('NEGATIVE_GRADE_MISMATCH_COST');
    }

    let payoutCents = 0n;
    let deductCents = 0n;

    if (cand.queue === 'REWORK_ASSIGNEE') {
      const zdbSurchargeCents = hasZeroDefectActive
        ? floorBps(input.cReworkCents, input.rules.zero_defect_bps)
        : 0n;
      payoutCents =
        cand.estimatedMarginalPayoutCents ??
        input.cReworkCents + zdbSurchargeCents + gradeMismatchCostCents;
      deductCents = availableDeductCents;
    }

    const netCompanyEffectCents = deductCents - payoutCents;

    evaluated.push({
      candidateEmployeeId: cand.candidateEmployeeId,
      queue: cand.queue,
      score,
      offSiteTravelKm: travelKm,
      flags,
      selectable: !hasBusyOtherSite,
      payoutCents,
      deductCents,
      netCompanyEffectCents,
      gradeMismatchCostCents,
    });
  }

  evaluated.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.candidateEmployeeId < b.candidateEmployeeId
      ? -1
      : a.candidateEmployeeId > b.candidateEmployeeId
        ? 1
        : 0;
  });

  return evaluated.map((item, idx) => ({
    rank: idx + 1,
    reworkId: input.reworkId,
    candidateEmployeeId: item.candidateEmployeeId,
    queue: item.queue,
    score: item.score,
    wReworkMinutesTenths: input.wReworkMinutesTenths,
    offSiteTravelKm: item.offSiteTravelKm,
    flags: item.flags,
    selectable: item.selectable,
    payoutCents: item.payoutCents,
    deductCents: item.deductCents,
    netCompanyEffectCents: item.netCompanyEffectCents,
    gradeMismatchCostCents: item.gradeMismatchCostCents,
  }));
}

/**
 * Projects `DIRECTOR_VIEW` rework advisor scores down to `ENGINEERING_VIEW` (`rework_advisor_ranks`),
 * stripping every `*_cents` / `*Cents` field (`[INV-04]`).
 */
// @invariant [INV-04]
export function stripReworkEconomicsForEngineering(
  scores: readonly ReworkCandidateDirectorScore[],
): ReworkCandidateEngineeringRank[] {
  return scores.map((s) => ({
    rank: s.rank,
    reworkId: s.reworkId,
    candidateEmployeeId: s.candidateEmployeeId,
    queue: s.queue,
    score: s.score,
    wReworkMinutesTenths: s.wReworkMinutesTenths,
    offSiteTravelKm: s.offSiteTravelKm,
    flags: [...s.flags],
    selectable: s.selectable,
  }));
}
