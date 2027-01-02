// @invariant [INV-01], [INV-03], [INV-05], [INV-06], [INV-08]
// @contract [CTR-02], [CTR-03], [CTR-04], [CTR-05], [CTR-06], [CTR-08]
import { describe, expect, it } from 'vitest';
import { BudgetAllocationSnapshotSchema, type RulesParameters } from '@dos-cgm/snapshots';
import {
  MAX_DRIFT_BPS,
  allocateLargestRemainder,
  allocateQuoteLineToPockets,
  appendApprovedLinesToBudget,
  applyCalibrationGrant,
  buildProjectBudgetFromSnapshot,
  computePriceDriftBps,
  evaluateProjectStandDownFuse,
  evaluateRoughinBasketBenchmark,
  formatCents,
  isDriftAlert,
  lineNetCents,
  lineVatCents,
  milestoneAmounts,
  parseDecimalToCents,
  parseDecimalToMilli,
  parseRulesParameters,
  routeCorporateAndPostProjectCosts,
  splitByBps,
  spreadAdjustment,
  sumPocketVector,
  validateSplitAllocation,
  type LineForSplit,
  type SplitContext,
  type SplitInput,
} from '@dos-cgm/engine';

function createTv01Rules(): RulesParameters {
  return parseRulesParameters({
    standard_hour_rate_cents: 2000n,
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
    norms_masking_default: false,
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
    vat_regimes: {
      ART_11B_REVERSE_CHARGE: 0,
      STANDARD_CY_19: 1900,
      REDUCED_CY_5: 500,
    },
    billing_milestones_bps: [4000, 4000, 2000],
    price_drift_threshold_bps: 500,
    roughin_basket_drift_threshold_bps: 1000,
    pip_shift_output_floor_bps: 7000,
    pip_monthly_output_floor_bps: 7000,
    apprentice_supervision_max_per_lead: 2,
    license_expiry_alert_days: 30,
    calibration_due_alert_days: 30,
  });
}

