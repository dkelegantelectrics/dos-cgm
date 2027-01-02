// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-04], [CTR-05], [CTR-06], [CTR-07], [CTR-08]
// @contract-role [CTR-01], [CTR-02], [CTR-03], [CTR-04], [CTR-05], [CTR-06], [CTR-07], [CTR-08] schema
import { z } from 'zod';
import {
  computeSnapshotPayloadHash,
  findZeroCentsViolations,
  type ZeroCentsContractId,
} from './canonical.js';
import {
  ApprovalStatusSchema,
  Bps0To10000Schema,
  CancellationStatusSchema,
  CentsBigIntSchema,
  ContractIdSchema,
  CostClassSchema,
  CyVatCodeSchema,
  EmployeeRoleSchema,
  EmployeeTrustLevelSchema,
  InstallationStageSchema,
  NonEmptyStringSchema,
  NonNegativeCentsBigIntSchema,
  NormMaturityStatusSchema,
  PositiveCentsBigIntSchema,
  ProjectStandDownStatusSchema,
  SNAPSHOT_SCHEMA_VERSION_V1,
  SafeIntSchema,
  TaskOriginKindSchema,
  type ContractId,
} from './codecs.js';
import { RulesParametersSchema } from './rules.js';

function withZeroCentsGuard<TSchema extends z.ZodTypeAny>(
  contractId: ZeroCentsContractId,
  schema: TSchema,
): z.ZodType<z.output<TSchema>, z.ZodTypeDef, unknown> {
  return z
    .unknown()
    .superRefine((raw, ctx) => {
      const violations = findZeroCentsViolations(raw);
      if (violations.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `ZERO_CENTS_VIOLATION [${contractId}]: forbidden monetary field(s) ${violations.join(', ')}`,
        });
      }
    })
    .pipe(schema);
}

// @invariant [INV-03]
export function createSnapshotEnvelopeSchema<TPayload extends z.ZodTypeAny>(
  payloadSchema: TPayload,
) {
  return z
    .object({
      snapshot_id: NonEmptyStringSchema,
      organization_id: NonEmptyStringSchema,
      contract_id: ContractIdSchema.optional(),
      snapshot_schema_version: z.literal(SNAPSHOT_SCHEMA_VERSION_V1),
      rules_version_id: NonEmptyStringSchema,
      created_at: NonEmptyStringSchema,
      payload_hash: z.string().regex(/^[0-9a-f]{64}$/),
      supersedes_snapshot_id: z.string().min(1).nullable().optional(),
      payload: payloadSchema,
    })
    .superRefine((env, ctx) => {
      const expected = computeSnapshotPayloadHash(env.payload);
      if (expected !== env.payload_hash) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payload_hash'],
          message: `SNAPSHOT_PAYLOAD_HASH_MISMATCH: expected ${expected}, received ${env.payload_hash}`,
        });
      }
    });
}

export type SnapshotEnvelopeSchema<TPayload extends z.ZodTypeAny> = ReturnType<
  typeof createSnapshotEnvelopeSchema<TPayload>
>;

export interface SnapshotEnvelope<TContract extends ContractId, TPayload> {
  readonly snapshot_id: string;
  readonly organization_id: string;
  readonly contract_id?: TContract | undefined;
  readonly snapshot_schema_version: typeof SNAPSHOT_SCHEMA_VERSION_V1;
  readonly rules_version_id: string;
  readonly payload_hash: string;
  readonly supersedes_snapshot_id?: string | null | undefined;
  readonly payload: TPayload;
  readonly created_at: string;
}

export function buildSnapshotEnvelope<TContract extends ContractId, TPayload>(params: {
  readonly snapshot_id: string;
  readonly organization_id: string;
  readonly contract_id: TContract;
  readonly rules_version_id: string;
  readonly created_at: string;
  readonly payload: TPayload;
  readonly supersedes_snapshot_id?: string | null | undefined;
}): SnapshotEnvelope<TContract, TPayload> {
  return {
    snapshot_id: params.snapshot_id,
    organization_id: params.organization_id,
    contract_id: params.contract_id,
    snapshot_schema_version: SNAPSHOT_SCHEMA_VERSION_V1,
    rules_version_id: params.rules_version_id,
    created_at: params.created_at,
    payload_hash: computeSnapshotPayloadHash(params.payload),
    supersedes_snapshot_id: params.supersedes_snapshot_id ?? null,
    payload: params.payload,
  };
}

