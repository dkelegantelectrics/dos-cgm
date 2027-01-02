// @invariant [INV-01], [INV-05], [INV-06]
// @contract [CTR-04], [CTR-05], [CTR-08]
import type {
  ApprovalStatus,
  EmployeeRole,
  ProjectStandDownStatus,
  RulesParameters,
} from '@dos-cgm/snapshots';
import type { EngineSignal } from './pockets.js';
import { assertDirectorApproval } from './rules.js';

export interface StandDownOverrideState {
  readonly overrideUntilMs: number;
  readonly approvalStatus: ApprovalStatus;
  readonly approvedByRole: EmployeeRole;
  readonly reason: string;
}

export interface EvaluateStandDownFuseInput {
  readonly actualBwpCents: bigint;
  readonly paidStageBonusesCents: bigint;
  readonly subrogatedBufferCents: bigint;
  readonly actualEmployerBurdenCents: bigint;
  readonly plannedBurnEnvelopeCents: bigint;
  readonly confirmedPhysicalProgressBps: number;
  readonly maxActiveDeviceSyncLagMinutes: number;
  readonly nowMs: number;
  readonly activeOverride?: StandDownOverrideState | null | undefined;
  readonly rules: Pick<
    RulesParameters,
    'stand_down_burn_gap_bps' | 'stand_down_sync_grace_minutes'
  >;
}

export interface StandDownFuseEvaluation {
  readonly status: ProjectStandDownStatus;
  readonly cumulativeBurnCents: bigint;
  readonly burnRatioBps: number;
  readonly burnGapBps: number;
  readonly blocksNewClockIn: boolean;
  readonly blocksNewTaskStart: boolean;
  readonly interruptActiveOnShiftWorkers: false;
  readonly signals: readonly EngineSignal[];
}

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`STAND_DOWN_UNSAFE_INTEGER:${label}:${String(value)}`);
  }
}

/**
 * Evaluates the `STAND_DOWN` circuit breaker on the `P0 <-> P1` boundary
 * (00_MASTER_CONTEXT.md §2.1, 03 §2.8).
 * Never interrupts workers already `ON_SHIFT` (`interruptActiveOnShiftWorkers: false`).
 */
