// @invariant [INV-01], [INV-02], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-04], [CTR-05], [CTR-06], [CTR-07], [CTR-08]
import { describe, expect, it } from 'vitest';
import {
  BillingSnapshotEnvelopeSchema,
  BillingSnapshotSchema,
  BudgetAllocationSnapshotEnvelopeSchema,
  BudgetAllocationSnapshotSchema,
  FieldChangeSnapshotEnvelopeSchema,
  FieldChangeSnapshotSchema,
  FinancialJournalSnapshotEnvelopeSchema,
  FinancialJournalSnapshotSchema,
  REQUIRED_RULES_PARAMETER_KEYS,
  RulesParameterMissingError,
  RulesSnapshotEnvelopeSchema,
  RulesSnapshotSchema,
  TaskProjectionSnapshotEnvelopeSchema,
  TaskProjectionSnapshotSchema,
  WorkAcceptanceSnapshotEnvelopeSchema,
  WorkAcceptanceSnapshotSchema,
  WorkforceSnapshotEnvelopeSchema,
  WorkforceSnapshotSchema,
  assertZeroCentsPayload,
  buildSnapshotEnvelope,
  canonicalJson,
  computeSnapshotPayloadHash,
  findZeroCentsViolations,
  parseRulesParameters,
  stripWorkforceCompForEngineering,
} from '@dos-cgm/snapshots';