// ---------------------------------------------------------------------------
// [CTR-01] Node 1 -> Node 2: task_projection_snapshot (Zero Cents, [INV-04])
// ---------------------------------------------------------------------------

const TaskProjectionCatalogRefSchema = z
  .object({
    sku_code: z.string().min(1).nullable().optional(),
    assembly_id: z.string().min(1).nullable().optional(),
  })
  .refine((ref) => Boolean(ref.sku_code || ref.assembly_id), {
    message: 'catalog_ref must specify sku_code or assembly_id',
  });

const TaskProjectionTaskItemSchema = z.object({
  task_key: NonEmptyStringSchema,
  stage: InstallationStageSchema,
  task_origin_kind: TaskOriginKindSchema,
  norm_maturity_status: NormMaturityStatusSchema,
  room_id: z.string().min(1).nullable(),
  floor_id: z.string().min(1).nullable(),
  catalog_ref: TaskProjectionCatalogRefSchema,
  qty: SafeIntSchema.positive(),
  seeded_norm_minutes_tenths: SafeIntSchema.min(0).optional(),
  required_grade: EmployeeRoleSchema,
  cancellation_status: CancellationStatusSchema,
  z_datum: z.enum(['TOP_OF_BOX_FFL', 'CENTER_AXIS_FFL']).nullable(),
  z_m_mm: SafeIntSchema.nullable(),
  dod_template_key: NonEmptyStringSchema,
  milestone_template_key: z.string().min(1).nullable(),
  conduit_pull_refs: z.array(NonEmptyStringSchema),
  source_ref: z.string().min(1).nullable(),
});

const BuilderWorkOpeningItemSchema = z.object({
  opening_id: NonEmptyStringSchema,
  diameter_mm: SafeIntSchema.positive(),
  z_center_m: SafeIntSchema,
  status: NonEmptyStringSchema,
});

const TaskProjectionPayloadObjectSchema = z.object({
  project_id: NonEmptyStringSchema,
  quote_version_id: NonEmptyStringSchema,
  stand_down_status: ProjectStandDownStatusSchema,
  stages: z.array(InstallationStageSchema),
  tasks: z.array(TaskProjectionTaskItemSchema),
  builder_work_items: z.array(BuilderWorkOpeningItemSchema),
});

// @contract [CTR-01]
// @invariant [INV-03], [INV-04]
export const TaskProjectionSnapshotSchema = withZeroCentsGuard(
  'CTR-01',
  TaskProjectionPayloadObjectSchema,
);
export type TaskProjectionSnapshot = z.infer<typeof TaskProjectionPayloadObjectSchema>;
export const TaskProjectionSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(
  TaskProjectionSnapshotSchema,
);

// ---------------------------------------------------------------------------
// [CTR-02] Node 1 -> Node 3: budget_allocation_snapshot ([INV-01], [INV-08])
// ---------------------------------------------------------------------------

// @invariant [INV-06]
export const NegativeContributionOverrideSchema = z.object({
  approved_by_employee_id: NonEmptyStringSchema,
  actor_role: z.literal('DIRECTOR'),
  status: z.literal('APPROVED'),
  reason: z.string().trim().min(3),
});
export type NegativeContributionOverride = z.infer<typeof NegativeContributionOverrideSchema>;

