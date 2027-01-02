// @invariant [INV-01], [INV-03], [INV-06]
// @contract [CTR-08]
import type {
  ApprovalStatus,
  EmployeeRole,
  InstallationStage,
  RulesParameters,
  TaskOriginKind,
} from '@dos-cgm/snapshots';

export {
  BillingMilestonesBpsSchema,
  REQUIRED_RULES_PARAMETER_KEYS,
  RulesParameterMissingError,
  RulesParametersSchema,
  RulesSnapshotEnvelopeSchema,
  RulesSnapshotSchema,
  SolverThresholdsSchema,
  parseRulesParameters,
  type RulesParameters,
  type RulesSnapshot,
} from '@dos-cgm/snapshots';

export interface DirectorApprovalMeta {
  readonly status: ApprovalStatus;
  readonly actorRole: EmployeeRole;
  readonly reason: string;
}

/**
 * Centralized Human-in-the-Loop validator (`[INV-06]`):
 * Rejects omitted metadata, non-`APPROVED` status, non-`DIRECTOR` actorRole, or `reason` shorter than 3 trimmed characters.
 */
// @invariant [INV-06]
export function assertDirectorApproval(
  approval: DirectorApprovalMeta | undefined,
  context: string,
): string {
  if (
    approval === undefined ||
    approval.status !== 'APPROVED' ||
    approval.actorRole !== 'DIRECTOR' ||
    typeof approval.reason !== 'string' ||
    approval.reason.trim().length < 3
  ) {
    throw new Error(`DIRECTOR_APPROVAL_REQUIRED: ${context}`);
  }
  return approval.reason.trim();
}

export function resolveDirectorApprovalMeta(params: {
  readonly directorApproval?: DirectorApprovalMeta | undefined;
  readonly status?: ApprovalStatus | undefined;
  readonly actorRole?: EmployeeRole | undefined;
  readonly reason?: string | null | undefined;
  readonly approvedFlag?: boolean | undefined;
}): DirectorApprovalMeta | undefined {
  if (params.approvedFlag === false) {
    return undefined;
  }
  if (params.directorApproval !== undefined) {
    return params.directorApproval;
  }
  if (
    params.status === undefined ||
    params.actorRole === undefined ||
    typeof params.reason !== 'string'
  ) {
    return undefined;
  }
  return {
    status: params.status,
    actorRole: params.actorRole,
    reason: params.reason,
  };
}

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
