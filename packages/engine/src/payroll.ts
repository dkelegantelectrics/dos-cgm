// @invariant [INV-01], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08], [INV-09]
// @contract [CTR-02], [CTR-04], [CTR-06], [CTR-07], [CTR-08]
import {
  PayrollJournalItemSchema,
  type ApprovalStatus,
  type EmployeeRole,
  type EmployeeTrustLevel,
  type InstallationStage,
  type NormMaturityStatus,
  type RulesParameters,
  type SignalSeverity,
  type TaskOriginKind,
} from '@dos-cgm/snapshots';
import type { LedgerTransactionInput } from './ledger.js';
import {
  allocateLargestRemainder,
  floorBps,
  roundHalfUpPos,
  type WeightedItem,
} from './math.js';
import {
  sumPocketVector,
  type EngineSignal,
  type PocketVector,
} from './pockets.js';
import {
  recoverBonusDebt,
  type BonusDebtRecord,
  type EopSettlementStatus,
  type RecoverBonusDebtResult,
} from './rework.js';
import { resolveEscrowHoldBps } from './rules.js';

export const PAYROLL_MODES = ['SHADOW', 'LIVE'] as const;
export type PayrollMode = (typeof PAYROLL_MODES)[number];

export const PAYROLL_RUN_STATUSES = [
  'OPEN',
  'CALCULATED',
  'APPROVED',
  'LOCKED',
  'PAID',
] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

export const FIELD_SESSION_MODES = [
  'BYOD_PERSONAL_PWA',
  'BENCH_DRAWING_VIEWER',
  'BORROWED_DEVICE_SESSION',
] as const;
export type FieldSessionMode = (typeof FIELD_SESSION_MODES)[number];

export const ITR_ROLES = ['ESTIMATOR', 'SUPERVISOR', 'EE'] as const;
export type ItrRole = (typeof ITR_ROLES)[number];

export const ITR_COST_TARGETS = [
  'P5_ENG_SUPERVISION',
  'P6_PRESALES_OVERHEAD',
  'P6_INTERNAL',
] as const;
export type ItrCostTarget = (typeof ITR_COST_TARGETS)[number];

export const ESCALATION_BANDS = ['GREEN', 'AMBER', 'RED'] as const;
export type EscalationBand = (typeof ESCALATION_BANDS)[number];

// ---------------------------------------------------------------------------
// 1. SHADOW_RUN Admission Gate (03 §3.2, 05 §4, TV-07a)
// ---------------------------------------------------------------------------

export interface ShadowRunAdmissionResult {
  readonly allowed: boolean;
  readonly signal: EngineSignal | null;
}

/**
 * Enforces `HIGH_TRUST_BENCHMARK` gate on `SHADOW_RUN` tasks/shifts (`03 §3.2`, `TV-07a`).
 */
// @invariant [INV-05], [INV-06]
export function assertShadowRunAdmission(
  normMaturityStatus: NormMaturityStatus,
  employeeTrustLevel: EmployeeTrustLevel,
): ShadowRunAdmissionResult {
  if (
    normMaturityStatus === 'SHADOW_RUN' &&
    employeeTrustLevel !== 'HIGH_TRUST_BENCHMARK'
  ) {
    return {
      allowed: false,
      signal: {
        code: 'SHADOW_RUN_TRUST_REQUIRED',
        severity: 'HARD_BLOCK',
        detail: `SHADOW_RUN requires trust_level=HIGH_TRUST_BENCHMARK (received ${employeeTrustLevel})`,
      },
    };
  }
  return {
    allowed: true,
    signal: null,
  };
}

// ---------------------------------------------------------------------------
// 2. Field Employee Monthly Payroll (35(I)/2007, PIECEWORK_WITH_BASE_FLOOR)
// ---------------------------------------------------------------------------

export interface WorkedShiftInput {
  readonly date?: string | undefined;
  readonly projectId: string;
  readonly normMaturityStatus: NormMaturityStatus;
  readonly taskOriginKind?: TaskOriginKind | undefined;
  readonly workedMinutes: number;
}

export interface FieldPayrollTaskInput {
  readonly taskId: string;
  readonly projectId: string;
  readonly originProjectId?: string | null | undefined;
  readonly stage: InstallationStage;
  readonly taskOriginKind: TaskOriginKind;
  readonly normMaturityStatus: NormMaturityStatus;
  readonly qaVerdict?: 'APPROVED' | 'NEED_INSPECTION' | 'REJECTED' | undefined;
  readonly acceptedNormMinutesTenths: number;
  readonly crewSplitBps?: number | undefined;
  readonly conditionsBps?: number | undefined;
  readonly milestonePassedInPeriod?: boolean | undefined;
  readonly inPeriodReworkDeductCents?: bigint | undefined;
  readonly streakBeforeSubmission?: number | undefined;
  readonly completesNodeFirstPass?: boolean | undefined;
  readonly catalogSkuOrAssembly?: string | undefined;
  readonly seededNormMinutesTenths?: number | undefined;
  readonly observedWorkedMinutesTenths?: number | undefined;
}

export interface ApprovedDeferredTaskInput {
  readonly taskId: string;
  readonly projectId: string;
  readonly deferredFromPeriodKey: string;
  readonly stage: InstallationStage;
  readonly taskOriginKind: TaskOriginKind;
  readonly acceptedNormMinutesTenths: number;
  readonly crewSplitBps?: number | undefined;
  readonly conditionsBps?: number | undefined;
  readonly priorBaseTopupOffsetCents: bigint;
  readonly milestonePassedInPeriod?: boolean | undefined;
}

export interface PriorEscrowReleaseInput {
  readonly projectId: string;
  readonly accrualPeriodKey: string;
  readonly amountCents: bigint;
  readonly sourceRef?: string | undefined;
}

export interface ProjectBonusShareInput {
  readonly projectId: string;
  readonly amountCents: bigint;
}

export interface OvertimeApprovalInput {
  readonly amountCents: bigint;
  readonly approvalStatus: ApprovalStatus;
  readonly approvedByRole: EmployeeRole;
  readonly reason: string;
}

export interface EmployerBurdenComponentInput {
  readonly code: string;
  readonly rateBps: number;
  readonly monthlyCeilingCents?: bigint | null | undefined;
}

export interface ShadowRunObservation {
  readonly projectId: string;
  readonly employeeId: string;
  readonly periodKey: string;
  readonly taskId: string;
  readonly catalogSkuOrAssembly: string;
  readonly stage: InstallationStage;
  readonly seededNormMinutesTenths: number;
  readonly observedWorkedMinutesTenths: number;
  readonly baseShadowPaidCents: bigint;
}

export interface EvaluatedLiveTaskBreakdown {
  readonly taskId: string;
  readonly projectId: string;
  readonly stage: InstallationStage;
  readonly taskOriginKind: TaskOriginKind;
  readonly acceptedNormMinutesTenths: number;
  readonly crewSplitBps: number;
  readonly conditionsBps: number;
  readonly pieceCents: bigint;
  readonly excessShareCents: bigint;
  readonly nominalEscrowHoldBps: number;
  readonly initialHeldCents: bigint;
  readonly initialAvailCents: bigint;
  readonly inPeriodReworkDeductCents: bigint;
  readonly inPeriodHoldReleaseCents: bigint;
  readonly heldCents: bigint;
  readonly availCents: bigint;
  readonly zeroDefectAvailCents: bigint;
  readonly zeroDefectHeldCents: bigint;
}

export interface DeferredTaskCarryover {
  readonly taskId: string;
  readonly projectId: string;
  readonly deferredFromPeriodKey: string;
  readonly stage: InstallationStage;
  readonly taskOriginKind: TaskOriginKind;
  readonly deferredPieceCents: bigint;
  readonly priorBaseTopupOffsetCents: bigint;
}

export interface PayrollSignal extends EngineSignal {
  readonly projectId?: string | undefined;
  readonly topupCents?: bigint | undefined;
  readonly baseFloorSubsidyCents?: bigint | undefined;
}

export interface ProjectSlipAllocation {
  readonly projectId: string;
  readonly baseShadowCents: bigint;
  readonly baseLiveCents: bigint;
  readonly baseWorkedCents: bigint;
  readonly pieceLiveCents: bigint;
  readonly motivationAccruedCents: bigint;
  readonly motivationPaidNowCents: bigint;
  readonly employerBurdenCents: bigint;
}