export const BudgetAllocationLineSchema = z.object({
  line_id: NonEmptyStringSchema,
  cost_class: CostClassSchema,
  stage: InstallationStageSchema.nullable(),
  norm_maturity_status: NormMaturityStatusSchema,
  qty: SafeIntSchema.min(0),
  client_price_cents: NonNegativeCentsBigIntSchema,
  material_purchase_cents: NonNegativeCentsBigIntSchema,
  client_supplied: z.boolean(),
  seeded_norm_minutes_tenths: SafeIntSchema.min(0),
  labor_rate_ref: z.string().min(1).nullable(),
  cancellation_status: CancellationStatusSchema.optional(),
  negative_contribution_override: NegativeContributionOverrideSchema.nullable().optional(),
});
export type BudgetAllocationLine = z.infer<typeof BudgetAllocationLineSchema>;

export const BudgetAdjustmentSchema = z.object({
  kind: z.literal('DIRECTOR_DISCOUNT'),
  amount_cents: NonNegativeCentsBigIntSchema,
  reason: z.string(),
});
export type BudgetAdjustment = z.infer<typeof BudgetAdjustmentSchema>;

// @contract [CTR-02]
// @invariant [INV-01], [INV-03], [INV-08]
export const BudgetAllocationSnapshotSchema = z.object({
  project_id: NonEmptyStringSchema,
  quote_version_id: NonEmptyStringSchema,
  vat_regime: CyVatCodeSchema,
  graph_expected_roughin_cents: NonNegativeCentsBigIntSchema,
  lines: z.array(BudgetAllocationLineSchema),
  adjustments: z.array(BudgetAdjustmentSchema),
});
export type BudgetAllocationSnapshot = z.infer<typeof BudgetAllocationSnapshotSchema>;
export const BudgetAllocationSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(
  BudgetAllocationSnapshotSchema,
);

// ---------------------------------------------------------------------------
// [CTR-03] Node 1 -> Node 4: billing_snapshot ([INV-01], [INV-03])
// ---------------------------------------------------------------------------

export const BillingMilestoneItemSchema = z.object({
  label: NonEmptyStringSchema,
  bps: Bps0To10000Schema,
  trigger: NonEmptyStringSchema,
});

export const BillingInvoiceLineSchema = z.object({
  line_id: NonEmptyStringSchema,
  description: NonEmptyStringSchema,
  qty: SafeIntSchema.min(0),
  unit_price_cents: CentsBigIntSchema,
  tax_rule_code: CyVatCodeSchema,
  vat_bps: Bps0To10000Schema,
  sku_code: z.string().min(1).nullable(),
  cost_class: CostClassSchema,
});

export const EstimationFeeLineSchema = z.object({
  sku_code: z.literal('ESTIMATION_FEE_SKU'),
  amount_cents: NonNegativeCentsBigIntSchema,
});

// @contract [CTR-03]
// @invariant [INV-01], [INV-03]
export const BillingSnapshotSchema = z
  .object({
    project_id: NonEmptyStringSchema,
    customer_id: NonEmptyStringSchema,
    milestones: z.array(BillingMilestoneItemSchema).min(1),
    invoice_lines: z.array(BillingInvoiceLineSchema),
    estimation_fee_line: EstimationFeeLineSchema.nullable().optional(),
  })
  .superRefine((snap, ctx) => {
    let bpsSum = 0;
    for (const m of snap.milestones) {
      bpsSum += m.bps;
    }
    if (bpsSum !== 10000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['milestones'],
        message: `BILLING_MILESTONES_BPS_SUM_MISMATCH: expected 10000, received ${String(bpsSum)}`,
      });
    }
  });
export type BillingSnapshot = z.infer<typeof BillingSnapshotSchema>;
export const BillingSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(BillingSnapshotSchema);

// ---------------------------------------------------------------------------
// [CTR-04] Node 2 -> Node 3: work_acceptance_snapshot (Zero Cents, [INV-04])
// ---------------------------------------------------------------------------

export const CrewSplitItemSchema = z.object({
  employee_id: NonEmptyStringSchema,
  share_bps: SafeIntSchema.positive().max(10000),
});

