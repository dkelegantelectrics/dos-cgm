// @invariant [INV-01], [INV-03]
// @contract [CTR-08]
import { z } from 'zod';
import {
  Bps0To10000Schema,
  PositiveCentsBigIntSchema,
  SafeIntSchema,
} from './codecs.js';

export const EscrowHoldByStageSchema = z.object({
  STAGE_1_BOXES: Bps0To10000Schema,
  STAGE_2_CONTAINMENT: Bps0To10000Schema,
  STAGE_3_CABLING: Bps0To10000Schema,
  STAGE_4_DB_ENCLOSURES: Bps0To10000Schema,
  STAGE_5_SECOND_FIX: Bps0To10000Schema,
  STAGE_6_TESTING_EAC: Bps0To10000Schema,
});

export const EscrowHoldByOriginOverrideSchema = z.object({
  EXTRA_WORK: z.literal(0),
  CLIENT_RECOVERY: z.literal(0),
  REWORK: z.literal(0),
  WARRANTY_DLP: z.literal(0),
  BASE_CONTRACT: Bps0To10000Schema.optional(),
});

export const EscrowHoldBpsSchema = z.object({
  by_stage: EscrowHoldByStageSchema,
  by_origin_override: EscrowHoldByOriginOverrideSchema,
});

export const TailLengthsMmSchema = z.object({
  db_mm: SafeIntSchema.min(0),
  led_cabinet_mm: SafeIntSchema.min(0),
  box_mm: SafeIntSchema.min(0),
  fixture_mm: SafeIntSchema.min(0),
});

export const WasteFactorsBpsSchema = z.object({
  engineering_length_factor_bps: SafeIntSchema.min(10000).max(50000),
  bom_cable_waste_factor_bps: SafeIntSchema.min(10000).max(50000),
  bom_conduit_waste_factor_bps: SafeIntSchema.min(10000).max(50000),
  coil_length_mm: SafeIntSchema.positive(),
});

export const SolverThresholdsSchema = z.object({
  phase_imbalance_limit_bps: SafeIntSchema.min(0).max(10000),
  tray_underutilized_bps: SafeIntSchema.min(0).max(10000),
  tray_fill_limit_bps: SafeIntSchema.min(1).max(10000),
  long_run_mm: SafeIntSchema.positive(),
  enclosure_spare_bps: SafeIntSchema.min(0).max(10000),
  enclosure_dissipation_limit_mw: SafeIntSchema.positive(),
});

export const BillingMilestonesBpsSchema = z
  .tuple([
    SafeIntSchema.positive().max(10000),
    SafeIntSchema.positive().max(10000),
    SafeIntSchema.positive().max(10000),
  ])
  .superRefine(([m1, m2, m3], ctx) => {
    const sum = m1 + m2 + m3;
    if (sum !== 10000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `BILLING_MILESTONES_BPS_SUM_MISMATCH: expected 10000, received ${String(sum)}`,
      });
    }
  });

export const VatRegimesSchema = z.object({
  ART_11B_REVERSE_CHARGE: Bps0To10000Schema,
  STANDARD_CY_19: Bps0To10000Schema,
  REDUCED_CY_5: Bps0To10000Schema,
});

/**
 * Unified Anti-Anchoring Rules Registry (ARCH-001, [CTR-08], 03 §8 Rule G):
 * Covers mandatory parameters across Nodes 1..5 with strictly zero fallback rates or thresholds.
 */
