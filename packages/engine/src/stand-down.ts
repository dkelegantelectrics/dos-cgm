// @invariant [INV-01], [INV-05], [INV-06]
// @contract [CTR-04], [CTR-05], [CTR-08]
import type { ProjectStandDownStatus, RulesParameters } from '@dos-cgm/snapshots';
import type { EngineSignal } from './pockets.js';

export interface StandDownOverrideState {
  readonly overrideUntilMs: number;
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

  const cumulativeBurnCents =
    input.actualBwpCents +
    input.paidStageBonusesCents +
    input.subrogatedBufferCents +
    input.actualEmployerBurdenCents;

  const burnRatioBps =
    input.plannedBurnEnvelopeCents > 0n
      ? Number((cumulativeBurnCents * 10000n) / input.plannedBurnEnvelopeCents)
      : cumulativeBurnCents > 0n
        ? 10000
        : 0;

  const burnGapBps = burnRatioBps - input.confirmedPhysicalProgressBps;

  if (burnGapBps <= input.rules.stand_down_burn_gap_bps) {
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
    input.activeOverride.overrideUntilMs > input.nowMs &&
    input.activeOverride.reason.trim().length > 0;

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
        detail: `Burn gap ${String(burnGapBps)} bps exceeds threshold ${String(input.rules.stand_down_burn_gap_bps)} bps`,
      },
    ],
  };
}