function createSyntheticRawRulesJsonb(): Record<string, unknown> {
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

describe('ARCH-001: Unified Anti-Anchoring RulesParametersSchema ([CTR-08], [INV-01])', () => {
  it('converts raw jsonb safe integer numbers and digit strings into bigint *_cents', () => {
    const rawNum = createSyntheticRawRulesJsonb();
    const parsedFromNum = parseRulesParameters(rawNum);
    expect(typeof parsedFromNum.standard_hour_rate_cents).toBe('bigint');
    expect(parsedFromNum.standard_hour_rate_cents).toBe(2000n);

    const rawStr = { ...createSyntheticRawRulesJsonb(), standard_hour_rate_cents: '2450' };
    const parsedFromStr = parseRulesParameters(rawStr);
    expect(parsedFromStr.standard_hour_rate_cents).toBe(2450n);
  });

  it('throws RULES_PARAMETER_MISSING naming the exact key when ANY top-level mandatory key is omitted', () => {
    expect(REQUIRED_RULES_PARAMETER_KEYS.length).toBe(50);

    for (const key of REQUIRED_RULES_PARAMETER_KEYS) {
      const clone = createSyntheticRawRulesJsonb();
      delete clone[key];

      expect(() => parseRulesParameters(clone)).toThrowError(RulesParameterMissingError);
      try {
        parseRulesParameters(clone);
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
        const msg = (err as Error).message;
        expect(msg.startsWith('RULES_PARAMETER_MISSING: ')).toBe(true);
        expect(msg).toContain(String(key));
      }
    }
  });

  it('throws RULES_PARAMETER_MISSING with dot-path when ANY nested mandatory key is omitted', () => {
    const nestedPaths: ReadonlyArray<readonly [string, string, string?]> = [
      ['escrow_hold_bps', 'by_stage', 'STAGE_1_BOXES'],
      ['escrow_hold_bps', 'by_stage', 'STAGE_2_CONTAINMENT'],
      ['escrow_hold_bps', 'by_stage', 'STAGE_3_CABLING'],
      ['escrow_hold_bps', 'by_stage', 'STAGE_4_DB_ENCLOSURES'],
      ['escrow_hold_bps', 'by_stage', 'STAGE_5_SECOND_FIX'],
      ['escrow_hold_bps', 'by_stage', 'STAGE_6_TESTING_EAC'],
      ['escrow_hold_bps', 'by_origin_override', 'EXTRA_WORK'],
      ['escrow_hold_bps', 'by_origin_override', 'CLIENT_RECOVERY'],
      ['escrow_hold_bps', 'by_origin_override', 'REWORK'],
      ['escrow_hold_bps', 'by_origin_override', 'WARRANTY_DLP'],
      ['tail_lengths_mm', 'db_mm'],
      ['tail_lengths_mm', 'led_cabinet_mm'],
      ['tail_lengths_mm', 'box_mm'],
      ['tail_lengths_mm', 'fixture_mm'],
      ['waste_factors_bps', 'engineering_length_factor_bps'],
      ['waste_factors_bps', 'bom_cable_waste_factor_bps'],
      ['waste_factors_bps', 'bom_conduit_waste_factor_bps'],
      ['waste_factors_bps', 'coil_length_mm'],
      ['solver_thresholds', 'phase_imbalance_limit_bps'],
      ['solver_thresholds', 'tray_underutilized_bps'],
      ['solver_thresholds', 'tray_fill_limit_bps'],
      ['solver_thresholds', 'long_run_mm'],
      ['solver_thresholds', 'enclosure_spare_bps'],
      ['solver_thresholds', 'enclosure_dissipation_limit_mw'],
      ['vat_regimes', 'ART_11B_REVERSE_CHARGE'],
      ['vat_regimes', 'STANDARD_CY_19'],
      ['vat_regimes', 'REDUCED_CY_5'],
    ];

    for (const segs of nestedPaths) {
      const clone = structuredClone(createSyntheticRawRulesJsonb());
      const [s0, s1, s2] = segs;
      const lvl1 = clone[s0] as Record<string, unknown>;
      if (s2 !== undefined) {
        const lvl2 = lvl1[s1] as Record<string, unknown>;
        delete lvl2[s2];
      } else {
        delete lvl1[s1];
      }

      const expectedDotPath = segs.join('.');
      expect(() => parseRulesParameters(clone)).toThrowError(
        new RegExp(`RULES_PARAMETER_MISSING:.*${expectedDotPath.replace(/\./g, '\\.')}`),
      );
    }
  });

  it('rejects fractional floats (19.5), NaN, Infinity, null, and empty strings', () => {
    const invalidMutations: ReadonlyArray<Record<string, unknown>> = [
      { standard_hour_rate_cents: 19.5 },
      { standard_hour_rate_cents: Number.NaN },
      { standard_hour_rate_cents: Number.POSITIVE_INFINITY },
      { standard_hour_rate_cents: '' },
      { standard_hour_rate_cents: null },
      { bwp_share_of_norm_bps: 19.5 },
      { bwp_share_of_norm_bps: Number.NaN },
      { debt_recovery_cap_bps: 5001 },
      { headroom_bps: 2499 },
    ];

    for (const patch of invalidMutations) {
      const candidate = { ...createSyntheticRawRulesJsonb(), ...patch };
      expect(() => parseRulesParameters(candidate)).toThrow(/RULES_PARAMETER_MISSING:/);
    }
  });
});

describe('Canonical JSON & SHA-256 payload hashing ([INV-01], [INV-03])', () => {
  it('produces byte-identical canonicalJson and SHA-256 hash regardless of object key insertion order', () => {
    const objA = {
      z_last: [
        { b_key: 135000n, a_key: 'EST-101', opt_undef: undefined },
        { second: 2, first: 1 },
      ],
      a_first: {
        nested_y: true,
        nested_x: null,
        amount_cents: 520000n,
      },
    };

    const objB = {
      a_first: {
        amount_cents: 520000n,
        nested_x: null,
        nested_y: true,
      },
      z_last: [
        { a_key: 'EST-101', b_key: 135000n },
        { first: 1, second: 2 },
      ],
    };

    expect(canonicalJson(objA)).toBe(canonicalJson(objB));
    expect(canonicalJson(objA)).toContain('"amount_cents":"520000"');
    const hashA = computeSnapshotPayloadHash(objA);
    const hashB = computeSnapshotPayloadHash(objB);
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects non-integer numbers, NaN, and Infinity with NON_DETERMINISTIC_NUMBER', () => {
    expect(() => canonicalJson({ bad: 19.5 })).toThrow(/NON_DETERMINISTIC_NUMBER/);
    expect(() => canonicalJson({ bad: Number.NaN })).toThrow(/NON_DETERMINISTIC_NUMBER/);
    expect(() => canonicalJson({ bad: Number.POSITIVE_INFINITY })).toThrow(
      /NON_DETERMINISTIC_NUMBER/,
    );
  });
});

describe('Inter-Node Snapshot Contracts [CTR-01]..[CTR-08] & Zero-Cents Guards ([INV-04])', () => {
  const baseEnvelopeMeta = {
    snapshot_id: '01941f29-7c00-7000-8000-000000000001',
    organization_id: '01941f29-7c00-7000-8000-0000000000aa',
    rules_version_id: '01941f29-7c00-7000-8000-0000000000bb',
    created_at: '2026-10-01T08:00:00Z',
  } as const;

  const validCtr01 = {
    project_id: 'TV01_PRJ',
    quote_version_id: 'QV_001',
    stand_down_status: 'NORMAL_OPS' as const,
    stages: ['STAGE_1_BOXES', 'STAGE_3_CABLING'] as const,
    tasks: [
      {
        task_key: 'TSK-101',
        stage: 'STAGE_3_CABLING' as const,
        task_origin_kind: 'BASE_CONTRACT' as const,
        norm_maturity_status: 'LIVE_VALIDATED' as const,
        room_id: 'RM-01',
        floor_id: 'FL-01',
        catalog_ref: { sku_code: 'EST-101', assembly_id: null },
        qty: 600,
        seeded_norm_minutes_tenths: 18000,
        required_grade: 'E' as const,
        cancellation_status: 'ACTIVE' as const,
        z_datum: 'CENTER_AXIS_FFL' as const,
        z_m_mm: 300,
        dod_template_key: 'DOD_CABLING',
        milestone_template_key: 'MS_CABLING',
        conduit_pull_refs: ['CP-01'],
        source_ref: null,
      },
    ],
    builder_work_items: [
      {
        opening_id: 'OP-01',
        diameter_mm: 50,
        z_center_m: 2400,
        status: 'READY',
      },
    ],
  };

  const validCtr04 = {
    project_id: 'TV01_PRJ',
    period_key: '2026-10',
    accepted: [
      {
        task_id: 'TSK-101',
        stage: 'STAGE_3_CABLING' as const,
        task_origin_kind: 'BASE_CONTRACT' as const,
        norm_maturity_status: 'LIVE_VALIDATED' as const,
        qa_verdict: 'APPROVED',
        accepted_norm_minutes_tenths: 6000,
        crew_splits: [
          { employee_id: 'EMP_AE_1', share_bps: 6000 },
          { employee_id: 'EMP_EM_1', share_bps: 4000 },
        ],
        escrow_gate_status: 'CLEARED',
        pre_cover_verified_at: '2026-10-05T14:00:00Z',
        milestone_passed_at: '2026-10-16T16:00:00Z',
      },
    ],
    rework: [
      {
        rework_id: 'RW-01',
        queue: 'REWORK_ASSIGNEE' as const,
        fault_employee_id: 'EMP_EM_1',
        assignee_employee_id: 'EMP_E_1',
        w_rework_minutes_tenths: 432,
        cause_code: 'INSTALLER_DEFECT',
        failed_checklist_item: 'BOX_FLUSH_LEVEL',
      },
    ],
    worked_hours: [
      {
        employee_id: 'EMP_AE_1',
        date: '2026-10-05',
        norm_maturity_status: 'LIVE_VALIDATED' as const,
        task_origin_kind: 'BASE_CONTRACT' as const,
        worked_minutes: 480,
      },
    ],
    handover_pacts: [
      {
        pact_id: 'PACT-01',
        task_id: 'TSK-101',
        outgoing_employee_id: 'EMP_AE_1',
        incoming_employee_id: 'EMP_E_1',
        handover_mode: 'TRUST_FAST_TRACK' as const,
      },
    ],
    escaped_qa_defects: [],
    benchmark_sessions: [
      {
        session_id: 'BM-01',
        task_key: 'TSK-SHADOW-1',
        benchmark_norm_minutes_tenths: 450,
      },
    ],
  };

  const validCtr05 = {
    project_id: 'TV01_PRJ',
    extra_work: [
      {
        vo_id: 'EXT-01',
        source_ref: 'VVO-2026-10-12',
        approved_at: '2026-10-12T09:00:00Z',
        est_norm_minutes_tenths: 2400,
      },
    ],
    claim_candidates: [
      {
        candidate_id: 'CLM-01',
        claim_kind: 'EXTENSION_OF_TIME' as const,
        accumulated_minutes_tenths: 900,
        evidence_sla_met: true,
      },
    ],
    spec_changes: [{ alert_id: 'SC-01', acknowledged_at: '2026-10-14T10:00:00Z' }],
    uncommunicated_changes: [],
    builder_hole_ready: [{ opening_id: 'OP-01', verified_at: '2026-10-04T11:00:00Z' }],
    client_recovery: [
      { defect_id: 'REC-01', photo_ref: 'nas://rec-01.jpg', norm_minutes_tenths: 288 },
    ],
    calendar_shift_approvals: [{ approval_id: 'CSA-01', status: 'APPROVED' as const }],
    as_built: [{ room_id: 'RM-01', media_ref: 'nas://rm-01.jpg' }],
    field_progress: {
      first_task_started_at: '2026-10-05T07:30:00Z',
      min_active_device_last_sync_at: '2026-10-16T15:55:00Z',
    },
  };

  it('rejects ANY nested *_cents or *Cents key in CTR-01, CTR-04, and CTR-05 with ZERO_CENTS_VIOLATION', () => {
    // Valid payloads succeed
    expect(TaskProjectionSnapshotSchema.parse(validCtr01).project_id).toBe('TV01_PRJ');
    expect(WorkAcceptanceSnapshotSchema.parse(validCtr04).period_key).toBe('2026-10');
    expect(FieldChangeSnapshotSchema.parse(validCtr05).project_id).toBe('TV01_PRJ');

    // CTR-01 nested violations
    const leakyCtr01Snake = structuredClone(validCtr01) as Record<string, unknown>;
    ((leakyCtr01Snake.tasks as Record<string, unknown>[])[0]!).foo_cents = 100;
    expect(() => TaskProjectionSnapshotSchema.parse(leakyCtr01Snake)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-01\]/,
    );
    expect(() => assertZeroCentsPayload('CTR-01', leakyCtr01Snake)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-01\]/,
    );

    const leakyCtr01Camel = structuredClone(validCtr01) as Record<string, unknown>;
    ((leakyCtr01Camel.builder_work_items as Record<string, unknown>[])[0]!).fooCents = 250;
    expect(() => TaskProjectionSnapshotSchema.parse(leakyCtr01Camel)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-01\]/,
    );

    // CTR-04 nested violations
    const leakyCtr04Snake = structuredClone(validCtr04) as Record<string, unknown>;
    (
      ((leakyCtr04Snake.accepted as Record<string, unknown>[])[0]!
        .crew_splits as Record<string, unknown>[])[0]!
    ).bonus_cents = 500;
    expect(() => WorkAcceptanceSnapshotSchema.parse(leakyCtr04Snake)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-04\]/,
    );

    const leakyCtr04Camel = structuredClone(validCtr04) as Record<string, unknown>;
    ((leakyCtr04Camel.worked_hours as Record<string, unknown>[])[0]!).rateCents = 1000;
    expect(() => WorkAcceptanceSnapshotSchema.parse(leakyCtr04Camel)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-04\]/,
    );

    // CTR-05 nested violations
    const leakyCtr05Snake = structuredClone(validCtr05) as Record<string, unknown>;
    ((leakyCtr05Snake.extra_work as Record<string, unknown>[])[0]!).price_cents = 18000;
    expect(() => FieldChangeSnapshotSchema.parse(leakyCtr05Snake)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-05\]/,
    );

    const leakyCtr05Camel = structuredClone(validCtr05) as Record<string, unknown>;
    ((leakyCtr05Camel.claim_candidates as Record<string, unknown>[])[0]!).claimCents = 9000;
    expect(() => FieldChangeSnapshotSchema.parse(leakyCtr05Camel)).toThrow(
      /ZERO_CENTS_VIOLATION \[CTR-05\]/,
    );
  });

  it('validates envelopes (snapshot_schema_version = 1) across all 8 contracts [CTR-01]..[CTR-08]', () => {
    const env01 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-01',
      payload: validCtr01,
    });
    expect(TaskProjectionSnapshotEnvelopeSchema.parse(env01).snapshot_schema_version).toBe(1);

    const env02 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-02',
      payload: BudgetAllocationSnapshotSchema.parse({
        project_id: 'TV01_PRJ',
        quote_version_id: 'QV_001',
        vat_regime: 'REDUCED_CY_5',
        graph_expected_roughin_cents: 120000n,
        lines: [
          {
            line_id: 'EST-101',
            cost_class: 'FIELD_LABOR',
            stage: 'STAGE_3_CABLING',
            norm_maturity_status: 'LIVE_VALIDATED',
            qty: 600,
            client_price_cents: 135000,
            material_purchase_cents: 0,
            client_supplied: false,
            seeded_norm_minutes_tenths: 18000,
            labor_rate_ref: 'STD_LABOR',
          },
        ],
        adjustments: [],
      }),
    });
    expect(
      BudgetAllocationSnapshotEnvelopeSchema.parse(env02).payload.lines[0]?.client_price_cents,
    ).toBe(135000n);

    const env03 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-03',
      payload: BillingSnapshotSchema.parse({
        project_id: 'TV01_PRJ',
        customer_id: 'CUST-01',
        milestones: [
          { label: '40', bps: 4000, trigger: 'CONTRACT_SIGNED' },
          { label: '40', bps: 4000, trigger: 'FIRST_FIX_COMPLETE' },
          { label: '20', bps: 2000, trigger: 'FINAL_HANDOVER' },
        ],
        invoice_lines: [
          {
            line_id: 'INV-L1',
            description: 'First & Second Fix Works',
            qty: 1000,
            unit_price_cents: 520000n,
            tax_rule_code: 'REDUCED_CY_5',
            vat_bps: 500,
            sku_code: 'WORKS',
            cost_class: 'FIELD_LABOR',
          },
        ],
        estimation_fee_line: { sku_code: 'ESTIMATION_FEE_SKU', amount_cents: 30000n },
      }),
    });
    expect(
      BillingSnapshotEnvelopeSchema.parse(env03).payload.estimation_fee_line?.amount_cents,
    ).toBe(30000n);

    const env04 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-04',
      payload: validCtr04,
    });
    expect(WorkAcceptanceSnapshotEnvelopeSchema.parse(env04).snapshot_schema_version).toBe(1);

    const env05 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-05',
      payload: validCtr05,
    });
    expect(FieldChangeSnapshotEnvelopeSchema.parse(env05).snapshot_schema_version).toBe(1);

    const env06 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-06',
      payload: FinancialJournalSnapshotSchema.parse({
        period_key: '2026-10',
        purchases: [
          {
            allocation_id: 'ALLOC-01',
            kind: 'WARRANTY_DLP',
            project_id: null,
            origin_project_id: 'TV01_PRJ',
            is_roughin_basket: false,
            amount_cents: 4500n,
            vat_code: 'STANDARD_CY_19',
          },
        ],
        price_drift: [{ sku_code: 'CBL-3G25', price_drift_bps: 620 }],
        roughin_baskets: [
          {
            project_id: 'TV01_PRJ',
            comparator_project_id: 'PRJ_A1',
            roughin_basket_ratio_bps: 10200,
          },
        ],
        payroll_journal: [
          {
            payroll_run_id: 'PAY-2026-10',
            employee_id: 'EMP_AE_1',
            guaranteed_hourly_pay_cents: 30000n,
            net_approved_period_bonus_cents: 6400n,
            gross_cents: 36400n,
            employer_burden_cents: 10920n,
          },
        ],
      }),
    });
    expect(
      FinancialJournalSnapshotEnvelopeSchema.parse(env06).payload.purchases[0]?.kind,
    ).toBe('WARRANTY_DLP');

    const parsedCtr07 = WorkforceSnapshotSchema.parse({
      employees: [
        {
          employee_id: 'EMP_AE_1',
          role: 'AE',
          grade: 'AE',
          trust_level: 'HIGH_TRUST_BENCHMARK',
          employment_status: 'ACTIVE',
          terminated_on: null,
          paired_lead_id: null,
          stage_admission: ['STAGE_1_BOXES', 'STAGE_4_DB_ENCLOSURES'],
          licenses: ['ETEK_REG'],
          access_revoked_before: null,
          comp_profile_ref: {
            pay_mode: 'PIECEWORK_WITH_BASE_FLOOR',
            base_daily_rate_cents: 12000n,
          },
        },
      ],
      instruments: [
        {
          instrument_id: 'MEGGER-01',
          instrument_status: 'ACTIVE',
          calibration_required: true,
          calibration_due_date: '2027-06-01',
        },
      ],
    });
    const env07 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-07',
      payload: parsedCtr07,
    });
    expect(WorkforceSnapshotEnvelopeSchema.parse(env07).payload.employees).toHaveLength(1);

    const stripped07 = stripWorkforceCompForEngineering(parsedCtr07);
    expect(stripped07.employees[0]?.comp_profile_ref).toEqual({
      pay_mode: 'PIECEWORK_WITH_BASE_FLOOR',
    });
    expect(findZeroCentsViolations(stripped07)).toEqual([]);

    const parsedCtr08 = RulesSnapshotSchema.parse({
      ...createSyntheticRawRulesJsonb(),
      rules_version_id: baseEnvelopeMeta.rules_version_id,
    });
    const env08 = buildSnapshotEnvelope({
      ...baseEnvelopeMeta,
      contract_id: 'CTR-08',
      payload: parsedCtr08,
    });
    expect(
      RulesSnapshotEnvelopeSchema.parse(env08).payload.standard_hour_rate_cents,
    ).toBe(2000n);
  });
});