describe('TV-01 Day 0 & Planned Waterfall (03 §10.1 B, C, E: 520000 -> 538000 -> 540500)', () => {
  it('reproduces all 5 Day 0 lines and planned waterfall after EXT-01, CALIBRATION_GRANT, and REC-01 to the exact cent', () => {
    const rules = createTv01Rules();

    const day0Snapshot = BudgetAllocationSnapshotSchema.parse({
      project_id: 'TV01_PRJ',
      quote_version_id: 'QV_TV01_DAY0',
      vat_regime: 'REDUCED_CY_5',
      graph_expected_roughin_cents: 120000n,
      lines: [
        {
          line_id: 'EST-101',
          cost_class: 'FIELD_LABOR',
          stage: 'STAGE_3_CABLING',
          norm_maturity_status: 'LIVE_VALIDATED',
          qty: 600,
          client_price_cents: 135000n,
          material_purchase_cents: 0n,
          client_supplied: false,
          seeded_norm_minutes_tenths: 18000,
          labor_rate_ref: 'STD',
        },
        {
          line_id: 'EST-102',
          cost_class: 'FIELD_LABOR',
          stage: 'STAGE_1_BOXES',
          norm_maturity_status: 'LIVE_VALIDATED',
          qty: 100,
          client_price_cents: 58000n,
          material_purchase_cents: 0n,
          client_supplied: false,
          seeded_norm_minutes_tenths: 7200,
          labor_rate_ref: 'STD',
        },
        {
          line_id: 'EST-201',
          cost_class: 'FIELD_LABOR',
          stage: 'STAGE_4_DB_ENCLOSURES',
          norm_maturity_status: 'LIVE_VALIDATED',
          qty: 40,
          client_price_cents: 52000n,
          material_purchase_cents: 0n,
          client_supplied: false,
          seeded_norm_minutes_tenths: 6000,
          labor_rate_ref: 'STD',
        },
        {
          line_id: 'EST-301',
          cost_class: 'FIELD_LABOR',
          stage: 'STAGE_5_SECOND_FIX',
          norm_maturity_status: 'LIVE_VALIDATED',
          qty: 80,
          client_price_cents: 55000n,
          material_purchase_cents: 0n,
          client_supplied: false,
          seeded_norm_minutes_tenths: 7200,
          labor_rate_ref: 'STD',
        },
        {
          line_id: 'MAT-ALL',
          cost_class: 'MATERIAL_SUPPLY',
          stage: null,
          norm_maturity_status: 'LIVE_VALIDATED',
          qty: 1,
          client_price_cents: 220000n,
          material_purchase_cents: 200000n,
          client_supplied: false,
          seeded_norm_minutes_tenths: 0,
          labor_rate_ref: null,
        },
      ],
      adjustments: [],
    });

    const day0 = buildProjectBudgetFromSnapshot(day0Snapshot, rules);
    expect(day0.blocksQuoteFreeze).toBe(false);
    expect(day0.netRevenueCents).toBe(520000n);

    // Line-by-line verification against 03 §10.1 Table B
    expect(day0.lineAllocations[0]?.pockets).toEqual({
      P0_MATERIALS: 0n,
      P1_BWP: 45000n,
      P2_MOTIVATION: 15600n,
      P3_BUFFER_AWP: 6000n,
      P4_TAXES: 19080n,
      P5_ENG_SUPERVISION: 3000n,
      P6_COMPANY_EXPENSES: 18528n,
      P7_MARGIN: 27792n,
    });
    expect(day0.lineAllocations[1]?.pockets).toEqual({
      P0_MATERIALS: 0n,
      P1_BWP: 18000n,
      P2_MOTIVATION: 6240n,
      P3_BUFFER_AWP: 2400n,
      P4_TAXES: 7632n,
      P5_ENG_SUPERVISION: 1200n,
      P6_COMPANY_EXPENSES: 9011n,
      P7_MARGIN: 13517n,
    });
    expect(day0.lineAllocations[2]?.pockets).toEqual({
      P0_MATERIALS: 0n,
      P1_BWP: 15000n,
      P2_MOTIVATION: 5200n,
      P3_BUFFER_AWP: 2000n,
      P4_TAXES: 6360n,
      P5_ENG_SUPERVISION: 1000n,
      P6_COMPANY_EXPENSES: 8976n,
      P7_MARGIN: 13464n,
    });
    expect(day0.lineAllocations[3]?.pockets).toEqual({
      P0_MATERIALS: 0n,
      P1_BWP: 18000n,
      P2_MOTIVATION: 6240n,
      P3_BUFFER_AWP: 2400n,
      P4_TAXES: 7632n,
      P5_ENG_SUPERVISION: 1200n,
      P6_COMPANY_EXPENSES: 7811n,
      P7_MARGIN: 11717n,
    });
    expect(day0.lineAllocations[4]?.pockets).toEqual({
      P0_MATERIALS: 200000n,
      P1_BWP: 0n,
      P2_MOTIVATION: 0n,
      P3_BUFFER_AWP: 0n,
      P4_TAXES: 0n,
      P5_ENG_SUPERVISION: 0n,
      P6_COMPANY_EXPENSES: 8000n,
      P7_MARGIN: 12000n,
    });

    // Day 0 Totals: 200000 / 96000 / 33280 / 12800 / 40704 / 6400 / 52326 / 78490 = 520000
    expect(day0.pockets).toEqual({
      P0_MATERIALS: 200000n,
      P1_BWP: 96000n,
      P2_MOTIVATION: 33280n,
      P3_BUFFER_AWP: 12800n,
      P4_TAXES: 40704n,
      P5_ENG_SUPERVISION: 6400n,
      P6_COMPANY_EXPENSES: 52326n,
      P7_MARGIN: 78490n,
    });

    // Step D6: EXT-01 (+12000 labor STAGE_3_CABLING 2400 tenths + 6000 material at cost) -> 538000
    const afterExt01 = appendApprovedLinesToBudget(
      day0,
      [
        {
          lineId: 'EXT-01-LABOR',
          costClass: 'FIELD_LABOR',
          stage: 'STAGE_3_CABLING',
          clientPriceCents: 12000n,
          materialPurchaseCents: 0n,
          seededNormMinutesTenths: 2400,
        },
        {
          lineId: 'EXT-01-MAT',
          costClass: 'MATERIAL_SUPPLY',
          stage: null,
          clientPriceCents: 6000n,
          materialPurchaseCents: 6000n,
          seededNormMinutesTenths: 0,
        },
      ],
      rules,
    );
    expect(afterExt01.netRevenueCents).toBe(538000n);

    // Step D7: CALIBRATION_GRANT (+1200 tenths, 4000 cents P3 -> P2[STAGE_4_DB_ENCLOSURES])
    expect(() =>
      applyCalibrationGrant(afterExt01, {
        stage: 'STAGE_4_DB_ENCLOSURES',
        grantNormMinutesTenths: 1200,
        amountCents: 4000n,
        approvedByDirector: false,
        reason: 'DB relay density calibration',
      }),
    ).toThrow(/CALIBRATION_GRANT_DIRECTOR_APPROVAL_REQUIRED/);

    const afterGrant = applyCalibrationGrant(afterExt01, {
      stage: 'STAGE_4_DB_ENCLOSURES',
      grantNormMinutesTenths: 1200,
      amountCents: 4000n,
      approvedByDirector: true,
      approvedByRole: 'DIRECTOR',
      approvalStatus: 'APPROVED',
      reason: 'DB relay density calibration',
    });
    expect(afterGrant.netRevenueCents).toBe(538000n);
    expect(afterGrant.motivationByStage.STAGE_4_DB_ENCLOSURES).toBe(9200n);

    // Step D14: REC-01 (CLIENT_RECOVERY +2500 STAGE_1_BOXES, 288 tenths) -> 540500
    const afterRec01 = appendApprovedLinesToBudget(
      afterGrant,
      [
        {
          lineId: 'REC-01',
          costClass: 'FIELD_LABOR',
          stage: 'STAGE_1_BOXES',
          clientPriceCents: 2500n,
          materialPurchaseCents: 0n,
          seededNormMinutesTenths: 288,
        },
      ],
      rules,
    );

    // Exact match against Table E column `planned_cents`:
    // 206000 / 102720 / 39609 / 9696 / 43553 / 6848 / 52828 / 79246 = 540500n
    expect(afterRec01.netRevenueCents).toBe(540500n);
    expect(afterRec01.pockets).toEqual({
      P0_MATERIALS: 206000n,
      P1_BWP: 102720n,
      P2_MOTIVATION: 39609n,
      P3_BUFFER_AWP: 9696n,
      P4_TAXES: 43553n,
      P5_ENG_SUPERVISION: 6848n,
      P6_COMPANY_EXPENSES: 52828n,
      P7_MARGIN: 79246n,
    });
    expect(sumPocketVector(afterRec01.pockets)).toBe(540500n);
  });

  it('routes ESTIMATION_FEE_SKU (ENGINEERING_SERVICE = 30000n) with 0n to P1_BWP and P2_MOTIVATION ([INV-08])', () => {
    const rules = createTv01Rules();
    const res = allocateQuoteLineToPockets(
      {
        lineId: 'ESTIMATION_FEE_SKU',
        costClass: 'ENGINEERING_SERVICE',
        stage: null,
        clientPriceCents: 30000n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 0,
      },
      rules,
    );

    expect(res.blocksQuoteFreeze).toBe(false);
    expect(res.pockets).toEqual({
      P0_MATERIALS: 0n,
      P1_BWP: 0n,
      P2_MOTIVATION: 0n,
      P3_BUFFER_AWP: 0n,
      P4_TAXES: 3150n,
      P5_ENG_SUPERVISION: 10500n,
      P6_COMPANY_EXPENSES: 6540n,
      P7_MARGIN: 9810n,
    });
    expect(sumPocketVector(res.pockets)).toBe(30000n);
  });

  it('matches TV-01 Largest Remainder distributions and lexicographical id tie-breaker', () => {
    const aeShares = allocateLargestRemainder(6000n, [
      { id: 'T1', weight: 12000n },
      { id: 'T2', weight: 16000n },
      { id: 'T3', weight: 8000n },
    ]);
    expect([aeShares.get('T1'), aeShares.get('T2'), aeShares.get('T3')]).toEqual([
      2000n,
      2667n,
      1333n,
    ]);

    const eopShares = allocateLargestRemainder(3729n, [
      { id: 'EMP_AE_1', weight: 36000n },
      { id: 'EMP_EM_1', weight: 60000n },
      { id: 'EMP_E_1', weight: 46400n },
    ]);
    expect([
      eopShares.get('EMP_AE_1'),
      eopShares.get('EMP_EM_1'),
      eopShares.get('EMP_E_1'),
    ]).toEqual([943n, 1571n, 1215n]);

    // Equal remainder tie-breaker: smaller lexicographical ID wins the extra cent
    const tie = allocateLargestRemainder(1n, [
      { id: 'uuid-b', weight: 10n },
      { id: 'uuid-a', weight: 10n },
    ]);
    expect(tie.get('uuid-a')).toBe(1n);
    expect(tie.get('uuid-b')).toBe(0n);
  });
});