export interface ComputeFieldEmployeeMonthlyPayrollInput {
  readonly employeeId: string;
  readonly periodKey: string;
  readonly mode?: PayrollMode | undefined;
  readonly employeeTrustLevel: EmployeeTrustLevel;
  readonly baseDailyRateCents: bigint;
  readonly rules: RulesParameters;
  readonly rulesVersionId?: string | undefined;
  readonly shifts: readonly WorkedShiftInput[];
  readonly tasks: readonly FieldPayrollTaskInput[];
  readonly approvedDeferredTasks?: readonly ApprovedDeferredTaskInput[] | undefined;
  readonly priorEscrowReleases?: readonly PriorEscrowReleaseInput[] | undefined;
  readonly escrowReleaseCents?: bigint | undefined;
  readonly escrowReleaseProjectId?: string | undefined;
  readonly projectEopBonuses?: readonly ProjectBonusShareInput[] | undefined;
  readonly eopBonusCents?: bigint | undefined;
  readonly eopBonusProjectId?: string | undefined;
  readonly overtime?: OvertimeApprovalInput | undefined;
  readonly initialZeroDefectStreak?: number | undefined;
  readonly selfDefectOccurredInPeriod?: boolean | undefined;
  readonly openDebts?: readonly BonusDebtRecord[] | undefined;
  readonly originProjectStatuses?:
    | ReadonlyMap<string, EopSettlementStatus>
    | Readonly<Record<string, EopSettlementStatus>>
    | undefined;
  readonly isOffboarding?: boolean | undefined;
  readonly employerBurdenComponents?: readonly EmployerBurdenComponentInput[] | undefined;
}

export interface FieldEmployeeMonthlyPayrollResult {
  readonly kind: 'FIELD_EMPLOYEE';
  readonly employeeId: string;
  readonly periodKey: string;
  readonly mode: PayrollMode;
  readonly workedMinutes: number;
  readonly workedMinutesShadow: number;
  readonly workedMinutesLive: number;
  readonly baseShadowCents: bigint;
  readonly baseLiveCents: bigint;
  readonly baseWorkedCents: bigint;
  readonly pieceCents: bigint;
  readonly excessCents: bigint;
  readonly baseTopupCents: bigint;
  readonly heldExcessCents: bigint;
  readonly availExcessCents: bigint;
  readonly inPeriodHoldReleaseCents: bigint;
  readonly reworkDeductCents: bigint;
  readonly zeroDefectAvailCents: bigint;
  readonly zeroDefectHeldCents: bigint;
  readonly mentorshipBonusCents: 0n;
  readonly escrowReleaseCents: bigint;
  readonly eopBonusCents: bigint;
  readonly netDeferredCreditAvailCents: bigint;
  readonly netDeferredCreditHeldCents: bigint;
  readonly priorBaseTopupOffsetCents: bigint;
  readonly overtimeApprovedCents: bigint;
  readonly availableBonusPoolCents: bigint;
  readonly totalEarnedGrossCents: bigint;
  readonly grossBeforeDebtCents: bigint;
  readonly debtRecoveryCents: bigint;
  readonly unrecoveredLossCents: bigint;
  readonly remainingOpenDebtCents: bigint;
  readonly payableCents: bigint;
  readonly employerBurdenCents: bigint;
  readonly monthlyPieceToBaseBps: number | null;
  readonly endingZeroDefectStreak: number;
  readonly debtRecovery: RecoverBonusDebtResult;
  readonly taskBreakdowns: readonly EvaluatedLiveTaskBreakdown[];
  readonly deferredCarryovers: readonly DeferredTaskCarryover[];
  readonly shadowRunObservations: readonly ShadowRunObservation[];
  readonly projectAllocations: readonly ProjectSlipAllocation[];
  readonly ledgerTransactions: readonly LedgerTransactionInput[];
  readonly signals: readonly PayrollSignal[];
}

/**
 * Computes piecework value `rnd(M_i * split_bps * R * cond_bps, 600 * 10000 * 10000)` (`03 §3.2`).
 */
// @invariant [INV-01]
export function computeTaskPieceCents(
  acceptedNormMinutesTenths: number,
  crewSplitBps: number,
  standardHourRateCents: bigint,
  conditionsBps = 10000,
): bigint {
  if (
    !Number.isSafeInteger(acceptedNormMinutesTenths) ||
    acceptedNormMinutesTenths < 0
  ) {
    throw new RangeError('INVALID_ACCEPTED_NORM_MINUTES_TENTHS');
  }
  if (!Number.isSafeInteger(crewSplitBps) || crewSplitBps <= 0 || crewSplitBps > 10000) {
    throw new RangeError(`INVALID_CREW_SPLIT_BPS:${String(crewSplitBps)}`);
  }
  if (standardHourRateCents <= 0n) {
    throw new RangeError('STANDARD_HOUR_RATE_MUST_BE_POSITIVE');
  }
  if (!Number.isSafeInteger(conditionsBps) || conditionsBps <= 0) {
    throw new RangeError(`INVALID_CONDITIONS_BPS:${String(conditionsBps)}`);
  }

  return roundHalfUpPos(
    BigInt(acceptedNormMinutesTenths) *
      BigInt(crewSplitBps) *
      standardHourRateCents *
      BigInt(conditionsBps),
    600n * 10000n * 10000n,
  );
}

/**
 * Computes `Slip-First` employer statutory contributions on the employee's monthly slip (`03 §3.6`),
 * optionally evaluating component-level monthly ceilings when `employerBurdenComponents` are supplied.
 */
// @invariant [INV-01]
export function computeSlipEmployerBurdenCents(
  payableCents: bigint,
  rules: Pick<RulesParameters, 'employer_burden_bps'>,
  components?: readonly EmployerBurdenComponentInput[],
): bigint {
  if (payableCents < 0n) {
    throw new RangeError('NEGATIVE_PAYABLE_CENTS');
  }
  if (components === undefined || components.length === 0) {
    return floorBps(payableCents, rules.employer_burden_bps);
  }

  let rateSum = 0;
  let totalBurden = 0n;
  for (const comp of components) {
    if (!Number.isSafeInteger(comp.rateBps) || comp.rateBps < 0) {
      throw new RangeError(`INVALID_BURDEN_COMPONENT_BPS:${comp.code}`);
    }
    rateSum += comp.rateBps;
    const taxableBase =
      comp.monthlyCeilingCents !== undefined &&
      comp.monthlyCeilingCents !== null &&
      comp.monthlyCeilingCents < payableCents
        ? comp.monthlyCeilingCents
        : payableCents;
    if (taxableBase < 0n) {
      throw new RangeError(`INVALID_BURDEN_CEILING:${comp.code}`);
    }
    totalBurden += floorBps(taxableBase, comp.rateBps);
  }

  if (rateSum !== rules.employer_burden_bps) {
    throw new Error(
      `EMPLOYER_BURDEN_COMPONENTS_SUM_MISMATCH: sum=${String(rateSum)} !== employer_burden_bps=${String(rules.employer_burden_bps)}`,
    );
  }

  return totalBurden;
}

function addMapBigInt(map: Map<string, bigint>, key: string, delta: bigint): void {
  map.set(key, (map.get(key) ?? 0n) + delta);
}

/**
 * Full Cyprus monthly payroll calculation for a field employee under Protection of Wages Law `35(I)/2007`
 * (`PIECEWORK_WITH_BASE_FLOOR`, `03 §3–§5`, `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-06]`).
 */