export const AcceptedTaskItemSchema = z
  .object({
    task_id: NonEmptyStringSchema,
    stage: InstallationStageSchema.optional(),
    task_origin_kind: TaskOriginKindSchema,
    norm_maturity_status: NormMaturityStatusSchema,
    qa_verdict: NonEmptyStringSchema,
    accepted_norm_minutes_tenths: SafeIntSchema.min(0),
    crew_splits: z.array(CrewSplitItemSchema),
    escrow_gate_status: NonEmptyStringSchema,
    pre_cover_verified_at: z.string().min(1).nullable(),
    milestone_passed_at: z.string().min(1).nullable(),
  })
  .superRefine((item, ctx) => {
    if (item.crew_splits.length === 0) {
      return;
    }
    const seenEmployees = new Set<string>();
    let shareSum = 0;
    for (const split of item.crew_splits) {
      if (seenEmployees.has(split.employee_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['crew_splits'],
          message: `DUPLICATE_CREW_SPLIT_EMPLOYEE: duplicate employee_id '${split.employee_id}' on task '${item.task_id}'`,
        });
      }
      seenEmployees.add(split.employee_id);
      shareSum += split.share_bps;
    }
    if (shareSum !== 10000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['crew_splits'],
        message: `CREW_SPLIT_SUM_MISMATCH: expected 10000, received ${String(shareSum)} on task '${item.task_id}'`,
      });
    }
  });

export const ReworkAcceptanceItemSchema = z.object({
  rework_id: NonEmptyStringSchema,
  queue: z.enum(['SELF_REWORK', 'REWORK_ASSIGNEE']),
  fault_employee_id: z.string().min(1).nullable(),
  assignee_employee_id: NonEmptyStringSchema,
  w_rework_minutes_tenths: SafeIntSchema.min(0),
  cause_code: NonEmptyStringSchema,
  failed_checklist_item: z.string().min(1).nullable(),
});

export const WorkedHoursItemSchema = z.object({
  employee_id: NonEmptyStringSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  norm_maturity_status: NormMaturityStatusSchema,
  task_origin_kind: TaskOriginKindSchema,
  worked_minutes: SafeIntSchema.min(0),
});

export const HandoverPactItemSchema = z.object({
  pact_id: NonEmptyStringSchema,
  task_id: NonEmptyStringSchema,
  outgoing_employee_id: NonEmptyStringSchema,
  incoming_employee_id: NonEmptyStringSchema,
  handover_mode: z.enum(['TRUST_FAST_TRACK', 'INCOMING_INSPECTION_WINDOW']),
});

export const EscapedQaDefectItemSchema = z.object({
  task_id: NonEmptyStringSchema,
  approved_by: NonEmptyStringSchema,
  detected_stage: InstallationStageSchema,
});

export const BenchmarkSessionItemSchema = z.object({
  session_id: NonEmptyStringSchema,
  task_key: NonEmptyStringSchema,
  benchmark_norm_minutes_tenths: SafeIntSchema.positive(),
});

const WorkAcceptancePayloadObjectSchema = z.object({
  project_id: NonEmptyStringSchema,
  origin_project_id: z.string().min(1).nullable().optional(),
  period_key: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  accepted: z.array(AcceptedTaskItemSchema),
  rework: z.array(ReworkAcceptanceItemSchema),
  worked_hours: z.array(WorkedHoursItemSchema),
  handover_pacts: z.array(HandoverPactItemSchema),
  escaped_qa_defects: z.array(EscapedQaDefectItemSchema),
  benchmark_sessions: z.array(BenchmarkSessionItemSchema),
});

// @contract [CTR-04]
// @invariant [INV-03], [INV-04], [INV-05]
export const WorkAcceptanceSnapshotSchema = withZeroCentsGuard(
  'CTR-04',
  WorkAcceptancePayloadObjectSchema,
);
export type WorkAcceptanceSnapshot = z.infer<typeof WorkAcceptancePayloadObjectSchema>;
export const WorkAcceptanceSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(
  WorkAcceptanceSnapshotSchema,
);

// ---------------------------------------------------------------------------
// [CTR-05] Node 2 -> Node 1: field_change_snapshot (Zero Cents, [INV-04])
// ---------------------------------------------------------------------------