describe('TV-06a & TV-06b (03 §10.2) and Post-Project / Stage 7 Routing', () => {
  it('TV-06a: CLIENT_SUPPLIED zeros P0_MATERIALS while preserving 300 norm_minutes_tenths in FIELD_LABOR', () => {
    const rules = createTv01Rules();

    const matLine = allocateQuoteLineToPockets(
      {
        lineId: 'LUM-CLIENT-01',
        costClass: 'MATERIAL_SUPPLY',
        stage: null,
        clientPriceCents: 0n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 0,
        clientSupplied: true,
      },
      rules,
    );
    expect(matLine.pockets.P0_MATERIALS).toBe(0n);
    expect(sumPocketVector(matLine.pockets)).toBe(0n);

    const laborLine = allocateQuoteLineToPockets(
      {
        lineId: 'LUM-INSTALL-01',
        costClass: 'FIELD_LABOR',
        stage: 'STAGE_5_SECOND_FIX',
        clientPriceCents: 2500n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 300,
      },
      rules,
    );
    expect(laborLine.seededNormMinutesTenths).toBe(300);
    expect(laborLine.normLaborValueCents).toBe(1000n);
    expect(laborLine.pockets.P1_BWP).toBe(750n);
    expect(laborLine.pockets.P2_MOTIVATION).toBe(260n);
    expect(sumPocketVector(laborLine.pockets)).toBe(2500n);
  });

  it('TV-06b: raises HARD_BLOCK NEGATIVE_LINE_CONTRIBUTION when P1..P5 = 2450n > C = 2000n, unlocking only with DIRECTOR override', () => {
    const baseRules = createTv01Rules();
    // V = 1750n (525 tenths * 2000 / 600): P1=1050, P2=350, P3=175, P5=350, P4=525 => P1..P5 = 2450n
    const rules: RulesParameters = {
      ...baseRules,
      bwp_share_of_norm_bps: 6000,
      motivation_share_of_norm_bps: 2000,
      buffer_bps: 1000,
      supervision_bps: 2000,
      employer_burden_bps: 3000,
    };

    const underpricedLine = {
      lineId: 'TV06B-LINE',
      costClass: 'FIELD_LABOR' as const,
      stage: 'STAGE_1_BOXES' as const,
      clientPriceCents: 2000n,
      materialPurchaseCents: 0n,
      seededNormMinutesTenths: 525,
    };

    const blocked = allocateQuoteLineToPockets(underpricedLine, rules);
    expect(blocked.blocksQuoteFreeze).toBe(true);
    expect(blocked.signals).toEqual([
      expect.objectContaining({
        code: 'NEGATIVE_LINE_CONTRIBUTION',
        severity: 'HARD_BLOCK',
      }),
    ]);
    expect(blocked.pockets.P6_COMPANY_EXPENSES).toBe(0n);
    expect(blocked.pockets.P7_MARGIN).toBe(-450n);
    expect(sumPocketVector(blocked.pockets)).toBe(2000n);

    const overridden = allocateQuoteLineToPockets(underpricedLine, rules, {
      approvedByDirector: true,
      reason: 'Approved bundle anchor line',
    });
    expect(overridden.blocksQuoteFreeze).toBe(false);
    expect(overridden.signals).toHaveLength(0);
    expect(overridden.directorOverrideReason).toBe('Approved bundle anchor line');
    expect(overridden.pockets.P6_COMPANY_EXPENSES).toBe(0n);
    expect(overridden.pockets.P7_MARGIN).toBe(-450n);
    expect(sumPocketVector(overridden.pockets)).toBe(2000n);
  });

  it('routes WARRANTY_DLP to corporate P7_MARGIN (0n historical mutation) and Stage 7 awards to corporate P6_COMPANY_EXPENSES', () => {
    const rules = createTv01Rules();

    const warranty = routeCorporateAndPostProjectCosts(
      {
        kind: 'WARRANTY_DLP',
        originProjectId: 'TV01_PRJ',
        periodKey: '2027-02',
        directLaborCents: 10000n,
        materialCents: 2500n,
      },
      rules,
    );
    expect(warranty.targetCorporatePocket).toBe('P7_MARGIN');
    expect(warranty.employerBurdenCents).toBe(3000n);
    expect(warranty.totalCorporateChargeCents).toBe(15500n);
    expect(warranty.originProjectBudgetMutationCents).toBe(0n);
    expect(warranty.signals).toEqual([
      expect.objectContaining({
        code: 'POST_PROJECT_WARRANTY_COST',
        severity: 'SILENT_LEDGER_TAG',
      }),
    ]);

    const stdContribution = routeCorporateAndPostProjectCosts(
      {
        kind: 'STANDARD_CONTRIBUTION',
        employeeId: 'EMP_AE_1',
        periodKey: '2027-02',
        amountCents: 5000n,
        approvalStatus: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'Handbook conduit bend standard accepted',
      },
      rules,
    );
    expect(stdContribution.targetCorporatePocket).toBe('P6_COMPANY_EXPENSES');
    expect(stdContribution.projectMotivationMutationCents).toBe(0n);

    const learning = routeCorporateAndPostProjectCosts(
      {
        kind: 'LEARNING_INCENTIVE',
        employeeId: 'EMP_EM_1',
        employeeRole: 'EM',
        learningIncentiveEligible: true,
        periodKey: '2027-02',
        amountCents: 3000n,
        approvalStatus: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'Completed Stage 7 Containment module',
      },
      rules,
    );
    expect(learning.targetCorporatePocket).toBe('P6_COMPANY_EXPENSES');
    expect(learning.projectMotivationMutationCents).toBe(0n);

    expect(() =>
      routeCorporateAndPostProjectCosts(
        {
          kind: 'LEARNING_INCENTIVE',
          employeeId: 'EMP_AE_1',
          employeeRole: 'AE',
          learningIncentiveEligible: true,
          periodKey: '2027-02',
          amountCents: 3000n,
          approvalStatus: 'APPROVED',
          approvedByRole: 'DIRECTOR',
          reason: 'Ineligible senior grade',
        },
        rules,
      ),
    ).toThrow(/LEARNING_INCENTIVE_INELIGIBLE_ROLE/);
  });
});