// @contract [CTR-04], [CTR-05], [CTR-08]
// @invariant [INV-01], [INV-05], [INV-06]
export function evaluateProjectStandDownFuse(
  input: EvaluateStandDownFuseInput,
): StandDownFuseEvaluation {
  if (
    input.actualBwpCents < 0n ||
    input.paidStageBonusesCents < 0n ||
    input.subrogatedBufferCents < 0n ||
    input.actualEmployerBurdenCents < 0n ||
    input.plannedBurnEnvelopeCents < 0n
  ) {
    throw new RangeError('STAND_DOWN_NEGATIVE_CENTS_FORBIDDEN');
  }

  assertSafeInteger(input.confirmedPhysicalProgressBps, 'confirmedPhysicalProgressBps');
  if (
    input.confirmedPhysicalProgressBps < 0 ||
    input.confirmedPhysicalProgressBps > 10000
  ) {
    throw new RangeError('STAND_DOWN_INVALID_PROGRESS_BPS');
  }

  assertSafeInteger(
    input.maxActiveDeviceSyncLagMinutes,
    'maxActiveDeviceSyncLagMinutes',
  );
  if (input.maxActiveDeviceSyncLagMinutes < 0) {
    throw new RangeError('STAND_DOWN_NEGATIVE_SYNC_LAG');
  }

  assertSafeInteger(input.nowMs, 'nowMs');
  assertSafeInteger(input.rules.stand_down_burn_gap_bps, 'stand_down_burn_gap_bps');
  assertSafeInteger(
    input.rules.stand_down_sync_grace_minutes,
    'stand_down_sync_grace_minutes',
  );
  if (
    input.rules.stand_down_burn_gap_bps <= 0 ||
    input.rules.stand_down_sync_grace_minutes <= 0
  ) {
    throw new RangeError('STAND_DOWN_INVALID_RULES_THRESHOLD');
  }

  if (input.activeOverride !== undefined && input.activeOverride !== null) {
    assertSafeInteger(input.activeOverride.overrideUntilMs, 'overrideUntilMs');
    assertDirectorApproval(
      {
        status: input.activeOverride.approvalStatus,
        actorRole: input.activeOverride.approvedByRole,
        reason: input.activeOverride.reason,
      },
      'STAND_DOWN_OVERRIDE',
    );
  }

  const cumulativeBurnCents =
    input.actualBwpCents +
    input.paidStageBonusesCents +
    input.subrogatedBufferCents +
    input.actualEmployerBurdenCents;

  const zeroEnvelopeBurnBreach =
    input.plannedBurnEnvelopeCents === 0n && cumulativeBurnCents > 0n;

  let burnRatioBps = 0;
  if (input.plannedBurnEnvelopeCents > 0n) {
    const rawRatio = (cumulativeBurnCents * 10000n) / input.plannedBurnEnvelopeCents;
    const maxSafeBig = BigInt(Number.MAX_SAFE_INTEGER);
    burnRatioBps = rawRatio > maxSafeBig ? Number.MAX_SAFE_INTEGER : Number(rawRatio);
  } else if (zeroEnvelopeBurnBreach) {
    burnRatioBps =
      input.confirmedPhysicalProgressBps + input.rules.stand_down_burn_gap_bps + 10000;
  }

  const burnGapBps = burnRatioBps - input.confirmedPhysicalProgressBps;

  if (!zeroEnvelopeBurnBreach && burnGapBps <= input.rules.stand_down_burn_gap_bps) {
    return {
      status: 'NORMAL_OPS',
      cumulativeBurnCents,
      burnRatioBps,
      burnGapBps,
      blocksNewClockIn: false,
      blocksNewTaskStart: false,
      interruptActiveOnShiftWorkers: false,
      signals: [],
    };
  }

  const hasLiveOverride =
    input.activeOverride !== undefined &&
    input.activeOverride !== null &&
    input.activeOverride.overrideUntilMs > input.nowMs;

  if (hasLiveOverride) {
    return {
      status: 'STAND_DOWN_OVERRIDDEN',
      cumulativeBurnCents,
      burnRatioBps,
      burnGapBps,
      blocksNewClockIn: false,
      blocksNewTaskStart: false,
      interruptActiveOnShiftWorkers: false,
      signals: [],
    };
  }

  if (input.maxActiveDeviceSyncLagMinutes > input.rules.stand_down_sync_grace_minutes) {
    return {
      status: 'SYNC_STALE_WARNING',
      cumulativeBurnCents,
      burnRatioBps,
      burnGapBps,
      blocksNewClockIn: false,
      blocksNewTaskStart: false,
      interruptActiveOnShiftWorkers: false,
      signals: [
        {
          code: 'OFFLINE_SYNC_STALE',
          severity: 'DECISION_SIGNAL',
          detail: `Active BYOD device sync lag ${String(input.maxActiveDeviceSyncLagMinutes)}m exceeds grace ${String(input.rules.stand_down_sync_grace_minutes)}m (burnGapBps=${String(burnGapBps)})`,
        },
      ],
    };
  }

  return {
    status: 'STAND_DOWN_ACTIVE',
    cumulativeBurnCents,
    burnRatioBps,
    burnGapBps,
    blocksNewClockIn: true,
    blocksNewTaskStart: true,
    interruptActiveOnShiftWorkers: false,
    signals: [
      {
        code: 'STAND_DOWN_ACTIVE',
        severity: 'HARD_BLOCK',
        detail: zeroEnvelopeBurnBreach
          ? `Zero planned burn envelope breached with cumulativeBurnCents=${cumulativeBurnCents.toString()}`
          : `Burn gap ${String(burnGapBps)} bps exceeds threshold ${String(input.rules.stand_down_burn_gap_bps)} bps`,
      },
    ],
  };
}