// @contract [CTR-04], [CTR-06], [CTR-07], [CTR-08]
// @invariant [INV-01], [INV-03], [INV-05], [INV-06]
export function computeFieldEmployeeMonthlyPayroll(
  input: ComputeFieldEmployeeMonthlyPayrollInput,
): FieldEmployeeMonthlyPayrollResult {
  if (input.employeeId.trim().length === 0) {
    throw new Error('EMPLOYEE_ID_REQUIRED');
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.periodKey)) {
    throw new Error(`INVALID_PERIOD_KEY:${input.periodKey}`);
  }
  if (input.baseDailyRateCents < 0n) {
    throw new RangeError('NEGATIVE_BASE_DAILY_RATE');
  }

  const mode: PayrollMode = input.mode ?? 'LIVE';
  const rulesVersionId = input.rulesVersionId ?? 'RV_ACTIVE';
  const { rules } = input;

  // 1. Admission check for SHADOW_RUN shifts and tasks (TV-07a)
  const hasShadowShift = input.shifts.some((s) => s.normMaturityStatus === 'SHADOW_RUN');
  const hasShadowTask = input.tasks.some((t) => t.normMaturityStatus === 'SHADOW_RUN');
  if (hasShadowShift || hasShadowTask) {
    const admission = assertShadowRunAdmission('SHADOW_RUN', input.employeeTrustLevel);
    if (!admission.allowed) {
      throw new Error('SHADOW_RUN_TRUST_REQUIRED');
    }
  }

  // 2. Worked minutes & daily shift base accrual (03 §3.2)
  const allProjects = new Set<string>();
  const projectBaseShadow = new Map<string, bigint>();
  const projectBaseLive = new Map<string, bigint>();
  const projectShadowMinutesTenths = new Map<string, number>();

  let workedMinutesShadow = 0;
  let workedMinutesLive = 0;
  let baseShadowCents = 0n;
  let baseLiveCents = 0n;

  for (const shift of input.shifts) {
    if (shift.projectId.trim().length === 0) {
      throw new Error('SHIFT_PROJECT_ID_REQUIRED');
    }
    if (!Number.isSafeInteger(shift.workedMinutes) || shift.workedMinutes < 0) {
      throw new RangeError('INVALID_WORKED_MINUTES');
    }
    allProjects.add(shift.projectId);
    const shiftBase = roundHalfUpPos(
      input.baseDailyRateCents * BigInt(shift.workedMinutes),
      480n,
    );

    if (shift.normMaturityStatus === 'SHADOW_RUN') {
      workedMinutesShadow += shift.workedMinutes;
      baseShadowCents += shiftBase;
      addMapBigInt(projectBaseShadow, shift.projectId, shiftBase);
      projectShadowMinutesTenths.set(
        shift.projectId,
        (projectShadowMinutesTenths.get(shift.projectId) ?? 0) + shift.workedMinutes * 10,
      );
    } else {
      workedMinutesLive += shift.workedMinutes;
      baseLiveCents += shiftBase;
      addMapBigInt(projectBaseLive, shift.projectId, shiftBase);
    }
  }

  const workedMinutes = workedMinutesShadow + workedMinutesLive;
  const baseWorkedCents = baseShadowCents + baseLiveCents;

  // 3. Separate SHADOW_RUN tasks, accepted LIVE_VALIDATED tasks, and NEED_INSPECTION deferred tasks
  interface RawLiveTask {
    readonly input: FieldPayrollTaskInput;
    readonly crewSplitBps: number;
    readonly conditionsBps: number;
    readonly pieceCents: bigint;
  }

  const shadowTasksByProject = new Map<string, FieldPayrollTaskInput[]>();
  const acceptedLiveTasks: RawLiveTask[] = [];
  const deferredLiveTasks: RawLiveTask[] = [];
  const projectPieceLive = new Map<string, bigint>();
  let pieceCents = 0n;

  for (const task of input.tasks) {
    if (task.taskId.trim().length === 0 || task.projectId.trim().length === 0) {
      throw new Error('TASK_AND_PROJECT_ID_REQUIRED');
    }
    allProjects.add(task.projectId);
    const verdict = task.qaVerdict ?? 'APPROVED';
    if (verdict === 'REJECTED') {
      continue;
    }

    if (task.normMaturityStatus === 'SHADOW_RUN') {
      const list = shadowTasksByProject.get(task.projectId) ?? [];
      list.push(task);
      shadowTasksByProject.set(task.projectId, list);
      continue;
    }

    const crewSplitBps = task.crewSplitBps ?? 10000;
    const conditionsBps = task.conditionsBps ?? 10000;
    const taskPiece = computeTaskPieceCents(
      task.acceptedNormMinutesTenths,
      crewSplitBps,
      rules.standard_hour_rate_cents,
      conditionsBps,
    );

    if (verdict === 'NEED_INSPECTION') {
      deferredLiveTasks.push({
        input: task,
        crewSplitBps,
        conditionsBps,
        pieceCents: taskPiece,
      });
    } else {
      acceptedLiveTasks.push({
        input: task,
        crewSplitBps,
        conditionsBps,
        pieceCents: taskPiece,
      });
      pieceCents += taskPiece;
      addMapBigInt(projectPieceLive, task.projectId, taskPiece);
    }
  }

  // Build SHADOW_RUN observations (03 §3.2, §11.4, TV-07b)
  const shadowRunObservations: ShadowRunObservation[] = [];
  const sortedShadowProjectIds = [...shadowTasksByProject.keys()].sort();
  for (const projId of sortedShadowProjectIds) {
    const pTasks = shadowTasksByProject.get(projId) ?? [];
    const projTotalTenths = projectShadowMinutesTenths.get(projId) ?? 0;

    const obsTenthsByTask = pTasks.map((t) => {
      const obs =
        t.observedWorkedMinutesTenths ??
        (pTasks.length === 1 && projTotalTenths > 0 ? projTotalTenths : 0);
      if (!Number.isSafeInteger(obs) || obs <= 0) {
        throw new Error(`SHADOW_RUN_OBSERVED_MINUTES_REQUIRED:${t.taskId}`);
      }
      return { task: t, obsTenths: obs };
    });

    const pBaseShadow = projectBaseShadow.get(projId);
    const allocatedShadowPay =
      pBaseShadow !== undefined
        ? allocateLargestRemainder(
            pBaseShadow,
            obsTenthsByTask.map((x) => ({
              id: x.task.taskId,
              weight: BigInt(x.obsTenths),
            })),
          )
        : null;

    for (const { task, obsTenths } of obsTenthsByTask) {
      const paidCents =
        allocatedShadowPay !== null
          ? (allocatedShadowPay.get(task.taskId) ?? 0n)
          : roundHalfUpPos(input.baseDailyRateCents * BigInt(obsTenths), 4800n);

      shadowRunObservations.push({
        projectId: projId,
        employeeId: input.employeeId,
        periodKey: input.periodKey,
        taskId: task.taskId,
        catalogSkuOrAssembly: task.catalogSkuOrAssembly ?? task.taskId,
        stage: task.stage,
        seededNormMinutesTenths:
          task.seededNormMinutesTenths ?? task.acceptedNormMinutesTenths,
        observedWorkedMinutesTenths: obsTenths,
        baseShadowPaidCents: paidCents,
      });
    }
  }

  // 4. Live excess vs base top-up & Rule F verification_cutoff_at offset (03 §3.2, §3.5)
  const excessCents = pieceCents > baseLiveCents ? pieceCents - baseLiveCents : 0n;
  const baseTopupCents = baseLiveCents > pieceCents ? baseLiveCents - pieceCents : 0n;

  let totalDeferredPieceCents = 0n;
  for (const dt of deferredLiveTasks) {
    totalDeferredPieceCents += dt.pieceCents;
  }
  const priorBaseTopupOffsetCents =
    baseTopupCents < totalDeferredPieceCents ? baseTopupCents : totalDeferredPieceCents;

  const deferredOffsetsMap =
    deferredLiveTasks.length > 0 && priorBaseTopupOffsetCents > 0n
      ? allocateLargestRemainder(
          priorBaseTopupOffsetCents,
          deferredLiveTasks.map((dt) => ({
            id: dt.input.taskId,
            weight: dt.pieceCents,
          })),
        )
      : new Map<string, bigint>();

  const deferredCarryovers: DeferredTaskCarryover[] = deferredLiveTasks.map((dt) => ({
    taskId: dt.input.taskId,
    projectId: dt.input.projectId,
    deferredFromPeriodKey: input.periodKey,
    stage: dt.input.stage,
    taskOriginKind: dt.input.taskOriginKind,
    deferredPieceCents: dt.pieceCents,
    priorBaseTopupOffsetCents: deferredOffsetsMap.get(dt.input.taskId) ?? 0n,
  }));

  // 5. Decompose excessCents across accepted live tasks via Largest Remainder (03 §3.3)
  const excessShares =
    acceptedLiveTasks.length > 0
      ? allocateLargestRemainder(
          excessCents,
          acceptedLiveTasks.map((t) => ({
            id: t.input.taskId,
            weight: t.pieceCents,
          })),
        )
      : new Map<string, bigint>();

  const taskBreakdowns: EvaluatedLiveTaskBreakdown[] = [];
  const ledgerTransactions: LedgerTransactionInput[] = [];

  if (baseWorkedCents > 0n) {
    ledgerTransactions.push({
      id: `TX-BASE-${input.periodKey}-${input.employeeId}`,
      employeeId: input.employeeId,
      projectId: null,
      periodKey: input.periodKey,
      bucket: 'AVAILABLE',
      txType: 'BASE_ACCRUAL',
      amountCents: baseWorkedCents,
      sourceRef: `PAYROLL:${input.periodKey}`,
      rulesVersionId,
    });
  }

  const projectMotivationAccrued = new Map<string, bigint>();
  const projectMotivationPaidNow = new Map<string, bigint>();

  let heldExcessCents = 0n;
  let availExcessCents = 0n;
  let inPeriodHoldReleaseCents = 0n;
  let reworkDeductCents = 0n;
  let zeroDefectAvailCents = 0n;
  let zeroDefectHeldCents = 0n;
  let runningStreak = input.initialZeroDefectStreak ?? 0;

  for (const item of acceptedLiveTasks) {
    const t = item.input;
    const taskExcess = excessShares.get(t.taskId) ?? 0n;
    const nominalHoldBps = resolveEscrowHoldBps(rules, t.stage, t.taskOriginKind);
    const initialHeld = floorBps(taskExcess, nominalHoldBps);
    const initialAvail = taskExcess - initialHeld;

    const reworkDeduct = t.inPeriodReworkDeductCents ?? 0n;
    if (reworkDeduct < 0n || reworkDeduct > initialHeld) {
      throw new Error(
        `INVALID_IN_PERIOD_REWORK_DEDUCT: task=${t.taskId} deduct=${reworkDeduct.toString()} initialHeld=${initialHeld.toString()}`,
      );
    }

    const heldAfterRework = initialHeld - reworkDeduct;
    const milestoneClosed = t.milestonePassedInPeriod === true || nominalHoldBps === 0;
    const holdRelease = t.milestonePassedInPeriod === true ? heldAfterRework : 0n;
    const finalHeld = milestoneClosed ? 0n : heldAfterRework;
    const finalAvail = initialAvail + holdRelease;

    const streakAtSubmission = t.streakBeforeSubmission ?? runningStreak;
    const zdbCents =
      streakAtSubmission >= rules.zero_defect_nodes
        ? floorBps(item.pieceCents, rules.zero_defect_bps)
        : 0n;
    const zdbAvail = milestoneClosed ? zdbCents : 0n;
    const zdbHeld = milestoneClosed ? 0n : zdbCents;

    if (reworkDeduct > 0n) {
      runningStreak = 0;
    } else if (t.completesNodeFirstPass === true) {
      runningStreak = streakAtSubmission + 1;
    }

    heldExcessCents += finalHeld;
    availExcessCents += finalAvail;
    inPeriodHoldReleaseCents += holdRelease;
    reworkDeductCents += reworkDeduct;
    zeroDefectAvailCents += zdbAvail;
    zeroDefectHeldCents += zdbHeld;

    // Project motivation tracking: net of fault rework deduction on this milestone
    addMapBigInt(
      projectMotivationAccrued,
      t.projectId,
      finalAvail + finalHeld + zdbAvail + zdbHeld,
    );
    addMapBigInt(projectMotivationPaidNow, t.projectId, finalAvail + zdbAvail);

    if (initialAvail > 0n) {
      ledgerTransactions.push({
        id: `TX-EX-AVAIL-${input.periodKey}-${input.employeeId}-${t.taskId}`,
        employeeId: input.employeeId,
        projectId: t.projectId,
        periodKey: input.periodKey,
        bucket: 'AVAILABLE',
        txType: 'PIECE_EXCESS_AVAILABLE',
        amountCents: initialAvail,
        sourceRef: t.taskId,
        rulesVersionId,
      });
    }
    if (initialHeld > 0n) {
      ledgerTransactions.push({
        id: `TX-EX-HELD-${input.periodKey}-${input.employeeId}-${t.taskId}`,
        employeeId: input.employeeId,
        projectId: t.projectId,
        periodKey: input.periodKey,
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: initialHeld,
        sourceRef: t.taskId,
        rulesVersionId,
      });
    }
    if (reworkDeduct > 0n) {
      ledgerTransactions.push({
        id: `TX-RWK-DEDUCT-${input.periodKey}-${input.employeeId}-${t.taskId}`,
        employeeId: input.employeeId,
        projectId: t.projectId,
        periodKey: input.periodKey,
        bucket: 'HELD',
        txType: 'REWORK_DEDUCT',
        amountCents: -reworkDeduct,
        sourceRef: t.taskId,
        rulesVersionId,
      });
    }
    if (holdRelease > 0n) {
      ledgerTransactions.push(
        {
          id: `TX-HOLD-REL-H-${input.periodKey}-${input.employeeId}-${t.taskId}`,
          employeeId: input.employeeId,
          projectId: t.projectId,
          periodKey: input.periodKey,
          bucket: 'HELD',
          txType: 'HOLD_RELEASE',
          amountCents: -holdRelease,
          sourceRef: t.taskId,
          rulesVersionId,
        },
        {
          id: `TX-HOLD-REL-A-${input.periodKey}-${input.employeeId}-${t.taskId}`,
          employeeId: input.employeeId,
          projectId: t.projectId,
          periodKey: input.periodKey,
          bucket: 'AVAILABLE',
          txType: 'HOLD_RELEASE',
          amountCents: holdRelease,
          sourceRef: t.taskId,
          rulesVersionId,
        },
      );
    }
    if (zdbCents > 0n) {
      if (milestoneClosed) {
        ledgerTransactions.push({
          id: `TX-ZDB-${input.periodKey}-${input.employeeId}-${t.taskId}`,
          employeeId: input.employeeId,
          projectId: t.projectId,
          periodKey: input.periodKey,
          bucket: 'AVAILABLE',
          txType: 'ZERO_DEFECT_BONUS',
          amountCents: zdbAvail,
          sourceRef: t.taskId,
          rulesVersionId,
        });
      } else {
        ledgerTransactions.push({
          id: `TX-ZDB-HELD-${input.periodKey}-${input.employeeId}-${t.taskId}`,
          employeeId: input.employeeId,
          projectId: t.projectId,
          periodKey: input.periodKey,
          bucket: 'HELD',
          txType: 'ZERO_DEFECT_BONUS',
          amountCents: zdbHeld,
          sourceRef: t.taskId,
          rulesVersionId,
        });
      }
    }

    taskBreakdowns.push({
      taskId: t.taskId,
      projectId: t.projectId,
      stage: t.stage,
      taskOriginKind: t.taskOriginKind,
      acceptedNormMinutesTenths: t.acceptedNormMinutesTenths,
      crewSplitBps: item.crewSplitBps,
      conditionsBps: item.conditionsBps,
      pieceCents: item.pieceCents,
      excessShareCents: taskExcess,
      nominalEscrowHoldBps: nominalHoldBps,
      initialHeldCents: initialHeld,
      initialAvailCents: initialAvail,
      inPeriodReworkDeductCents: reworkDeduct,
      inPeriodHoldReleaseCents: holdRelease,
      heldCents: finalHeld,
      availCents: finalAvail,
      zeroDefectAvailCents: zdbAvail,
      zeroDefectHeldCents: zdbHeld,
    });
  }

  const endingZeroDefectStreak =
    input.selfDefectOccurredInPeriod === true || reworkDeductCents > 0n
      ? 0
      : runningStreak;

  // 6. Approved deferred tasks from prior period (Rule F Month 2, TV-04b)
  let netDeferredCreditAvailCents = 0n;
  let netDeferredCreditHeldCents = 0n;

  for (const def of input.approvedDeferredTasks ?? []) {
    if (def.deferredFromPeriodKey >= input.periodKey) {
      throw new Error(
        `DEFERRED_TASK_MUST_COME_FROM_PRIOR_PERIOD:${def.deferredFromPeriodKey}`,
      );
    }
    if (def.priorBaseTopupOffsetCents < 0n) {
      throw new RangeError('NEGATIVE_PRIOR_BASE_TOPUP_OFFSET');
    }
    allProjects.add(def.projectId);

    const defPiece = computeTaskPieceCents(
      def.acceptedNormMinutesTenths,
      def.crewSplitBps ?? 10000,
      rules.standard_hour_rate_cents,
      def.conditionsBps ?? 10000,
    );
    const netCredit =
      defPiece > def.priorBaseTopupOffsetCents
        ? defPiece - def.priorBaseTopupOffsetCents
        : 0n;
    const holdBps = resolveEscrowHoldBps(rules, def.stage, def.taskOriginKind);
    const closed = def.milestonePassedInPeriod === true || holdBps === 0;
    const defHeld = closed ? 0n : floorBps(netCredit, holdBps);
    const defAvail = netCredit - defHeld;

    netDeferredCreditAvailCents += defAvail;
    netDeferredCreditHeldCents += defHeld;
    addMapBigInt(projectMotivationAccrued, def.projectId, netCredit);
    addMapBigInt(projectMotivationPaidNow, def.projectId, defAvail);

    if (defAvail > 0n) {
      ledgerTransactions.push({
        id: `TX-DEF-AVAIL-${input.periodKey}-${input.employeeId}-${def.taskId}`,
        employeeId: input.employeeId,
        projectId: def.projectId,
        periodKey: input.periodKey,
        bucket: 'AVAILABLE',
        txType: 'PIECE_EXCESS_AVAILABLE',
        amountCents: defAvail,
        sourceRef: def.taskId,
        rulesVersionId,
      });
    }
    if (defHeld > 0n) {
      ledgerTransactions.push({
        id: `TX-DEF-HELD-${input.periodKey}-${input.employeeId}-${def.taskId}`,
        employeeId: input.employeeId,
        projectId: def.projectId,
        periodKey: input.periodKey,
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: defHeld,
        sourceRef: def.taskId,
        rulesVersionId,
      });
    }
  }

  // 7. Prior-period ESCROW_RELEASE (Rule A), EOP_BONUS, and OVERTIME_APPROVED
  let escrowReleaseCents = input.escrowReleaseCents ?? 0n;
  if (escrowReleaseCents < 0n) {
    throw new RangeError('NEGATIVE_ESCROW_RELEASE');
  }
  if (escrowReleaseCents > 0n && input.escrowReleaseProjectId !== undefined) {
    allProjects.add(input.escrowReleaseProjectId);
    addMapBigInt(
      projectMotivationPaidNow,
      input.escrowReleaseProjectId,
      escrowReleaseCents,
    );
  }
  for (const rel of input.priorEscrowReleases ?? []) {
    if (rel.accrualPeriodKey >= input.periodKey) {
      throw new Error(
        `ESCROW_RELEASE_MUST_COME_FROM_PRIOR_PERIOD:${rel.accrualPeriodKey}`,
      );
    }
    if (rel.amountCents < 0n) {
      throw new RangeError('NEGATIVE_ESCROW_RELEASE');
    }
    allProjects.add(rel.projectId);
    escrowReleaseCents += rel.amountCents;
    addMapBigInt(projectMotivationPaidNow, rel.projectId, rel.amountCents);
  }

  let eopBonusCents = input.eopBonusCents ?? 0n;
  if (eopBonusCents < 0n) {
    throw new RangeError('NEGATIVE_EOP_BONUS');
  }
  if (eopBonusCents > 0n && input.eopBonusProjectId !== undefined) {
    allProjects.add(input.eopBonusProjectId);
    addMapBigInt(projectMotivationAccrued, input.eopBonusProjectId, eopBonusCents);
    addMapBigInt(projectMotivationPaidNow, input.eopBonusProjectId, eopBonusCents);
  }
  for (const eb of input.projectEopBonuses ?? []) {
    if (eb.amountCents < 0n) {
      throw new RangeError('NEGATIVE_EOP_BONUS');
    }
    allProjects.add(eb.projectId);
    eopBonusCents += eb.amountCents;
    addMapBigInt(projectMotivationAccrued, eb.projectId, eb.amountCents);
    addMapBigInt(projectMotivationPaidNow, eb.projectId, eb.amountCents);
  }
  if (eopBonusCents > 0n) {
    ledgerTransactions.push({
      id: `TX-EOP-${input.periodKey}-${input.employeeId}`,
      employeeId: input.employeeId,
      projectId: input.eopBonusProjectId ?? null,
      periodKey: input.periodKey,
      bucket: 'AVAILABLE',
      txType: 'EOP_BONUS',
      amountCents: eopBonusCents,
      sourceRef: `EOP:${input.periodKey}`,
      rulesVersionId,
    });
  }

  let overtimeApprovedCents = 0n;
  if (input.overtime !== undefined) {
    if (input.overtime.amountCents < 0n) {
      throw new RangeError('NEGATIVE_OVERTIME_AMOUNT');
    }
    if (
      input.overtime.approvalStatus !== 'APPROVED' ||
      input.overtime.approvedByRole !== 'DIRECTOR' ||
      input.overtime.reason.trim().length < 3
    ) {
      throw new Error('OVERTIME_DIRECTOR_APPROVAL_REQUIRED');
    }
    overtimeApprovedCents = input.overtime.amountCents;
    if (overtimeApprovedCents > 0n) {
      ledgerTransactions.push({
        id: `TX-OT-${input.periodKey}-${input.employeeId}`,
        employeeId: input.employeeId,
        projectId: null,
        periodKey: input.periodKey,
        bucket: 'AVAILABLE',
        txType: 'OVERTIME_APPROVED',
        amountCents: overtimeApprovedCents,
        sourceRef: `OT:${input.periodKey}`,
        rulesVersionId,
        reason: input.overtime.reason.trim(),
      });
    }
  }

  // 8. Gross before debt, unified 5000 bps debt recovery cap, [INV-05] check, and Slip-First burden
  const debtRecovery = recoverBonusDebt({
    employeeId: input.employeeId,
    periodKey: input.periodKey,
    rulesVersionId,
    availableBonusPool: {
      availExcessCents,
      zeroDefectAvailCents,
      escrowReleaseCents,
      eopBonusCents,
      netDeferredCreditAvailCents,
    },
    debtRecoveryCapBps: rules.debt_recovery_cap_bps,
    openDebts: input.openDebts ?? [],
    originProjectStatuses: input.originProjectStatuses,
    isOffboarding: input.isOffboarding,
  });

  const availableBonusPoolCents = debtRecovery.availableBonusPoolCents;
  const grossBeforeDebtCents =
    baseShadowCents + baseLiveCents + availableBonusPoolCents + overtimeApprovedCents;
  const debtRecoveryCents = debtRecovery.debtRecoveryCents;
  const payableCents = grossBeforeDebtCents - debtRecoveryCents;

  // Hard statutory invariant [INV-05] (Protection of Wages Law 35(I)/2007)
  if (payableCents < baseWorkedCents) {
    throw new Error(
      `INV_05_BASE_WAGE_FLOOR_VIOLATION: payable=${payableCents.toString()} < baseWorked=${baseWorkedCents.toString()}`,
    );
  }

  const totalEarnedGrossCents =
    baseShadowCents +
    baseLiveCents +
    (excessCents - reworkDeductCents) +
    zeroDefectAvailCents +
    zeroDefectHeldCents +
    escrowReleaseCents +
    eopBonusCents +
    netDeferredCreditAvailCents +
    netDeferredCreditHeldCents +
    overtimeApprovedCents;

  const employerBurdenCents = computeSlipEmployerBurdenCents(
    payableCents,
    rules,
    input.employerBurdenComponents,
  );

  // 9. Signals [P5] and Project Allocations (SILENT_LEDGER_TAG, 03 §3.2, §3.6)
  const signals: PayrollSignal[] = [];
  const monthlyPieceToBaseBps =
    baseLiveCents > 0n ? Number((pieceCents * 10000n) / baseLiveCents) : null;

  if (baseLiveCents > 0n && pieceCents < baseLiveCents) {
    const topupCents = baseLiveCents - pieceCents;
    signals.push({
      code: 'MONTHLY_BASE_TOPUP_SIGNAL',
      severity: 'DECISION_SIGNAL',
      topupCents,
      detail: `employeeId=${input.employeeId} period=${input.periodKey} topupCents=${topupCents.toString()}`,
    });
  }

  const sortedProjects = [...allProjects].sort();
  for (const projId of sortedProjects) {
    const pBaseLive = projectBaseLive.get(projId) ?? 0n;
    const pPieceLive = projectPieceLive.get(projId) ?? 0n;
    if (pPieceLive < pBaseLive) {
      const subsidy = pBaseLive - pPieceLive;
      signals.push({
        code: 'PROJECT_BASE_SUBSIDY_ALERT',
        severity: 'DECISION_SIGNAL',
        projectId: projId,
        baseFloorSubsidyCents: subsidy,
        detail: `employeeId=${input.employeeId} projectId=${projId} baseFloorSubsidyCents=${subsidy.toString()}`,
      });
    }
  }

  const burdenWeights: WeightedItem[] = sortedProjects.map((projId) => {
    const pBase =
      (projectBaseShadow.get(projId) ?? 0n) + (projectBaseLive.get(projId) ?? 0n);
    const pMotPaid = projectMotivationPaidNow.get(projId) ?? 0n;
    return {
      id: projId,
      weight: pBase + pMotPaid,
    };
  });
  const totalProjectWeight = burdenWeights.reduce((acc, w) => acc + w.weight, 0n);
  const projectBurdenMap =
    sortedProjects.length > 0 && totalProjectWeight > 0n
      ? allocateLargestRemainder(employerBurdenCents, burdenWeights)
      : new Map<string, bigint>();

  if (sortedProjects.length > 1 && employerBurdenCents > 0n) {
    signals.push({
      code: 'SLIP_FIRST_PROJECT_ALLOCATION',
      severity: 'SILENT_LEDGER_TAG',
      detail: `employeeId=${input.employeeId} period=${input.periodKey} projects=${sortedProjects.join(',')}`,
    });
  }

  const projectAllocations: ProjectSlipAllocation[] = sortedProjects.map((projId) => {
    const pBaseShadow = projectBaseShadow.get(projId) ?? 0n;
    const pBaseLive = projectBaseLive.get(projId) ?? 0n;
    return {
      projectId: projId,
      baseShadowCents: pBaseShadow,
      baseLiveCents: pBaseLive,
      baseWorkedCents: pBaseShadow + pBaseLive,
      pieceLiveCents: projectPieceLive.get(projId) ?? 0n,
      motivationAccruedCents: projectMotivationAccrued.get(projId) ?? 0n,
      motivationPaidNowCents: projectMotivationPaidNow.get(projId) ?? 0n,
      employerBurdenCents: projectBurdenMap.get(projId) ?? 0n,
    };
  });

  ledgerTransactions.push(...debtRecovery.ledgerTransactions);

  return {
    kind: 'FIELD_EMPLOYEE',
    employeeId: input.employeeId,
    periodKey: input.periodKey,
    mode,
    workedMinutes,
    workedMinutesShadow,
    workedMinutesLive,
    baseShadowCents,
    baseLiveCents,
    baseWorkedCents,
    pieceCents,
    excessCents,
    baseTopupCents,
    heldExcessCents,
    availExcessCents,
    inPeriodHoldReleaseCents,
    reworkDeductCents,
    zeroDefectAvailCents,
    zeroDefectHeldCents,
    mentorshipBonusCents: 0n,
    escrowReleaseCents,
    eopBonusCents,
    netDeferredCreditAvailCents,
    netDeferredCreditHeldCents,
    priorBaseTopupOffsetCents,
    overtimeApprovedCents,
    availableBonusPoolCents,
    totalEarnedGrossCents,
    grossBeforeDebtCents,
    debtRecoveryCents,
    unrecoveredLossCents: debtRecovery.unrecoveredLossCents,
    remainingOpenDebtCents: debtRecovery.remainingOpenDebtAfterCents,
    payableCents,
    employerBurdenCents,
    monthlyPieceToBaseBps,
    endingZeroDefectStreak,
    debtRecovery,
    taskBreakdowns,
    deferredCarryovers,
    shadowRunObservations,
    projectAllocations,
    ledgerTransactions,
    signals,
  };
}

