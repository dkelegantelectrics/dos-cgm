// @invariant [INV-01], [INV-03]
// @contract [CTR-08]
import { z } from 'zod';
import { Bps0To10000Schema, PositiveCentsBigIntSchema } from './codecs.js';

export const EscrowHoldByStageSchema = z.object({
  STAGE_1_BOXES: Bps0To10000Schema,
  STAGE_2_CONTAINMENT: Bps0To10000Schema,
  STAGE_3_CABLING: Bps0To10000Schema,
  STAGE_4_DB_ENCLOSURES: Bps0To10000Schema,
  STAGE_5_SECOND_FIX: Bps0To10000Schema,
  STAGE_6_TESTING_EAC: Bps0To10000Schema,
});

export const EscrowHoldByOriginOverrideSchema = z.object({
  EXTRA_WORK: Bps0To10000Schema,
  CLIENT_RECOVERY: Bps0To10000Schema,
  REWORK: Bps0To10000Schema,
  WARRANTY_DLP: Bps0To10000Schema,
  BASE_CONTRACT: Bps0To10000Schema.optional(),
});

export const EscrowHoldBpsSchema = z.object({
  by_stage: EscrowHoldByStageSchema,
  by_origin_override: EscrowHoldByOriginOverrideSchema,
});

export const TailLengthsMmSchema = z.object({
  db_mm: z.number().int().min(0),
  led_cabinet_mm: z.number().int().min(0),
  box_mm: z.number().int().min(0),
  fixture_mm: z.number().int().min(0),
});

export const WasteFactorsBpsSchema = z.object({
  engineering_length_factor_bps: z.number().int().min(0),
  bom_cable_waste_factor_bps: z.number().int().min(0),
  bom_conduit_waste_factor_bps: z.number().int().min(0),
  coil_length_mm: z.number().int().positive(),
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
  material_markup_bps: z.number().int().min(0).max(50000),
  markup_to_p6_bps: Bps0To10000Schema,
  eng_service_p5_bps: Bps0To10000Schema,
  escrow_hold_bps: EscrowHoldBpsSchema,
  debt_recovery_cap_bps: z.number().int().min(0).max(5000),
  stand_down_burn_gap_bps: z.number().int().positive(),
  stand_down_sync_grace_minutes: z.number().int().positive(),
  zero_defect_nodes: z.number().int().positive(),
  zero_defect_bps: Bps0To10000Schema,
  eop_crew_share_bps: Bps0To10000Schema,
  itr_bonus_target_bps: Bps0To10000Schema,
  verification_cutoff_business_days: z.number().int().min(1).max(5),
  'feature_flag.mentorship_bonus': z.enum(['ON', 'OFF']),

  // Node 1 — Engineering & Quoting (00 §5.1, 01 §9.4, §12.8)
  quote_validity_days: z.number().int().positive(),
  headroom_bps: z.number().int().min(2500).max(10000),
  stair_collector_fill_headroom_bps: z.number().int().min(2500).max(10000),
  tail_lengths_mm: TailLengthsMmSchema,
  waste_factors_bps: WasteFactorsBpsSchema,

  // Node 2 — Field Execution PWA (02 §21.2, §26)
  norms_masking_default: z.boolean(),
  fresh_gallery_window_minutes: z.number().int().positive(),
  handover_inspection_window_minutes: z.number().int().positive(),
  realtime_evidence_sla_minutes: z.number().int().positive(),
  claim_single_block_minutes_tenths: z.number().int().positive(),
  claim_cumulative_window_minutes_tenths: z.number().int().positive(),
  verification_sla_minutes: z.number().int().positive(),
  geofence_radius_default_m: z.number().int().positive(),
  opening_tolerance_diameter_mm: z.number().int().min(0),
  opening_tolerance_z_center_mm: z.number().int().min(0),
  min_client_version: z.string().regex(/^[0-9]+\.[0-9]+\.[0-9]+$/),
  max_offline_hours: z.number().int().positive(),
  benchmark_agreement_ttl_hours: z.number().int().positive(),
  xray_prefetch_days: z.number().int().min(0),
  clock_skew_tolerance_ms: z.number().int().positive(),

  // Node 4 — Procurement & Accounting (04 §5.2, §5.6, §7)
  vat_regimes: VatRegimesSchema,
  price_drift_threshold_bps: z.number().int().positive(),
  roughin_basket_drift_threshold_bps: z.number().int().positive(),

  // Node 5 — HR & Assets (05 §5.3, §8.2, §9.1)
  pip_shift_output_floor_bps: Bps0To10000Schema,
  pip_monthly_output_floor_bps: Bps0To10000Schema,
  apprentice_supervision_max_per_lead: z.number().int().positive(),
  license_expiry_alert_days: z.number().int().positive(),
  calibration_due_alert_days: z.number().int().positive(),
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