const FieldChangePayloadObjectSchema = z.object({
  project_id: NonEmptyStringSchema,
  extra_work: z.array(
    z.object({
      vo_id: NonEmptyStringSchema,
      source_ref: NonEmptyStringSchema,
      approved_at: z.string().min(1).nullable(),
      est_norm_minutes_tenths: SafeIntSchema.min(0),
    }),
  ),
  claim_candidates: z.array(
    z.object({
      candidate_id: NonEmptyStringSchema,
      claim_kind: z.enum(['VARIATION_ORDER', 'EXTENSION_OF_TIME', 'COMBINED_VO_EOT']),
      accumulated_minutes_tenths: SafeIntSchema.min(0),
      evidence_sla_met: z.boolean(),
    }),
  ),
  spec_changes: z.array(
    z.object({
      alert_id: NonEmptyStringSchema,
      acknowledged_at: z.string().min(1).nullable(),
    }),
  ),
  uncommunicated_changes: z.array(
    z.object({
      rework_id: NonEmptyStringSchema,
    }),
  ),
  builder_hole_ready: z.array(
    z.object({
      opening_id: NonEmptyStringSchema,
      verified_at: NonEmptyStringSchema,
    }),
  ),
  client_recovery: z.array(
    z.object({
      defect_id: NonEmptyStringSchema,
      photo_ref: NonEmptyStringSchema,
      norm_minutes_tenths: SafeIntSchema.min(0),
    }),
  ),
  calendar_shift_approvals: z.array(
    z.object({
      approval_id: NonEmptyStringSchema,
      status: ApprovalStatusSchema,
    }),
  ),
  as_built: z.array(
    z.object({
      room_id: NonEmptyStringSchema,
      media_ref: NonEmptyStringSchema,
    }),
  ),
  field_progress: z.object({
    first_task_started_at: z.string().min(1).nullable(),
    min_active_device_last_sync_at: z.string().min(1).nullable(),
  }),
});

// @contract [CTR-05]
// @invariant [INV-03], [INV-04], [INV-06]
export const FieldChangeSnapshotSchema = withZeroCentsGuard(
  'CTR-05',
  FieldChangePayloadObjectSchema,
);
export type FieldChangeSnapshot = z.infer<typeof FieldChangePayloadObjectSchema>;
export const FieldChangeSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(
  FieldChangeSnapshotSchema,
);

// ---------------------------------------------------------------------------
// [CTR-06] Node 4 <-> Node 3: financial_journal_snapshot ([INV-01], [INV-03])
// ---------------------------------------------------------------------------

export const FinancialPurchaseItemSchema = z
  .object({
    allocation_id: NonEmptyStringSchema,
    kind: z.enum(['PROJECT_MATERIAL', 'COMPANY_EXPENSE', 'WARRANTY_DLP']),
    project_id: z.string().min(1).nullable(),
    origin_project_id: z.string().min(1).nullable().optional(),
    is_roughin_basket: z.boolean(),
    amount_cents: CentsBigIntSchema,
    vat_code: CyVatCodeSchema.nullable(),
  })
  .superRefine((item, ctx) => {
    const hasProject = item.project_id !== null;
    const hasOrigin =
      item.origin_project_id !== undefined && item.origin_project_id !== null;

    if (item.kind === 'PROJECT_MATERIAL') {
      if (!hasProject || hasOrigin) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `PURCHASE_TARGET_EXCLUSIVITY_VIOLATION: PROJECT_MATERIAL '${item.allocation_id}' requires project_id and forbids origin_project_id`,
        });
      }
    } else if (item.kind === 'COMPANY_EXPENSE') {
      if (hasProject || hasOrigin || item.is_roughin_basket) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `PURCHASE_TARGET_EXCLUSIVITY_VIOLATION: COMPANY_EXPENSE '${item.allocation_id}' forbids project_id, origin_project_id, and is_roughin_basket`,
        });
      }
    } else {
      // WARRANTY_DLP
      if (hasProject || !hasOrigin || item.is_roughin_basket) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `PURCHASE_TARGET_EXCLUSIVITY_VIOLATION: WARRANTY_DLP '${item.allocation_id}' requires origin_project_id and forbids project_id and is_roughin_basket`,
        });
      }
    }
  });