// ---------------------------------------------------------------------------
// 3. ITR Monthly Payroll (HOURLY_PLUS_QUALITY_BONUS: ESTIMATOR, SUPERVISOR, EE)
// ---------------------------------------------------------------------------

export interface ItrTimeEntryInput {
  readonly entryId: string;
  readonly minutes: number;
  readonly costTarget: ItrCostTarget;
  readonly projectId?: string | null | undefined;
  readonly artifactRef: string;
}

export interface ItrQualityBonusInput {
  readonly coefficientBps: number;
  readonly approvalStatus: ApprovalStatus;
  readonly approvedByRole: EmployeeRole;
  readonly reason: string;
}

export interface ComputeItrMonthlyPayrollInput {
  readonly employeeId: string;
  readonly role: EmployeeRole;
  readonly periodKey: string;
  readonly hourlyRateCents: bigint;
  readonly timeEntries: readonly ItrTimeEntryInput[];
  readonly qualityBonus?: ItrQualityBonusInput | undefined;
  readonly rules: Pick<RulesParameters, 'itr_bonus_target_bps' | 'employer_burden_bps'>;
}

export interface ItrMonthlyPayrollResult {
  readonly kind: 'ITR_EMPLOYEE';
  readonly employeeId: string;
  readonly role: ItrRole;
  readonly periodKey: string;
  readonly totalMinutes: number;
  readonly itrPayCents: bigint;
  readonly p5TimePayCents: bigint;
  readonly p6PresalesTimePayCents: bigint;
  readonly p6InternalTimePayCents: bigint;
  readonly itrQualityBonusCents: bigint;
  readonly p5TotalChargeCents: bigint;
  readonly p6TotalChargeCents: bigint;
  readonly payableCents: bigint;
  readonly employerBurdenCents: bigint;
}