describe('STAND_DOWN Circuit Breaker (00 §2.1, 03 §2.8)', () => {
  it('evaluates NORMAL_OPS, SYNC_STALE_WARNING, STAND_DOWN_ACTIVE, and STAND_DOWN_OVERRIDDEN', () => {
    const rules = createTv01Rules(); // gap=1500 bps, grace=60 min
    const baseInput = {
      actualBwpCents: 60000n,
      paidStageBonusesCents: 10000n,
      subrogatedBufferCents: 5000n,
      actualEmployerBurdenCents: 21000n, // cumulative = 96000n -> 4800 bps of 200000n
      plannedBurnEnvelopeCents: 200000n,
      confirmedPhysicalProgressBps: 4000, // gap = 800 bps <= 1500
      maxActiveDeviceSyncLagMinutes: 15,
      nowMs: 1_700_000_000_000,
      rules,
    };

    const normal = evaluateProjectStandDownFuse(baseInput);
    expect(normal.status).toBe('NORMAL_OPS');
    expect(normal.blocksNewClockIn).toBe(false);
    expect(normal.signals).toHaveLength(0);

    // Gap = 4800 - 2500 = 2300 > 1500, but basement BYOD device unsynced for 95m > 60m
    const stale = evaluateProjectStandDownFuse({
      ...baseInput,
      confirmedPhysicalProgressBps: 2500,
      maxActiveDeviceSyncLagMinutes: 95,
    });
    expect(stale.status).toBe('SYNC_STALE_WARNING');
    expect(stale.blocksNewClockIn).toBe(false);
    expect(stale.interruptActiveOnShiftWorkers).toBe(false);
    expect(stale.signals).toEqual([
      expect.objectContaining({
        code: 'OFFLINE_SYNC_STALE',
        severity: 'DECISION_SIGNAL',
      }),
    ]);

    // Devices synced (15m <= 60m) -> HARD_BLOCK STAND_DOWN_ACTIVE without ejecting ON_SHIFT workers
    const active = evaluateProjectStandDownFuse({
      ...baseInput,
      confirmedPhysicalProgressBps: 2500,
      maxActiveDeviceSyncLagMinutes: 15,
    });
    expect(active.status).toBe('STAND_DOWN_ACTIVE');
    expect(active.blocksNewClockIn).toBe(true);
    expect(active.blocksNewTaskStart).toBe(true);
    expect(active.interruptActiveOnShiftWorkers).toBe(false);
    expect(active.signals).toEqual([
      expect.objectContaining({
        code: 'STAND_DOWN_ACTIVE',
        severity: 'HARD_BLOCK',
      }),
    ]);

    // Live DIRECTOR override
    const overridden = evaluateProjectStandDownFuse({
      ...baseInput,
      confirmedPhysicalProgressBps: 2500,
      maxActiveDeviceSyncLagMinutes: 15,
      activeOverride: {
        overrideUntilMs: 1_700_000_600_000,
        approvalStatus: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'Pending client VO signature for rock trenching',
      },
    });
    expect(overridden.status).toBe('STAND_DOWN_OVERRIDDEN');
    expect(overridden.blocksNewClockIn).toBe(false);
    expect(overridden.interruptActiveOnShiftWorkers).toBe(false);
  });
});

