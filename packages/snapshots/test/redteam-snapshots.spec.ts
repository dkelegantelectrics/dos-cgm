// @invariant [INV-01], [INV-02], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-04], [CTR-05], [CTR-06], [CTR-07], [CTR-08]
import { describe, expect, it } from 'vitest';
import {
  BillingSnapshotSchema,
  Bps0To10000Schema,
  BudgetAllocationSnapshotEnvelopeSchema,
  BudgetAllocationSnapshotSchema,
  CentsBigIntSchema,
  FieldChangeSnapshotSchema,
  FinancialJournalSnapshotSchema,
  REQUIRED_RULES_PARAMETER_KEYS,
  RulesParameterMissingError,
  TaskProjectionSnapshotEnvelopeSchema,
  TaskProjectionSnapshotSchema,
  WorkAcceptanceSnapshotSchema,
  WorkforceSnapshotSchema,
  buildSnapshotEnvelope,
  findZeroCentsViolations,
  parseRulesParameters,
  stripWorkforceCompForEngineering,
} from '@dos-cgm/snapshots';

function createValidRawRules50(): Record<string, unknown> {
  return {
    // Node 3
    standard_hour_rate_cents: 2000,
    bwp_share_of_norm_bps: 7500,
    motivation_share_of_norm_bps: 2600,
    buffer_bps: 1000,
    supervision_bps: 500,
    employer_burden_bps: 3000,
    overhead_to_p6_bps: 4000,
    material_markup_bps: 1000,
    markup_to_p6_bps: 4000,
    eng_service_p5_bps: 3500,
    escrow_hold_bps: {
      by_stage: {
        STAGE_1_BOXES: 10000,
        STAGE_2_CONTAINMENT: 5000,
        STAGE_3_CABLING: 5000,
        STAGE_4_DB_ENCLOSURES: 10000,
        STAGE_5_SECOND_FIX: 2500,
        STAGE_6_TESTING_EAC: 10000,
      },
      by_origin_override: {
        EXTRA_WORK: 0,
        CLIENT_RECOVERY: 0,
        REWORK: 0,
        WARRANTY_DLP: 0,
      },
    },
    debt_recovery_cap_bps: 5000,
    stand_down_burn_gap_bps: 1500,
    stand_down_sync_grace_minutes: 60,
    zero_defect_nodes: 10,
    zero_defect_bps: 500,
    eop_crew_share_bps: 5000,
    itr_bonus_target_bps: 1500,
    verification_cutoff_business_days: 2,
    'feature_flag.mentorship_bonus': 'OFF',

    // Node 1
    quote_validity_days: 30,
    headroom_bps: 2500,
    stair_collector_fill_headroom_bps: 2500,
    tail_lengths_mm: {
      db_mm: 1200,
      led_cabinet_mm: 800,
      box_mm: 200,
      fixture_mm: 300,
    },
    waste_factors_bps: {
      engineering_length_factor_bps: 10500,
      bom_cable_waste_factor_bps: 10800,
      bom_conduit_waste_factor_bps: 10500,
      coil_length_mm: 100000,
    },
    solver_thresholds: {
      phase_imbalance_limit_bps: 1500,
      tray_underutilized_bps: 1500,
      tray_fill_limit_bps: 5000,
      long_run_mm: 25000,
      enclosure_spare_bps: 2000,
      enclosure_dissipation_limit_mw: 45000,
    },

    // Node 2
    norms_masking_default: true,
    fresh_gallery_window_minutes: 15,
    handover_inspection_window_minutes: 30,
    realtime_evidence_sla_minutes: 30,
    claim_single_block_minutes_tenths: 300,
    claim_cumulative_window_minutes_tenths: 600,
    verification_sla_minutes: 240,
    geofence_radius_default_m: 150,
    opening_tolerance_diameter_mm: 10,
    opening_tolerance_z_center_mm: 15,
    min_client_version: '1.0.0',
    max_offline_hours: 72,
    benchmark_agreement_ttl_hours: 48,
    xray_prefetch_days: 14,
    clock_skew_tolerance_ms: 300000,

    // Node 4
    vat_regimes: {
      ART_11B_REVERSE_CHARGE: 0,
      STANDARD_CY_19: 1900,
      REDUCED_CY_5: 500,
    },
    billing_milestones_bps: [4000, 4000, 2000],
    price_drift_threshold_bps: 500,
    roughin_basket_drift_threshold_bps: 1000,

    // Node 5
    pip_shift_output_floor_bps: 7000,
    pip_monthly_output_floor_bps: 7000,
    apprentice_supervision_max_per_lead: 2,
    license_expiry_alert_days: 30,
    calibration_due_alert_days: 30,
  };
}