function isItrRole(role: EmployeeRole): role is ItrRole {
  return role === 'ESTIMATOR' || role === 'SUPERVISOR' || role === 'EE';
}

/**
 * Computes monthly payroll for engineering/supervision staff (`HOURLY_PLUS_QUALITY_BONUS`, `03 §6`, `[INV-06]`).
 */
// @contract [CTR-06], [CTR-08]
// @invariant [INV-01], [INV-06]
export function computeItrMonthlyPayroll(
  input: ComputeItrMonthlyPayrollInput,
): ItrMonthlyPayrollResult {
  if (!isItrRole(input.role)) {
    throw new Error(`INVALID_ITR_ROLE:${input.role}`);
  }
  if (input.hourlyRateCents <= 0n) {
    throw new RangeError('ITR_HOURLY_RATE_MUST_BE_POSITIVE');
  }

  let totalMinutes = 0;
  let p5TimePayCents = 0n;
  let p6PresalesTimePayCents = 0n;
  let p6InternalTimePayCents = 0n;

  for (const entry of input.timeEntries) {
    if (!Number.isSafeInteger(entry.minutes) || entry.minutes < 0) {
      throw new RangeError(`INVALID_ITR_MINUTES:${entry.entryId}`);
    }
    if (entry.artifactRef.trim().length === 0) {
      throw new Error(`ITR_ARTIFACT_REF_REQUIRED:${entry.entryId}`);
    }
    if (
      entry.costTarget === 'P5_ENG_SUPERVISION' &&
      (entry.projectId === undefined ||
        entry.projectId === null ||
        entry.projectId.trim().length === 0)
    ) {
      throw new Error(`ITR_PROJECT_ID_REQUIRED_FOR_P5:${entry.entryId}`);
    }

    totalMinutes += entry.minutes;
    const pay = roundHalfUpPos(BigInt(entry.minutes) * input.hourlyRateCents, 60n);
    if (entry.costTarget === 'P5_ENG_SUPERVISION') {
      p5TimePayCents += pay;
    } else if (entry.costTarget === 'P6_PRESALES_OVERHEAD') {
      p6PresalesTimePayCents += pay;
    } else {
      p6InternalTimePayCents += pay;
    }
  }

  const itrPayCents = p5TimePayCents + p6PresalesTimePayCents + p6InternalTimePayCents;
  let itrQualityBonusCents = 0n;

  if (input.qualityBonus !== undefined) {
    const { coefficientBps, approvalStatus, approvedByRole, reason } = input.qualityBonus;
    if (
      !Number.isSafeInteger(coefficientBps) ||
      coefficientBps < 0 ||
      coefficientBps > 10000
    ) {
      throw new RangeError(`INVALID_ITR_COEFFICIENT_BPS:${String(coefficientBps)}`);
    }
    if (
      approvalStatus !== 'APPROVED' ||
      approvedByRole !== 'DIRECTOR' ||
      reason.trim().length < 3
    ) {
      throw new Error('ITR_BONUS_DIRECTOR_APPROVAL_REQUIRED');
    }

    itrQualityBonusCents =
      (itrPayCents *
        BigInt(input.rules.itr_bonus_target_bps) *
        BigInt(coefficientBps)) /
      (10000n * 10000n);
  }

  const p6TimePayCents = p6PresalesTimePayCents + p6InternalTimePayCents;
  let p5BonusShareCents = 0n;
  let p6BonusShareCents = 0n;

  if (itrQualityBonusCents > 0n && itrPayCents > 0n) {
    const split = allocateLargestRemainder(itrQualityBonusCents, [
      { id: 'P5', weight: p5TimePayCents },
      { id: 'P6', weight: p6TimePayCents },
    ]);
    p5BonusShareCents = split.get('P5') ?? 0n;
    p6BonusShareCents = split.get('P6') ?? 0n;
  }

  const payableCents = itrPayCents + itrQualityBonusCents;
  const employerBurdenCents = floorBps(payableCents, input.rules.employer_burden_bps);

  return {
    kind: 'ITR_EMPLOYEE',
    employeeId: input.employeeId,
    role: input.role,
    periodKey: input.periodKey,
    totalMinutes,
    itrPayCents,
    p5TimePayCents,
    p6PresalesTimePayCents,
    p6InternalTimePayCents,
    itrQualityBonusCents,
    p5TotalChargeCents: p5TimePayCents + p5BonusShareCents,
    p6TotalChargeCents: p6TimePayCents + p6BonusShareCents,
    payableCents,
    employerBurdenCents,
  };
}