describe('Node 4 Procurement & Billing Reference Suite (04 §13)', () => {
  it('reproduces splitByBps(238117n) and CREDIT_NOTE sign symmetry', () => {
    expect(splitByBps(238117n, [6000n, 3000n, 1000n])).toEqual([142870n, 71435n, 23812n]);
    expect(splitByBps(-238117n, [6000n, 3000n, 1000n])).toEqual([
      -142870n,
      -71435n,
      -23812n,
    ]);
  });

  it('produces strictly 1 violation code for each of the 10 validateSplitAllocation fault scenarios', () => {
    const baseLine: LineForSplit = {
      lineId: 'L-1',
      costBasisCents: 1000n,
      skuCode: 'SKU-A',
      correctsLineId: null,
    };
    const baseCtx: SplitContext = {
      clientSuppliedByProject: new Map([['PRJ-CS', new Set(['SKU-CS'])]]),
      creditableByProject: new Map([['PRJ-1', 500n]]),
    };

    const scenarios: ReadonlyArray<{
      readonly expectedCode: string;
      readonly line: LineForSplit;
      readonly splits: readonly SplitInput[];
      readonly ctx?: SplitContext;
    }> = [
      {
        expectedCode: 'SPLIT_SUM_MISMATCH',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: 999n,
          },
        ],
      },
      {
        expectedCode: 'SPLIT_SIGN_MISMATCH',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: 1200n,
          },
          {
            splitNo: 2,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-2',
            expenseCategory: null,
            amountCents: -200n,
          },
        ],
      },
      {
        expectedCode: 'SPLIT_ZERO_AMOUNT',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: 1000n,
          },
          {
            splitNo: 2,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-2',
            expenseCategory: null,
            amountCents: 0n,
          },
        ],
      },
      {
        expectedCode: 'SPLIT_NO_GAP',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: 600n,
          },
          {
            splitNo: 3,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-2',
            expenseCategory: null,
            amountCents: 400n,
          },
        ],
      },
      {
        expectedCode: 'PROJECT_REQUIRED',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: null,
            expenseCategory: null,
            amountCents: 1000n,
          },
        ],
      },
      {
        expectedCode: 'PROJECT_FORBIDDEN_ON_EXPENSE',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'COMPANY_EXPENSE',
            projectId: 'PRJ-1',
            expenseCategory: 'TOOLS_CONSUMABLES',
            amountCents: 1000n,
          },
        ],
      },
      {
        expectedCode: 'EXPENSE_CATEGORY_REQUIRED',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'COMPANY_EXPENSE',
            projectId: null,
            expenseCategory: null,
            amountCents: 1000n,
          },
        ],
      },
      {
        expectedCode: 'DUPLICATE_TARGET',
        line: baseLine,
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: 600n,
          },
          {
            splitNo: 2,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: 400n,
          },
        ],
      },
      {
        expectedCode: 'CLIENT_SUPPLIED_NOT_ALLOCATABLE',
        line: { ...baseLine, skuCode: 'SKU-CS' },
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-CS',
            expenseCategory: null,
            amountCents: 1000n,
          },
        ],
      },
      {
        expectedCode: 'CREDIT_EXCEEDS_ORIGINAL',
        line: {
          lineId: 'CL-1',
          costBasisCents: -600n,
          skuCode: 'SKU-A',
          correctsLineId: 'ORIG-1',
        },
        splits: [
          {
            splitNo: 1,
            kind: 'PROJECT_MATERIAL',
            projectId: 'PRJ-1',
            expenseCategory: null,
            amountCents: -600n,
          },
        ],
      },
    ];

    expect(scenarios).toHaveLength(10);
    for (const sc of scenarios) {
      const violations = validateSplitAllocation(sc.line, sc.splits, sc.ctx ?? baseCtx);
      expect(violations.map((v) => v.code)).toEqual([sc.expectedCode]);
    }
  });

  it('reproduces 40/40/20 milestones, spreadAdjustment, VAT symmetry, decimal parsing, price drift, and ROUGHIN_BASKET_DRIFT_ALERT', () => {
    expect(milestoneAmounts(421337n)).toEqual([168534n, 168534n, 84269n]);
    expect(milestoneAmounts(98663n)).toEqual([39465n, 39465n, 19733n]);

    const spread = spreadAdjustment(
      -10000n,
      new Map([
        ['INSTALLATION_WORKS|REDUCED_CY_5', 421337n],
        ['EQUIPMENT_SUPPLY|STANDARD_CY_19', 98663n],
      ]),
    );
    expect(spread.get('EQUIPMENT_SUPPLY|STANDARD_CY_19')).toBe(-1897n);
    expect(spread.get('INSTALLATION_WORKS|REDUCED_CY_5')).toBe(-8103n);

    expect(lineVatCents(168534n, 500n)).toBe(8427n);
    expect(lineVatCents(-168534n, 500n)).toBe(-8427n);
    expect(lineNetCents(1500n, 1001n)).toBe(1502n);

    expect(parseDecimalToCents('12.5')).toBe(1250n);
    expect(parseDecimalToCents('-3,07')).toBe(-307n);
    expect(formatCents(-307n)).toBe('-3.07');
    expect(parseDecimalToMilli('2.375')).toBe(2375n);

    // Price Drift boundary & clamp
    const driftExact = computePriceDriftBps({ netCents: 1050n, quantityMilli: 1000n }, 1000n);
    expect(driftExact).toBe(500n);
    expect(isDriftAlert(driftExact, 500n)).toBe(true);
    expect(
      computePriceDriftBps({ netCents: 500_000_000n, quantityMilli: 1000n }, 1n),
    ).toBe(MAX_DRIFT_BPS);

    // Rough-in basket benchmark alert
    const rules = createTv01Rules(); // roughin_basket_drift_threshold_bps = 1000
    const calm = evaluateRoughinBasketBenchmark({
      projectId: 'PRJ_A',
      actualSparkreceiptRoughinCents: 108000n,
      graphExpectedRoughinCents: 100000n, // 10800 bps -> deviation 800 <= 1000
      rules,
    });
    expect(calm.isDriftAlert).toBe(false);
    expect(calm.signals).toHaveLength(0);

    const drift = evaluateRoughinBasketBenchmark({
      projectId: 'PRJ_A1',
      actualSparkreceiptRoughinCents: 125000n,
      graphExpectedRoughinCents: 100000n, // 12500 bps vs comparator 10800 -> deviation 1700 > 1000
      comparatorProjectId: 'PRJ_A',
      comparatorRatioBps: 10800,
      rules,
    });
    expect(drift.isDriftAlert).toBe(true);
    expect(drift.interruptFieldShifts).toBe(false);
    expect(drift.signals).toEqual([
      expect.objectContaining({
        code: 'ROUGHIN_BASKET_DRIFT_ALERT',
        severity: 'DECISION_SIGNAL',
      }),
    ]);
  });
});