describe('Red-Team Stage 1D-P3 Snapshot & Rules Regressions (RT-S1-012, 029, 031, 035)', () => {
  it('RT-S1-012a & RT-S1-035a: rejects unsafe integers (> MAX_SAFE_INTEGER) and "-0" / leading-zero / "+100" / -0 cent encodings', () => {
    const unsafeInt = Number.MAX_SAFE_INTEGER + 1; // 9007199254740992

    expect(() =>
      parseRulesParameters({
        ...createValidRawRules50(),
        quote_validity_days: unsafeInt,
      }),
    ).toThrow(RulesParameterMissingError);

    expect(() => Bps0To10000Schema.parse(unsafeInt)).toThrow();

    expect(CentsBigIntSchema.parse('0')).toBe(0n);
    expect(CentsBigIntSchema.parse(0)).toBe(0n);
    expect(CentsBigIntSchema.parse('-450')).toBe(-450n);
    expect(CentsBigIntSchema.parse(135000n)).toBe(135000n);

    for (const invalidCents of ['-0', '00100', '+100', '00', -0, unsafeInt]) {
      expect(() => CentsBigIntSchema.parse(invalidCents)).toThrow();
    }
  });

  it('RT-S1-012b: verifies cryptographic payload_hash inside SnapshotEnvelopeSchema ([INV-03])', () => {
    const ctr02 = BudgetAllocationSnapshotSchema.parse({
      project_id: 'PRJ-HASH-1',
      quote_version_id: 'QV-HASH-1',
      vat_regime: 'REDUCED_CY_5',
      graph_expected_roughin_cents: 100000n,
      lines: [
        {
          line_id: 'L-1',
          cost_class: 'FIELD_LABOR',
          stage: 'STAGE_3_CABLING',
          norm_maturity_status: 'LIVE_VALIDATED',
          qty: 10,
          client_price_cents: 135000n,
          material_purchase_cents: 0n,
          client_supplied: false,
          seeded_norm_minutes_tenths: 18000,
          labor_rate_ref: 'STD_LABOR',
        },
      ],
      adjustments: [],
    });

    const validEnv = buildSnapshotEnvelope({
      snapshot_id: 'SNP-01',
      organization_id: 'ORG-01',
      contract_id: 'CTR-02',
      rules_version_id: 'RV-01',
      created_at: '2026-10-01T08:00:00Z',
      payload: ctr02,
    });
    expect(BudgetAllocationSnapshotEnvelopeSchema.parse(validEnv).payload_hash).toBe(
      validEnv.payload_hash,
    );

    const tamperedPayloadEnv = {
      ...validEnv,
      payload: {
        ...validEnv.payload,
        lines: [
          {
            ...validEnv.payload.lines[0]!,
            client_price_cents: 999999n,
          },
        ],
      },
    };
    expect(() =>
      BudgetAllocationSnapshotEnvelopeSchema.parse(tamperedPayloadEnv),
    ).toThrow(/SNAPSHOT_PAYLOAD_HASH_MISMATCH/);

    const forgedCtr01Env = {
      snapshot_id: 'SNP-02',
      organization_id: 'ORG-01',
      contract_id: 'CTR-01' as const,
      snapshot_schema_version: 1 as const,
      rules_version_id: 'RV-01',
      created_at: '2026-10-01T08:00:00Z',
      payload_hash: '0'.repeat(64),
      payload: {
        project_id: 'PRJ-1',
        quote_version_id: 'QV-1',
        stand_down_status: 'NORMAL_OPS' as const,
        stages: ['STAGE_1_BOXES' as const],
        tasks: [],
        builder_work_items: [],
      },
    };
    expect(() => TaskProjectionSnapshotEnvelopeSchema.parse(forgedCtr01Env)).toThrow(
      /SNAPSHOT_PAYLOAD_HASH_MISMATCH/,
    );
  });

  it('RT-S1-012c: aligns [CTR-07] PayModeSchema to MANAGEMENT_FIXED and enforces positive exclusive compensation rates', () => {
    const validDirectorRoster = WorkforceSnapshotSchema.parse({
      employees: [
        {
          employee_id: 'EMP_DIR_1',
          role: 'DIRECTOR',
          grade: 'DIRECTOR',
          trust_level: 'HIGH_TRUST_BENCHMARK',
          employment_status: 'ACTIVE',
          terminated_on: null,
          paired_lead_id: null,
          stage_admission: [],
          licenses: ['ETEK_REG'],
          access_revoked_before: null,
          comp_profile_ref: {
            pay_mode: 'MANAGEMENT_FIXED',
            monthly_fixed_cents: 450000n,
          },
        },
      ],
      instruments: [],
    });
    expect(validDirectorRoster.employees[0]?.comp_profile_ref?.pay_mode).toBe(
      'MANAGEMENT_FIXED',
    );
    const stripped = stripWorkforceCompForEngineering(validDirectorRoster);
    expect(stripped.employees[0]?.comp_profile_ref).toEqual({
      pay_mode: 'MANAGEMENT_FIXED',
    });
    expect(findZeroCentsViolations(stripped)).toEqual([]);

    // Legacy MONTHLY_FIXED must fail
    expect(() =>
      WorkforceSnapshotSchema.parse({
        employees: [
          {
            ...validDirectorRoster.employees[0]!,
            comp_profile_ref: {
              pay_mode: 'MONTHLY_FIXED',
              monthly_fixed_cents: 450000n,
            },
          },
        ],
        instruments: [],
      }),
    ).toThrow();

    // 0n rates and mixed comp_profile_ref shapes must fail
    for (const badComp of [
      { pay_mode: 'PIECEWORK_WITH_BASE_FLOOR', base_daily_rate_cents: 0n },
      { pay_mode: 'HOURLY_PLUS_QUALITY_BONUS', hourly_rate_cents: 0n },
      { pay_mode: 'MANAGEMENT_FIXED', monthly_fixed_cents: 0n },
      {
        pay_mode: 'PIECEWORK_WITH_BASE_FLOOR',
        base_daily_rate_cents: 10000n,
        hourly_rate_cents: 1500n,
      },
      {
        pay_mode: 'MANAGEMENT_FIXED',
        base_daily_rate_cents: 10000n,
      },
    ]) {
      expect(() =>
        WorkforceSnapshotSchema.parse({
          employees: [
            {
              ...validDirectorRoster.employees[0]!,
              comp_profile_ref: badComp,
            },
          ],
          instruments: [],
        }),
      ).toThrow();
    }
  });

  it('RT-S1-012d & RT-S1-031a: enforces zero-hold origin overrides, >= 10000 bps waste factors, and mandatory solver_thresholds + billing_milestones_bps', () => {
    expect(REQUIRED_RULES_PARAMETER_KEYS.length).toBe(50);

    const parsed = parseRulesParameters(createValidRawRules50());
    expect(parsed.billing_milestones_bps).toEqual([4000, 4000, 2000]);
    expect(parsed.solver_thresholds.tray_underutilized_bps).toBe(1500);

    // Zero-hold origins must strictly be 0
    for (const originKey of [
      'EXTRA_WORK',
      'CLIENT_RECOVERY',
      'REWORK',
      'WARRANTY_DLP',
    ] as const) {
      const badHold = structuredClone(createValidRawRules50());
      (
        (badHold.escrow_hold_bps as Record<string, unknown>)
          .by_origin_override as Record<string, unknown>
      )[originKey] = 2500;
      expect(() => parseRulesParameters(badHold)).toThrow(RulesParameterMissingError);
    }

    // Length / waste factors cannot be < 10000 (< 1.0x) or > 50000
    for (const factorKey of [
      'engineering_length_factor_bps',
      'bom_cable_waste_factor_bps',
      'bom_conduit_waste_factor_bps',
    ] as const) {
      for (const badVal of [0, 9999, 50001]) {
        const badWaste = structuredClone(createValidRawRules50());
        (badWaste.waste_factors_bps as Record<string, unknown>)[factorKey] = badVal;
        expect(() => parseRulesParameters(badWaste)).toThrow(RulesParameterMissingError);
      }
    }

    // Omitting solver_thresholds or billing_milestones_bps or invalid milestone sum must throw RULES_PARAMETER_MISSING
    const missingSolver = createValidRawRules50();
    delete missingSolver.solver_thresholds;
    expect(() => parseRulesParameters(missingSolver)).toThrow(
      /RULES_PARAMETER_MISSING:.*solver_thresholds/,
    );

    const missingMilestones = createValidRawRules50();
    delete missingMilestones.billing_milestones_bps;
    expect(() => parseRulesParameters(missingMilestones)).toThrow(
      /RULES_PARAMETER_MISSING:.*billing_milestones_bps/,
    );

    const badMilestoneSum = {
      ...createValidRawRules50(),
      billing_milestones_bps: [4000, 4000, 1500],
    };
    expect(() => parseRulesParameters(badMilestoneSum)).toThrow(
      RulesParameterMissingError,
    );
  });

  it('RT-S1-029a: enforces [CTR-03] milestone 10000 bps sum and [CTR-04] crew_splits uniqueness + 10000 bps sum', () => {
    expect(() =>
      BillingSnapshotSchema.parse({
        project_id: 'PRJ-1',
        customer_id: 'CUST-1',
        milestones: [],
        invoice_lines: [],
      }),
    ).toThrow();

    expect(() =>
      BillingSnapshotSchema.parse({
        project_id: 'PRJ-1',
        customer_id: 'CUST-1',
        milestones: [
          { label: '40', bps: 4000, trigger: 'T1' },
          { label: '40', bps: 4000, trigger: 'T2' },
        ],
        invoice_lines: [],
      }),
    ).toThrow(/BILLING_MILESTONES_BPS_SUM_MISMATCH/);

    const baseCtr04 = {
      project_id: 'PRJ-1',
      period_key: '2026-10',
      rework: [],
      worked_hours: [],
      handover_pacts: [],
      escaped_qa_defects: [],
      benchmark_sessions: [],
    };

    expect(() =>
      WorkAcceptanceSnapshotSchema.parse({
        ...baseCtr04,
        accepted: [
          {
            task_id: 'T1',
            task_origin_kind: 'BASE_CONTRACT',
            norm_maturity_status: 'LIVE_VALIDATED',
            qa_verdict: 'APPROVED',
            accepted_norm_minutes_tenths: 600,
            crew_splits: [
              { employee_id: 'EMP-1', share_bps: 6000 },
              { employee_id: 'EMP-2', share_bps: 3000 },
            ],
            escrow_gate_status: 'CLEARED',
            pre_cover_verified_at: null,
            milestone_passed_at: null,
          },
        ],
      }),
    ).toThrow(/CREW_SPLIT_SUM_MISMATCH/);

    expect(() =>
      WorkAcceptanceSnapshotSchema.parse({
        ...baseCtr04,
        accepted: [
          {
            task_id: 'T1',
            task_origin_kind: 'BASE_CONTRACT',
            norm_maturity_status: 'LIVE_VALIDATED',
            qa_verdict: 'APPROVED',
            accepted_norm_minutes_tenths: 600,
            crew_splits: [
              { employee_id: 'EMP-1', share_bps: 5000 },
              { employee_id: 'EMP-1', share_bps: 5000 },
            ],
            escrow_gate_status: 'CLEARED',
            pre_cover_verified_at: null,
            milestone_passed_at: null,
          },
        ],
      }),
    ).toThrow(/DUPLICATE_CREW_SPLIT_EMPLOYEE/);
  });

  it('RT-S1-029b: enforces [CTR-06] payroll_journal gross balance and purchase project_id/origin_project_id exclusivity', () => {
    expect(() =>
      FinancialJournalSnapshotSchema.parse({
        period_key: '2026-10',
        purchases: [],
        price_drift: [],
        roughin_baskets: [],
        payroll_journal: [
          {
            payroll_run_id: 'PR-1',
            employee_id: 'EMP-1',
            guaranteed_hourly_pay_cents: 30000n,
            net_approved_period_bonus_cents: 5000n,
            gross_cents: 36000n, // mismatch!
            employer_burden_cents: 10800n,
          },
        ],
      }),
    ).toThrow(/PAYROLL_JOURNAL_GROSS_MISMATCH/);

    for (const badPurchase of [
      {
        allocation_id: 'A1',
        kind: 'PROJECT_MATERIAL' as const,
        project_id: 'PRJ-1',
        origin_project_id: 'PRJ-OLD',
        is_roughin_basket: true,
        amount_cents: 1000n,
        vat_code: 'STANDARD_CY_19' as const,
      },
      {
        allocation_id: 'A2',
        kind: 'COMPANY_EXPENSE' as const,
        project_id: 'PRJ-1',
        origin_project_id: null,
        is_roughin_basket: false,
        amount_cents: 1000n,
        vat_code: 'STANDARD_CY_19' as const,
      },
      {
        allocation_id: 'A3',
        kind: 'WARRANTY_DLP' as const,
        project_id: 'PRJ-1',
        origin_project_id: 'PRJ-OLD',
        is_roughin_basket: false,
        amount_cents: 1000n,
        vat_code: 'STANDARD_CY_19' as const,
      },
      {
        allocation_id: 'A4',
        kind: 'WARRANTY_DLP' as const,
        project_id: null,
        origin_project_id: null,
        is_roughin_basket: false,
        amount_cents: 1000n,
        vat_code: 'STANDARD_CY_19' as const,
      },
    ]) {
      expect(() =>
        FinancialJournalSnapshotSchema.parse({
          period_key: '2026-10',
          purchases: [badPurchase],
          price_drift: [],
          roughin_baskets: [],
          payroll_journal: [],
        }),
      ).toThrow();
    }
  });

  it('RT-S1-035b: detects tokenized monetary keys (cents, eur, price, margin, payout, wage, salary) across snake/UPPER/camelCase', () => {
    for (const forbiddenKey of [
      'cents',
      'PRICE_CENTS',
      'amount_eur',
      'unit_price',
      'net_margin',
      'payoutEur',
      'daily_wage',
      'monthlySalary',
    ]) {
      expect(findZeroCentsViolations({ nested: { [forbiddenKey]: 100 } })).toEqual([
        `nested.${forbiddenKey}`,
      ]);

      expect(() =>
        TaskProjectionSnapshotSchema.parse({
          project_id: 'PRJ-1',
          quote_version_id: 'QV-1',
          stand_down_status: 'NORMAL_OPS',
          stages: ['STAGE_1_BOXES'],
          tasks: [],
          builder_work_items: [],
          [forbiddenKey]: 100,
        }),
      ).toThrow(/ZERO_CENTS_VIOLATION \[CTR-01\]/);
    }

    expect(
      FieldChangeSnapshotSchema.parse({
        project_id: 'PRJ-1',
        extra_work: [],
        claim_candidates: [],
        spec_changes: [],
        uncommunicated_changes: [],
        builder_hole_ready: [],
        client_recovery: [],
        calendar_shift_approvals: [],
        as_built: [],
        field_progress: {
          first_task_started_at: null,
          min_active_device_last_sync_at: null,
        },
      }).project_id,
    ).toBe('PRJ-1');
  });
});