// ---------------------------------------------------------------------------
// 4. EoP Bonus Gate & Closing Sweep (03 §2.7, §7, Rule E, TV-01, TV-05)
// ---------------------------------------------------------------------------

export interface ProjectHandoverState {
  readonly projectId: string;
  readonly eopSettlementStatus: EopSettlementStatus;
}

export interface TechnicalHandoverTransitionResult {
  readonly projectId: string;
  readonly previousStatus: EopSettlementStatus;
  readonly eopSettlementStatus: 'PENDING_MONTH_CLOSE';
  readonly immediateEopBonusPayoutCents: 0n;
}

/**
 * Marks mid-month `STAGE_6_TESTING_EAC` (`FINAL_HANDOVER`) completion (`03 §7`, `TV-05` Day 12):
 * transitions `NOT_ELIGIBLE -> PENDING_MONTH_CLOSE` with `0n` immediate payout until monthly close.
 */
// @invariant [INV-01], [INV-03]
export function markProjectTechnicalHandover(
  project: ProjectHandoverState,
): TechnicalHandoverTransitionResult {
  if (project.eopSettlementStatus !== 'NOT_ELIGIBLE') {
    throw new Error(
      `INVALID_EOP_HANDOVER_TRANSITION: expected NOT_ELIGIBLE, got ${project.eopSettlementStatus}`,
    );
  }
  return {
    projectId: project.projectId,
    previousStatus: 'NOT_ELIGIBLE',
    eopSettlementStatus: 'PENDING_MONTH_CLOSE',
    immediateEopBonusPayoutCents: 0n,
  };
}

export interface ActualPocketsBeforeSweepInput {
  readonly P0_MATERIALS: bigint;
  readonly P1_BWP: bigint;
  readonly P2_MOTIVATION: bigint;
  readonly P3_BUFFER_AWP: bigint;
  readonly P4_TAXES: bigint;
  readonly P5_ENG_SUPERVISION: bigint;
  readonly P6_COMPANY_EXPENSES: bigint;
}

export interface SettleProjectEopAndSweepInput {
  readonly projectId: string;
  readonly eopSettlementStatus: EopSettlementStatus;
  readonly netRevenueCents: bigint;
  readonly plannedBwpCents: bigint;
  readonly plannedMotivationCents: bigint;
  readonly actualBeforeSweep: ActualPocketsBeforeSweepInput;
  readonly crewPieceworkWeights: readonly WeightedItem[];
  readonly rules: Pick<RulesParameters, 'eop_crew_share_bps' | 'employer_burden_bps'>;
  readonly approvedByDirector?: boolean | undefined;
  readonly approvalStatus?: ApprovalStatus | undefined;
  readonly reason?: string | undefined;
}

