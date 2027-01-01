// @invariant [INV-01], [INV-03]
// @contract [CTR-08]
import type { InstallationStage, RulesParameters, TaskOriginKind } from '@dos-cgm/snapshots';

export {
  REQUIRED_RULES_PARAMETER_KEYS,
  RulesParameterMissingError,
  RulesParametersSchema,
  RulesSnapshotEnvelopeSchema,
  RulesSnapshotSchema,
  parseRulesParameters,
  type RulesParameters,
  type RulesSnapshot,
} from '@dos-cgm/snapshots';

// @contract [CTR-08]
export function resolveEscrowHoldBps(
  rules: RulesParameters,
  stage: InstallationStage,
  originKind: TaskOriginKind,
): number {
  if (originKind !== 'BASE_CONTRACT') {
    return rules.escrow_hold_bps.by_origin_override[originKind];
  }
  const baseOverride = rules.escrow_hold_bps.by_origin_override.BASE_CONTRACT;
  if (baseOverride !== undefined) {
    return baseOverride;
  }
  return rules.escrow_hold_bps.by_stage[stage];
}