export const FinancialPriceDriftItemSchema = z.object({
  sku_code: NonEmptyStringSchema,
  price_drift_bps: SafeIntSchema,
});

export const FinancialRoughinBasketItemSchema = z.object({
  project_id: NonEmptyStringSchema,
  comparator_project_id: z.string().min(1).nullable(),
  roughin_basket_ratio_bps: SafeIntSchema.min(0),
});

export const PayrollJournalItemSchema = z
  .object({
    payroll_run_id: NonEmptyStringSchema,
    employee_id: NonEmptyStringSchema,
    guaranteed_hourly_pay_cents: NonNegativeCentsBigIntSchema,
    net_approved_period_bonus_cents: NonNegativeCentsBigIntSchema,
    gross_cents: NonNegativeCentsBigIntSchema,
    employer_burden_cents: NonNegativeCentsBigIntSchema,
  })
  .superRefine((row, ctx) => {
    if (
      row.guaranteed_hourly_pay_cents + row.net_approved_period_bonus_cents !==
      row.gross_cents
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gross_cents'],
        message: `PAYROLL_JOURNAL_GROSS_MISMATCH: guaranteed + bonus !== gross_cents for employee '${row.employee_id}'`,
      });
    }
  });

// @contract [CTR-06]
// @invariant [INV-01], [INV-03]
export const FinancialJournalSnapshotSchema = z.object({
  period_key: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  purchases: z.array(FinancialPurchaseItemSchema),
  price_drift: z.array(FinancialPriceDriftItemSchema),
  roughin_baskets: z.array(FinancialRoughinBasketItemSchema),
  payroll_journal: z.array(PayrollJournalItemSchema),
});
export type FinancialJournalSnapshot = z.infer<typeof FinancialJournalSnapshotSchema>;
export const FinancialJournalSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(
  FinancialJournalSnapshotSchema,
);

// ---------------------------------------------------------------------------
// [CTR-07] Node 5 -> Nodes 1..4: workforce_snapshot ([INV-02], [INV-04])
// ---------------------------------------------------------------------------

export const PayModeSchema = z.enum([
  'PIECEWORK_WITH_BASE_FLOOR',
  'HOURLY_PLUS_QUALITY_BONUS',
  'MANAGEMENT_FIXED',
]);
export type PayMode = z.infer<typeof PayModeSchema>;

export const WorkforceCompProfileRefSchema = z
  .object({
    pay_mode: PayModeSchema,
    base_daily_rate_cents: PositiveCentsBigIntSchema.nullable().optional(),
    hourly_rate_cents: PositiveCentsBigIntSchema.nullable().optional(),
    monthly_fixed_cents: PositiveCentsBigIntSchema.nullable().optional(),
    itr_quality_bonus_cap_bps: Bps0To10000Schema.nullable().optional(),
  })
  .superRefine((cp, ctx) => {
    const hasDaily =
      cp.base_daily_rate_cents !== undefined && cp.base_daily_rate_cents !== null;
    const hasHourly =
      cp.hourly_rate_cents !== undefined && cp.hourly_rate_cents !== null;
    const hasMonthly =
      cp.monthly_fixed_cents !== undefined && cp.monthly_fixed_cents !== null;
    const hasItrCap =
      cp.itr_quality_bonus_cap_bps !== undefined &&
      cp.itr_quality_bonus_cap_bps !== null;

    if (cp.pay_mode === 'PIECEWORK_WITH_BASE_FLOOR') {
      if (!hasDaily || hasHourly || hasMonthly || hasItrCap) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'COMP_PROFILE_SHAPE_MISMATCH: PIECEWORK_WITH_BASE_FLOOR requires positive base_daily_rate_cents only',
        });
      }
    } else if (cp.pay_mode === 'HOURLY_PLUS_QUALITY_BONUS') {
      if (!hasHourly || hasDaily || hasMonthly) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'COMP_PROFILE_SHAPE_MISMATCH: HOURLY_PLUS_QUALITY_BONUS requires positive hourly_rate_cents only',
        });
      }
    } else {
      // MANAGEMENT_FIXED
      if (!hasMonthly || hasDaily || hasHourly || hasItrCap) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'COMP_PROFILE_SHAPE_MISMATCH: MANAGEMENT_FIXED requires positive monthly_fixed_cents only',
        });
      }
    }
  });