export interface SettleProjectEopAndSweepResult {
  readonly projectId: string;
  readonly eopSettlementStatus: 'SETTLED';
  readonly conditionMet: boolean;
  readonly actualDirectLaborCents: bigint;
  readonly plannedBwpPlusMotivationCents: bigint;
  readonly remainingBufferBeforeSweepCents: bigint;
  readonly intermediateP7MarginCents: bigint;
  readonly poolCents: bigint;
  readonly wagesCents: bigint;
  readonly burdenCents: bigint;
  readonly drawCents: bigint;
  readonly sweptToMarginCents: bigint;
  readonly crewSharesByEmployee: ReadonlyMap<string, bigint>;
  readonly settledPockets: PocketVector;
}

/**
 * Evaluates `eop_bonus` gates strictly at monthly period close (`PENDING_MONTH_CLOSE -> SETTLED`)
 * and executes the `0 + 7 Pockets` closing sweep with zero cent drift (`03 §2.7, §7`, `TV-01`, `TV-05`).
 */
// @invariant [INV-01], [INV-03], [INV-06], [INV-08]
export function settleProjectEopAndSweep(
  input: SettleProjectEopAndSweepInput,
): SettleProjectEopAndSweepResult {
  if (input.eopSettlementStatus === 'SETTLED') {
    throw new Error(`HistoricalFreezeError: project ${input.projectId} is already SETTLED`);
  }
  if (input.eopSettlementStatus !== 'PENDING_MONTH_CLOSE') {
    throw new Error(
      `EOP_SETTLEMENT_REQUIRES_PENDING_MONTH_CLOSE: got ${input.eopSettlementStatus}`,
    );
  }
  if (input.actualBeforeSweep.P3_BUFFER_AWP < 0n) {
    throw new RangeError('NEGATIVE_REMAINING_BUFFER');
  }

  const actualDirectLaborCents =
    input.actualBeforeSweep.P1_BWP + input.actualBeforeSweep.P2_MOTIVATION;
  const plannedBwpPlusMotivationCents =
    input.plannedBwpCents + input.plannedMotivationCents;
  const remainingBufferCents = input.actualBeforeSweep.P3_BUFFER_AWP;

  const intermediateP7MarginCents =
    input.netRevenueCents -
    (input.actualBeforeSweep.P0_MATERIALS +
      input.actualBeforeSweep.P1_BWP +
      input.actualBeforeSweep.P2_MOTIVATION +
      remainingBufferCents +
      input.actualBeforeSweep.P4_TAXES +
      input.actualBeforeSweep.P5_ENG_SUPERVISION +
      input.actualBeforeSweep.P6_COMPANY_EXPENSES);

  const conditionMet =
    actualDirectLaborCents <= plannedBwpPlusMotivationCents && remainingBufferCents > 0n;

  let poolCents = 0n;
  let wagesCents = 0n;
  let burdenCents = 0n;
  let drawCents = 0n;

  if (conditionMet) {
    const statusOk =
      input.approvalStatus === undefined || input.approvalStatus === 'APPROVED';
    const approved = input.approvedByDirector === true && statusOk;

    if (input.approvalStatus === 'PENDING_APPROVAL') {
      throw new Error('EOP_DIRECTOR_APPROVAL_REQUIRED');
    }
    if (approved) {
      if ((input.reason ?? '').trim().length < 3) {
        throw new Error('EOP_DIRECTOR_REASON_REQUIRED');
      }
      poolCents = floorBps(remainingBufferCents, input.rules.eop_crew_share_bps);
      wagesCents =
        (poolCents * 10000n) / BigInt(10000 + input.rules.employer_burden_bps);
      burdenCents = floorBps(wagesCents, input.rules.employer_burden_bps);
      drawCents = wagesCents + burdenCents;
    } else if (input.approvedByDirector === false) {
      if ((input.reason ?? '').trim().length < 3) {
        throw new Error('EOP_DIRECTOR_REASON_REQUIRED');
      }
    } else {
      throw new Error('EOP_DIRECTOR_APPROVAL_REQUIRED');
    }
  }

  const crewSharesByEmployee =
    input.crewPieceworkWeights.length > 0
      ? allocateLargestRemainder(wagesCents, input.crewPieceworkWeights)
      : new Map<string, bigint>();

  if (wagesCents > 0n && input.crewPieceworkWeights.length === 0) {
    throw new Error('EOP_CREW_WEIGHTS_REQUIRED');
  }

  const sweptToMarginCents = remainingBufferCents - drawCents;

  const settledP0 = input.actualBeforeSweep.P0_MATERIALS;
  const settledP1 = input.actualBeforeSweep.P1_BWP;
  const settledP2 = input.actualBeforeSweep.P2_MOTIVATION + wagesCents;
  const settledP3 = 0n;
  const settledP4 = input.actualBeforeSweep.P4_TAXES + burdenCents;
  const settledP5 = input.actualBeforeSweep.P5_ENG_SUPERVISION;
  const settledP6 = input.actualBeforeSweep.P6_COMPANY_EXPENSES;
  const settledP7 =
    input.netRevenueCents -
    (settledP0 +
      settledP1 +
      settledP2 +
      settledP3 +
      settledP4 +
      settledP5 +
      settledP6);

  const settledPockets: PocketVector = {
    P0_MATERIALS: settledP0,
    P1_BWP: settledP1,
    P2_MOTIVATION: settledP2,
    P3_BUFFER_AWP: settledP3,
    P4_TAXES: settledP4,
    P5_ENG_SUPERVISION: settledP5,
    P6_COMPANY_EXPENSES: settledP6,
    P7_MARGIN: settledP7,
  };

  if (
    settledP7 !== intermediateP7MarginCents + sweptToMarginCents ||
    sumPocketVector(settledPockets) !== input.netRevenueCents
  ) {
    throw new Error('BUDGET_NOT_BALANCED: closing sweep failed cent conservation');
  }

  return {
    projectId: input.projectId,
    eopSettlementStatus: 'SETTLED',
    conditionMet,
    actualDirectLaborCents,
    plannedBwpPlusMotivationCents,
    remainingBufferBeforeSweepCents: remainingBufferCents,
    intermediateP7MarginCents,
    poolCents,
    wagesCents,
    burdenCents,
    drawCents,
    sweptToMarginCents,
    crewSharesByEmployee,
    settledPockets,
  };
}

// ---------------------------------------------------------------------------
// 5. Output Projections: My Pay (BYOD_PERSONAL_PWA) & CyBooks [CTR-06]
// ---------------------------------------------------------------------------

export const MY_PAY_POLITE_LABELS = {
  guaranteedHourlyPay: {
    ru: 'Оплата за отработанные часы (гарантированная база)',
    en: 'Guaranteed Hourly Pay',
  },
  stageBonusWaitingSignoff: {
    ru: 'Бонус за объём — ждёт приёмки этапа',
    en: 'Stage Bonus — Waiting for Sign-off',
  },
  approvedBonusToPay: {
    ru: 'Одобренный бонус к выплате',
    en: 'Approved Bonus to Pay',
  },
  reworkCostDeductedFromBonus: {
    ru: 'Стоимость переделки по акту (из бонуса)',
    en: 'Rework Cost — Deducted from Bonus',
  },
  reworkBalanceCarriedMax50Pct: {
    ru: 'Остаток переделки к переносу на будущие бонусы (не более 50%)',
    en: 'Rework Balance Carried to Future Bonuses — max 50%',
  },
} as const;

export interface MyPayLineItem {
  readonly key: keyof typeof MY_PAY_POLITE_LABELS;
  readonly labelRu: string;
  readonly labelEn: string;
  readonly amountCents: bigint;
}

export interface MyPayCardProjection {
  readonly payrollRunId: string;
  readonly periodKey: string;
  readonly employeeId: string;
  readonly workedMinutes: number;
  readonly curtainMaskedByDefault: true;
  readonly curtainPlaceholder: '•••• €';
  readonly guaranteedHourlyPayCents: bigint;
  readonly stageBonusWaitingSignoffCents: bigint;
  readonly approvedBonusToPayCents: bigint;
  readonly reworkCostDeductedFromBonusCents: bigint;
  readonly reworkBalanceCarriedMax50PctCents: bigint;
  readonly payableCents: bigint;
  readonly lines: readonly MyPayLineItem[];
}

export interface ProjectMyPayCardInput {
  readonly payrollRunId: string;
  readonly payrollStatus: PayrollRunStatus;
  readonly fieldSessionMode: FieldSessionMode;
  readonly viewerEmployeeId?: string | undefined;
  readonly slip: FieldEmployeeMonthlyPayrollResult;
}

/**
 * Projects `payslip_self` for `Мои начисления / My Pay` (`00 §1.2, §1.3`, `03 §11.6`, `[INV-04]`, `[INV-09]`):
 * - Permitted strictly in `BYOD_PERSONAL_PWA` on `LOCKED` or `PAID` payroll runs (returns `null` otherwise);
 * - Curtain masked by default (`•••• €`);
 * - Uses strictly the 5 canonical polite plain-language compensation lines (`0` punitive terms).
 */