// @contract [CTR-08]
// @invariant [INV-01]
export const RulesParametersSchema = z.object({
  // Node 3 — Motivation & 7-Pocket Ledger (03 §2.3, §8)
  standard_hour_rate_cents: PositiveCentsBigIntSchema,
  bwp_share_of_norm_bps: Bps0To10000Schema,
  motivation_share_of_norm_bps: Bps0To10000Schema,
  buffer_bps: Bps0To10000Schema,
  supervision_bps: Bps0To10000Schema,
  employer_burden_bps: Bps0To10000Schema,
  overhead_to_p6_bps: Bps0To10000Schema,
  material_markup_bps: SafeIntSchema.min(0).max(50000),
  markup_to_p6_bps: Bps0To10000Schema,
  eng_service_p5_bps: Bps0To10000Schema,
  escrow_hold_bps: EscrowHoldBpsSchema,
  debt_recovery_cap_bps: SafeIntSchema.min(0).max(5000),
  stand_down_burn_gap_bps: SafeIntSchema.positive(),
  stand_down_sync_grace_minutes: SafeIntSchema.positive(),
  zero_defect_nodes: SafeIntSchema.positive(),
  zero_defect_bps: Bps0To10000Schema,
  eop_crew_share_bps: Bps0To10000Schema,
  itr_bonus_target_bps: Bps0To10000Schema,
  verification_cutoff_business_days: SafeIntSchema.min(1).max(5),
  'feature_flag.mentorship_bonus': z.enum(['ON', 'OFF']),

  // Node 1 — Engineering & Quoting (00 §5.1, 01 §9.4, §12.8)
  quote_validity_days: SafeIntSchema.positive(),
  headroom_bps: SafeIntSchema.min(2500).max(10000),
  stair_collector_fill_headroom_bps: SafeIntSchema.min(2500).max(10000),
  tail_lengths_mm: TailLengthsMmSchema,
  waste_factors_bps: WasteFactorsBpsSchema,
  solver_thresholds: SolverThresholdsSchema,

  // Node 2 — Field Execution PWA (02 §21.2, §26)
  norms_masking_default: z.boolean(),
  fresh_gallery_window_minutes: SafeIntSchema.positive(),
  handover_inspection_window_minutes: SafeIntSchema.positive(),
  realtime_evidence_sla_minutes: SafeIntSchema.positive(),
  claim_single_block_minutes_tenths: SafeIntSchema.positive(),
  claim_cumulative_window_minutes_tenths: SafeIntSchema.positive(),
  verification_sla_minutes: SafeIntSchema.positive(),
  geofence_radius_default_m: SafeIntSchema.positive(),
  opening_tolerance_diameter_mm: SafeIntSchema.min(0),
  opening_tolerance_z_center_mm: SafeIntSchema.min(0),
  min_client_version: z.string().regex(/^[0-9]+\.[0-9]+\.[0-9]+$/),
  max_offline_hours: SafeIntSchema.positive(),
  benchmark_agreement_ttl_hours: SafeIntSchema.positive(),
  xray_prefetch_days: SafeIntSchema.min(0),
  clock_skew_tolerance_ms: SafeIntSchema.positive(),

  // Node 4 — Procurement & Accounting (04 §5.2, §5.6, §7, §8)
  vat_regimes: VatRegimesSchema,
  billing_milestones_bps: BillingMilestonesBpsSchema,
  price_drift_threshold_bps: SafeIntSchema.positive(),
  roughin_basket_drift_threshold_bps: SafeIntSchema.positive(),

  // Node 5 — HR & Assets (05 §5.3, §8.2, §9.1)
  pip_shift_output_floor_bps: Bps0To10000Schema,
  pip_monthly_output_floor_bps: Bps0To10000Schema,
  apprentice_supervision_max_per_lead: SafeIntSchema.positive(),
  license_expiry_alert_days: SafeIntSchema.positive(),
  calibration_due_alert_days: SafeIntSchema.positive(),
});

export type RulesParameters = z.infer<typeof RulesParametersSchema>;

export const REQUIRED_RULES_PARAMETER_KEYS = Object.freeze(
  Object.keys(RulesParametersSchema.shape) as ReadonlyArray<keyof RulesParameters>,
);

export class RulesParameterMissingError extends Error {
  readonly missingPaths: readonly string[];

  constructor(paths: readonly string[]) {
    const normalized = [...new Set(paths.map((p) => (p.length > 0 ? p : '<root>')))];
    super(`RULES_PARAMETER_MISSING: ${normalized.join(', ')}`);
    this.name = 'RulesParameterMissingError';
    this.missingPaths = normalized;
  }
}

// @contract [CTR-08]
// @invariant [INV-01]
export function parseRulesParameters(raw: unknown): RulesParameters {
  const parsed = RulesParametersSchema.safeParse(raw);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.map(String).join('.'));
    throw new RulesParameterMissingError(paths);
  }
  return parsed.data;
}