export type WorkforceCompProfileRef = z.infer<typeof WorkforceCompProfileRefSchema>;

export const WorkforceEmployeeItemSchema = z.object({
  employee_id: NonEmptyStringSchema,
  role: EmployeeRoleSchema,
  grade: EmployeeRoleSchema,
  trust_level: EmployeeTrustLevelSchema,
  employment_status: NonEmptyStringSchema,
  terminated_on: z.string().min(1).nullable(),
  paired_lead_id: z.string().min(1).nullable(),
  stage_admission: z.array(InstallationStageSchema),
  licenses: z.array(NonEmptyStringSchema),
  access_revoked_before: z.string().min(1).nullable(),
  comp_profile_ref: WorkforceCompProfileRefSchema.nullable().optional(),
});
export type WorkforceEmployeeItem = z.infer<typeof WorkforceEmployeeItemSchema>;

export const WorkforceInstrumentItemSchema = z.object({
  instrument_id: NonEmptyStringSchema,
  instrument_status: NonEmptyStringSchema,
  calibration_required: z.boolean(),
  calibration_due_date: z.string().min(1).nullable(),
});

// @contract [CTR-07]
// @invariant [INV-02], [INV-04]
export const WorkforceSnapshotSchema = z.object({
  employees: z.array(WorkforceEmployeeItemSchema),
  instruments: z.array(WorkforceInstrumentItemSchema),
});
export type WorkforceSnapshot = z.infer<typeof WorkforceSnapshotSchema>;
export const WorkforceSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(
  WorkforceSnapshotSchema,
);

export interface EngineeringCompProfileRef {
  readonly pay_mode: PayMode;
}

export interface EngineeringWorkforceEmployeeItem
  extends Omit<WorkforceEmployeeItem, 'comp_profile_ref'> {
  readonly comp_profile_ref?: EngineeringCompProfileRef | null | undefined;
}

export interface EngineeringWorkforceSnapshot {
  readonly employees: readonly EngineeringWorkforceEmployeeItem[];
  readonly instruments: WorkforceSnapshot['instruments'];
}

/**
 * Strips all `*_cents` fields from `comp_profile_ref` before projecting `[CTR-07]`
 * into Nodes 1, 2, or 4 (`[INV-04]` financial isolation).
 */
// @contract [CTR-07]
// @invariant [INV-04]
export function stripWorkforceCompForEngineering(
  snapshot: WorkforceSnapshot,
): EngineeringWorkforceSnapshot {
  return {
    employees: snapshot.employees.map((emp) => {
      const { comp_profile_ref, ...rest } = emp;
      if (comp_profile_ref === undefined) {
        return { ...rest };
      }
      if (comp_profile_ref === null) {
        return { ...rest, comp_profile_ref: null };
      }
      return {
        ...rest,
        comp_profile_ref: {
          pay_mode: comp_profile_ref.pay_mode,
        },
      };
    }),
    instruments: snapshot.instruments.map((inst) => ({ ...inst })),
  };
}

// ---------------------------------------------------------------------------
// [CTR-08] Rules Engine -> Nodes 1..5: rules_snapshot ([INV-01], [INV-03])
// ---------------------------------------------------------------------------

// @contract [CTR-08]
// @invariant [INV-01], [INV-03]
export const RulesSnapshotSchema = RulesParametersSchema.extend({
  rules_version_id: NonEmptyStringSchema,
});
export type RulesSnapshot = z.infer<typeof RulesSnapshotSchema>;
export const RulesSnapshotEnvelopeSchema = createSnapshotEnvelopeSchema(RulesSnapshotSchema);