// @invariant [INV-04], [INV-05], [INV-09]
export function projectMyPayCard(
  input: ProjectMyPayCardInput,
): MyPayCardProjection | null {
  if (input.fieldSessionMode !== 'BYOD_PERSONAL_PWA') {
    return null;
  }
  if (input.payrollStatus !== 'LOCKED' && input.payrollStatus !== 'PAID') {
    return null;
  }
  if (
    input.viewerEmployeeId !== undefined &&
    input.viewerEmployeeId !== input.slip.employeeId
  ) {
    return null;
  }

  const { slip } = input;
  const guaranteedHourlyPayCents = slip.baseWorkedCents;
  const stageBonusWaitingSignoffCents =
    slip.heldExcessCents + slip.zeroDefectHeldCents + slip.netDeferredCreditHeldCents;
  const approvedBonusToPayCents = slip.grossBeforeDebtCents - slip.baseWorkedCents;
  const reworkCostDeductedFromBonusCents =
    slip.reworkDeductCents + slip.debtRecoveryCents;
  const reworkBalanceCarriedMax50PctCents =
    slip.remainingOpenDebtCents < 0n
      ? -slip.remainingOpenDebtCents
      : slip.remainingOpenDebtCents;

  const lines: readonly MyPayLineItem[] = [
    {
      key: 'guaranteedHourlyPay',
      labelRu: MY_PAY_POLITE_LABELS.guaranteedHourlyPay.ru,
      labelEn: MY_PAY_POLITE_LABELS.guaranteedHourlyPay.en,
      amountCents: guaranteedHourlyPayCents,
    },
    {
      key: 'stageBonusWaitingSignoff',
      labelRu: MY_PAY_POLITE_LABELS.stageBonusWaitingSignoff.ru,
      labelEn: MY_PAY_POLITE_LABELS.stageBonusWaitingSignoff.en,
      amountCents: stageBonusWaitingSignoffCents,
    },
    {
      key: 'approvedBonusToPay',
      labelRu: MY_PAY_POLITE_LABELS.approvedBonusToPay.ru,
      labelEn: MY_PAY_POLITE_LABELS.approvedBonusToPay.en,
      amountCents: approvedBonusToPayCents,
    },
    {
      key: 'reworkCostDeductedFromBonus',
      labelRu: MY_PAY_POLITE_LABELS.reworkCostDeductedFromBonus.ru,
      labelEn: MY_PAY_POLITE_LABELS.reworkCostDeductedFromBonus.en,
      amountCents: reworkCostDeductedFromBonusCents,
    },
    {
      key: 'reworkBalanceCarriedMax50Pct',
      labelRu: MY_PAY_POLITE_LABELS.reworkBalanceCarriedMax50Pct.ru,
      labelEn: MY_PAY_POLITE_LABELS.reworkBalanceCarriedMax50Pct.en,
      amountCents: reworkBalanceCarriedMax50PctCents,
    },
  ];

  return {
    payrollRunId: input.payrollRunId,
    periodKey: slip.periodKey,
    employeeId: slip.employeeId,
    workedMinutes: slip.workedMinutes,
    curtainMaskedByDefault: true,
    curtainPlaceholder: '•••• €',
    guaranteedHourlyPayCents,
    stageBonusWaitingSignoffCents,
    approvedBonusToPayCents,
    reworkCostDeductedFromBonusCents,
    reworkBalanceCarriedMax50PctCents,
    payableCents: slip.payableCents,
    lines,
  };
}

export type AnyEmployeePayrollSlip =
  | FieldEmployeeMonthlyPayrollResult
  | ItrMonthlyPayrollResult;

export interface StatutoryPayrollJournalRow {
  readonly payroll_run_id: string;
  readonly employee_id: string;
  readonly guaranteed_hourly_pay_cents: bigint;
  readonly net_approved_period_bonus_cents: bigint;
  readonly gross_cents: bigint;
  readonly employer_burden_cents: bigint;
}

/**
 * Projects clean statutory payroll rows (`[CTR-06]` `payroll_journal[]`) for `CyBooks / QuickBooks`
 * where `guaranteed_hourly_pay_cents + net_approved_period_bonus_cents === gross_cents === payable_cents`.
 */
// @contract [CTR-06]
// @invariant [INV-01], [INV-05]
export function projectStatutoryAccountingJournal(
  payrollRunId: string,
  slips: readonly AnyEmployeePayrollSlip[],
): StatutoryPayrollJournalRow[] {
  return slips.map((slip) => {
    const guaranteedHourlyPayCents =
      slip.kind === 'FIELD_EMPLOYEE' ? slip.baseWorkedCents : slip.itrPayCents;
    const netApprovedPeriodBonusCents = slip.payableCents - guaranteedHourlyPayCents;
    const grossCents = slip.payableCents;

    if (
      netApprovedPeriodBonusCents < 0n ||
      guaranteedHourlyPayCents + netApprovedPeriodBonusCents !== grossCents
    ) {
      throw new Error(`STATUTORY_JOURNAL_IMBALANCE:${slip.employeeId}`);
    }

    return PayrollJournalItemSchema.parse({
      payroll_run_id: payrollRunId,
      employee_id: slip.employeeId,
      guaranteed_hourly_pay_cents: guaranteedHourlyPayCents,
      net_approved_period_bonus_cents: netApprovedPeriodBonusCents,
      gross_cents: grossCents,
      employer_burden_cents: slip.employerBurdenCents,
    });
  });
}

// ---------------------------------------------------------------------------
// 6. End-to-End Analytics: Loss Attribution Matrix & Escalation (03 §9)
// ---------------------------------------------------------------------------

export interface LossAttributionInput {
  readonly calibrationBufferCents?: bigint | undefined;
  readonly reworkGrossCents?: bigint | undefined;
  readonly reworkCoveredByHeldCents?: bigint | undefined;
  readonly reworkRecoveredFromDebtCents?: bigint | undefined;
  readonly gradeMismatchCostCents?: bigint | undefined;
  readonly clientRecoveryRevenueCents?: bigint | undefined;
  readonly clientRecoveryDirectLaborCents?: bigint | undefined;
  readonly uncommunicatedChangeCents?: bigint | undefined;
  readonly unrecoveredDebtWriteOffCents?: bigint | undefined;
}

export interface LossAttributionMatrix {
  readonly calibrationBufferCents: bigint;
  readonly reworkCostGrossCents: bigint;
  readonly reworkCostNetOverrunCents: bigint;
  readonly gradeMismatchCostCents: bigint;
  readonly clientRecoveryRevenueCents: bigint;
  readonly clientRecoveryDirectLaborCents: bigint;
  readonly clientRecoveryNetCents: bigint;
  readonly uncommunicatedChangeCents: bigint;
  readonly unrecoveredDebtWriteOffCents: bigint;
}

/**
 * Computes Slice 2 (`Loss Attribution Matrix`) of `end_to_end_analytics` (`03 §9`, `TV-01 §10.1 E`).
 */
// @invariant [INV-01], [INV-04]
export function computeLossAttributionMatrix(
  input: LossAttributionInput,
): LossAttributionMatrix {
  const calibrationBufferCents = input.calibrationBufferCents ?? 0n;
  const reworkCostGrossCents = input.reworkGrossCents ?? 0n;
  const covered =
    (input.reworkCoveredByHeldCents ?? 0n) +
    (input.reworkRecoveredFromDebtCents ?? 0n);
  const reworkCostNetOverrunCents =
    reworkCostGrossCents > covered ? reworkCostGrossCents - covered : 0n;
  const gradeMismatchCostCents = input.gradeMismatchCostCents ?? 0n;
  const clientRecoveryRevenueCents = input.clientRecoveryRevenueCents ?? 0n;
  const clientRecoveryDirectLaborCents = input.clientRecoveryDirectLaborCents ?? 0n;
  const clientRecoveryNetCents =
    clientRecoveryRevenueCents - clientRecoveryDirectLaborCents;
  const uncommunicatedChangeCents = input.uncommunicatedChangeCents ?? 0n;
  const unrecoveredDebtWriteOffCents = input.unrecoveredDebtWriteOffCents ?? 0n;

  return {
    calibrationBufferCents,
    reworkCostGrossCents,
    reworkCostNetOverrunCents,
    gradeMismatchCostCents,
    clientRecoveryRevenueCents,
    clientRecoveryDirectLaborCents,
    clientRecoveryNetCents,
    uncommunicatedChangeCents,
    unrecoveredDebtWriteOffCents,
  };
}

/**
 * Classifies monthly live output efficiency into `GREEN / AMBER / RED` (`03 §9 #5`, `05 §9.1`),
 * excluding `SHADOW_RUN` hours and prior-period `ESCROW_RELEASE`.
 */
// @invariant [INV-01]
export function evaluateMonthlyEscalationBand(
  monthlyPieceToBaseBps: number | null,
  rules: Pick<RulesParameters, 'pip_monthly_output_floor_bps'>,
): EscalationBand {
  if (monthlyPieceToBaseBps === null || monthlyPieceToBaseBps >= 10000) {
    return 'GREEN';
  }
  if (monthlyPieceToBaseBps >= rules.pip_monthly_output_floor_bps) {
    return 'AMBER';
  }
  return 'RED';
}
