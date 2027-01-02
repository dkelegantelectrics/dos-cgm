// @invariant [INV-01], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08], [INV-09]
// @contract [CTR-02], [CTR-04], [CTR-06], [CTR-07], [CTR-08]
import { describe, expect, it } from 'vitest';
import {
  BudgetAllocationSnapshotSchema,
  findZeroCentsViolations,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import {
  appendApprovedLinesToBudget,
  appendLedgerTransactions,
  applyCalibrationGrant,
  buildProjectBudgetFromSnapshot,
  computeDefectRatesBps,
  computeFieldEmployeeMonthlyPayroll,
  computeItrMonthlyPayroll,
  computeLossAttributionMatrix,
  computeReworkCostCents,
  createEmptyLedgerState,
  evaluateMonthlyEscalationBand,
  evaluateReworkEvent,
  getEmployeeBucketBalances,
  lockLedgerPeriod,
  markProjectTechnicalHandover,
  parseRulesParameters,
  projectMyPayCard,
  projectStatutoryAccountingJournal,
  releaseMilestoneHold,
  scoreReworkCandidates,
  settleProjectEopAndSweep,
  stripReworkEconomicsForEngineering,
  sumPocketVector,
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

describe('TV-01 Full Two-Month Lifecycle (03 §10.1: 2026-10 & 2026-11, D1..D21, 520000n -> 540500n)', () => {
  it('executes D1..D21 across 2026-10 and 2026-11, reproducing every slip, rework rank, escrow release, EoP share, and settled pocket to the cent', () => {
    const rules = createTv01Rules();

    // -----------------------------------------------------------------------
    // 1. Day 0 -> D6 (EXT-01) -> D7 (CALIBRATION_GRANT) -> D14 (REC-01)
    // -----------------------------------------------------------------------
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

    const day0Budget = buildProjectBudgetFromSnapshot(day0Snapshot, rules);
    expect(day0Budget.netRevenueCents).toBe(520000n);
    expect(day0Budget.pockets.P7_MARGIN).toBe(78490n);

    // D6: EXT-01 (+12000n labor 2400 tenths + 6000n material at cost) -> 538000n
    const afterExt01 = appendApprovedLinesToBudget(
      day0Budget,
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

    // D7: CALIBRATION_GRANT (+1200 tenths, 4000n P3_BUFFER_AWP -> P2_MOTIVATION[STAGE_4_DB_ENCLOSURES])
    const afterGrant = applyCalibrationGrant(afterExt01, {
      stage: 'STAGE_4_DB_ENCLOSURES',
      grantNormMinutesTenths: 1200,
      amountCents: 4000n,
      approvedByDirector: true,
      approvedByRole: 'DIRECTOR',
      approvalStatus: 'APPROVED',
      reason: 'DB relay density calibration on EST-201',
    });

    // D14: REC-01 (CLIENT_RECOVERY +2500n STAGE_1_BOXES, 288 tenths) -> 540500n
    const plannedBudget = appendApprovedLinesToBudget(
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
    expect(plannedBudget.netRevenueCents).toBe(540500n);
    expect(plannedBudget.pockets.P7_MARGIN).toBe(79246n);

    // -----------------------------------------------------------------------
    // 2. D16: Rework Defect Rates, rework_advisor Matrix & ENGINEERING_VIEW
    // -----------------------------------------------------------------------
    const defectRates = computeDefectRatesBps({
      defectQtyMilli: 6000,
      batchQtyMilli: 80000,
      nodeTotalQtyMilli: 100000,
    });
    expect(defectRates).toEqual({
      batchDefectRateBps: 750,
      nodeTotalDefectRateBps: 600,
    });

    const cReworkCents = computeReworkCostCents(
      432,
      rules.standard_hour_rate_cents,
      10000,
    );
    expect(cReworkCents).toBe(1440n);

    const directorAdvisorScores = scoreReworkCandidates({
      reworkId: 'RWK-TV01-D16',
      wReworkMinutesTenths: 432,
      cReworkCents,
      faultMilestoneHeldCents: 2750n,
      rules,
      candidates: [
        {
          candidateEmployeeId: 'EMP_AE_1',
          queue: 'REWORK_ASSIGNEE',
          hasSameSite: true,
          hasGradeFit: false,
          hasGradeMismatch: true,
          hasCriticalPathRisk: true,
        },
        {
          candidateEmployeeId: 'EMP_EM_2',
          queue: 'REWORK_ASSIGNEE',
          hasSameSite: false,
          hasGradeFit: true,
          offSiteTravelKm: 18,
          hasZeroDefectActive: true,
        },
        {
          candidateEmployeeId: 'EMP_E_1',
          queue: 'REWORK_ASSIGNEE',
          hasSameSite: true,
          hasGradeFit: true,
        },
        {
          candidateEmployeeId: 'EMP_EM_1',
          queue: 'SELF_REWORK',
          hasSameSite: false,
          hasGradeFit: true,
          hasBusyOtherSite: true,
        },
      ],
    });

    expect(
      directorAdvisorScores.map((s) => ({
        rank: s.rank,
        id: s.candidateEmployeeId,
        queue: s.queue,
        score: s.score,
        selectable: s.selectable,
        flags: s.flags,
        netEffect: s.netCompanyEffectCents,
      })),
    ).toEqual([
      {
        rank: 1,
        id: 'EMP_EM_1',
        queue: 'SELF_REWORK',
        score: 105000,
        selectable: false,
        flags: ['GRADE_FIT', 'BUSY_OTHER_SITE'],
        netEffect: 0n,
      },
      {
        rank: 2,
        id: 'EMP_E_1',
        queue: 'REWORK_ASSIGNEE',
        score: 25000,
        selectable: true,
        flags: ['SAME_SITE', 'GRADE_FIT'],
        netEffect: 0n,
      },
      {
        rank: 3,
        id: 'EMP_EM_2',
        queue: 'REWORK_ASSIGNEE',
        score: 400,
        selectable: true,
        flags: ['GRADE_FIT', 'OFF_SITE_TRAVEL', 'ZERO_DEFECT_ACTIVE'],
        netEffect: -72n,
      },
      {
        rank: 4,
        id: 'EMP_AE_1',
        queue: 'REWORK_ASSIGNEE',
        score: -8000,
        selectable: true,
        flags: ['SAME_SITE', 'GRADE_MISMATCH', 'CRITICAL_PATH_RISK'],
        netEffect: 0n,
      },
    ]);

    const engineeringAdvisorView =
      stripReworkEconomicsForEngineering(directorAdvisorScores);
    expect(findZeroCentsViolations(engineeringAdvisorView)).toEqual([]);
    for (const row of engineeringAdvisorView) {
      expect('payoutCents' in row).toBe(false);
      expect('deductCents' in row).toBe(false);
      expect('netCompanyEffectCents' in row).toBe(false);
      expect('gradeMismatchCostCents' in row).toBe(false);
    }

    // -----------------------------------------------------------------------
    // 3. Period 2026-10 Field Payroll: EMP_AE_1, EMP_EM_1, EMP_E_1
    // -----------------------------------------------------------------------

    // EMP_AE_1: B1=30000n (1200m), P1=36000n (12000/16000/8000), E1=6000n (2000/2667/1333), ZDB=400n
    const aeOct = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_AE_1',
      periodKey: '2026-10',
      mode: 'LIVE',
      employeeTrustLevel: 'HIGH_TRUST_BENCHMARK',
      baseDailyRateCents: 12000n,
      rules,
      shifts: [
        {
          date: '2026-10-05',
          projectId: 'TV01_PRJ',
          normMaturityStatus: 'LIVE_VALIDATED',
          workedMinutes: 480,
        },
        {
          date: '2026-10-06',
          projectId: 'TV01_PRJ',
          normMaturityStatus: 'LIVE_VALIDATED',
          workedMinutes: 480,
        },
        {
          date: '2026-10-27',
          projectId: 'TV01_PRJ',
          normMaturityStatus: 'LIVE_VALIDATED',
          workedMinutes: 240,
        },
      ],
      tasks: [
        {
          taskId: 'T1_AE_EST101',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 6000,
          crewSplitBps: 6000,
          milestonePassedInPeriod: true, // D10 HOLD_RELEASE = 1000n
          streakBeforeSubmission: 9,
        },
        {
          taskId: 'T2_AE_EST201_P1',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_4_DB_ENCLOSURES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 4800,
          milestonePassedInPeriod: true, // D18 HOLD_RELEASE = 2667n
          streakBeforeSubmission: 9,
        },
        {
          taskId: 'T3_AE_EST201_P2',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_4_DB_ENCLOSURES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 2400, // 1200 base + 1200 CALIBRATION_GRANT
          milestonePassedInPeriod: true, // D18 HOLD_RELEASE = 1333n
          streakBeforeSubmission: 11, // >= 10 -> ZDB = floor(8000 * 500 / 10000) = 400n
          completesNodeFirstPass: true,
        },
      ],
    });

    expect(aeOct.workedMinutes).toBe(1200);
    expect(aeOct.baseWorkedCents).toBe(30000n);
    expect(aeOct.pieceCents).toBe(36000n);
    expect(aeOct.excessCents).toBe(6000n);
    expect(aeOct.taskBreakdowns.map((t) => t.excessShareCents)).toEqual([
      2000n,
      2667n,
      1333n,
    ]);
    expect(aeOct.taskBreakdowns.map((t) => t.inPeriodHoldReleaseCents)).toEqual([
      1000n,
      2667n,
      1333n,
    ]);
    expect(aeOct.heldExcessCents).toBe(0n);
    expect(aeOct.zeroDefectAvailCents).toBe(400n);
    expect(aeOct.payableCents).toBe(36400n);
    expect(aeOct.employerBurdenCents).toBe(10920n);
    expect(aeOct.monthlyPieceToBaseBps).toBe(12000);

    // Calibration grant invariant: without +1200 tenths on T3, E = 2000n (delta = 4000n)
    const aeWithoutGrant = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_AE_1',
      periodKey: '2026-10',
      employeeTrustLevel: 'HIGH_TRUST_BENCHMARK',
      baseDailyRateCents: 12000n,
      rules,
      shifts: [
        { projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 1200 },
      ],
      tasks: [
        {
          taskId: 'T1_AE_EST101',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 6000,
          crewSplitBps: 6000,
        },
        {
          taskId: 'T2_AE_EST201_P1',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_4_DB_ENCLOSURES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 4800,
        },
        {
          taskId: 'T3_AE_EST201_P2_NO_GRANT',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_4_DB_ENCLOSURES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 1200,
        },
      ],
    });
    expect(aeWithoutGrant.excessCents).toBe(2000n);
    expect(aeOct.excessCents - aeWithoutGrant.excessCents).toBe(4000n);

    // EMP_EM_1: B1=42500n (2400m), P1=48000n (24000/24000), E1=5500n (2750/2750), REWORK=-1440n, HOLD_RELEASE=1375+1310
    const emOct = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_EM_1',
      periodKey: '2026-10',
      mode: 'LIVE',
      employeeTrustLevel: 'STANDARD_TRUST',
      baseDailyRateCents: 8500n,
      rules,
      initialZeroDefectStreak: 4,
      shifts: [
        { date: '2026-10-05', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
        { date: '2026-10-06', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
        { date: '2026-10-07', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
        { date: '2026-10-08', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
        { date: '2026-10-09', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
      ],
      tasks: [
        {
          taskId: 'T1_EM_EST101',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 7200, // 2400 + 1800 + 3000 = 7200 -> 24000n
          milestonePassedInPeriod: true, // D10 HOLD_RELEASE = 1375n
        },
        {
          taskId: 'T2_EM_EST102',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_1_BOXES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 7200, // 5760 + 1440 = 7200 -> 24000n
          inPeriodReworkId: 'RWK-TV01-D16',
          inPeriodReworkDeductCents: 1440n, // 2750n -> 1310n
          inPeriodReworkApproval: {
            status: 'APPROVED',
            actorRole: 'DIRECTOR',
            reason: 'EMP_EM_1 busy on other site; assigned to EMP_E_1 on site',
          },
          milestonePassedInPeriod: true, // D16 AFTER_PLASTER HOLD_RELEASE = 1310n
        },
      ],
    });

    expect(emOct.workedMinutes).toBe(2400);
    expect(emOct.baseWorkedCents).toBe(42500n);
    expect(emOct.pieceCents).toBe(48000n);
    expect(emOct.excessCents).toBe(5500n);
    expect(emOct.taskBreakdowns.map((t) => t.excessShareCents)).toEqual([2750n, 2750n]);
    expect(emOct.taskBreakdowns[0]?.inPeriodHoldReleaseCents).toBe(1375n);
    expect(emOct.taskBreakdowns[1]?.inPeriodReworkDeductCents).toBe(1440n);
    expect(emOct.taskBreakdowns[1]?.inPeriodHoldReleaseCents).toBe(1310n);
    expect(emOct.heldExcessCents).toBe(0n);
    expect(emOct.endingZeroDefectStreak).toBe(0);
    expect(emOct.payableCents).toBe(46560n);
    expect(emOct.employerBurdenCents).toBe(13968n);
    expect(emOct.monthlyPieceToBaseBps).toBe(11294);

    // EMP_E_1: B1=36250n (1740m), P1=46400n, E1=10150n (5250/1750/315/210/2625), HELD=656n (EST-301)
    const eShiftsOct = [
      { date: '2026-10-07', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED' as const, workedMinutes: 480 },
      { date: '2026-10-08', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED' as const, workedMinutes: 480 },
      { date: '2026-10-12', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED' as const, workedMinutes: 240 },
      { date: '2026-10-26', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED' as const, workedMinutes: 120 },
      { date: '2026-10-30', projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED' as const, workedMinutes: 420 },
    ];
    const eTasksWithoutRework = [
      {
        taskId: 'T1_E_EST101',
        projectId: 'TV01_PRJ',
        stage: 'STAGE_3_CABLING' as const,
        taskOriginKind: 'BASE_CONTRACT' as const,
        normMaturityStatus: 'LIVE_VALIDATED' as const,
        acceptedNormMinutesTenths: 7200, // 24000n
        milestonePassedInPeriod: true, // D10 HOLD_RELEASE = 2625n
      },
      {
        taskId: 'T2_E_EXT01',
        projectId: 'TV01_PRJ',
        stage: 'STAGE_3_CABLING' as const,
        taskOriginKind: 'EXTRA_WORK' as const,
        normMaturityStatus: 'LIVE_VALIDATED' as const,
        acceptedNormMinutesTenths: 2400, // 8000n, hold 0
      },
      {
        taskId: 'T4_E_REC01',
        projectId: 'TV01_PRJ',
        stage: 'STAGE_1_BOXES' as const,
        taskOriginKind: 'CLIENT_RECOVERY' as const,
        normMaturityStatus: 'LIVE_VALIDATED' as const,
        acceptedNormMinutesTenths: 288, // 960n, hold 0
      },
      {
        taskId: 'T5_E_EST301',
        projectId: 'TV01_PRJ',
        stage: 'STAGE_5_SECOND_FIX' as const,
        taskOriginKind: 'BASE_CONTRACT' as const,
        normMaturityStatus: 'LIVE_VALIDATED' as const,
        acceptedNormMinutesTenths: 3600, // 12000n, hold 2500 bps -> 656n
        milestonePassedInPeriod: false,
      },
    ];

    const eOct = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_1',
      periodKey: '2026-10',
      mode: 'LIVE',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: eShiftsOct,
      tasks: [
        eTasksWithoutRework[0]!,
        eTasksWithoutRework[1]!,
        {
          taskId: 'T3_E_RWK_D16',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_1_BOXES',
          taskOriginKind: 'REWORK',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 432, // 1440n, hold 0
        },
        eTasksWithoutRework[2]!,
        eTasksWithoutRework[3]!,
      ],
    });

    expect(eOct.workedMinutes).toBe(1740);
    expect(eOct.baseWorkedCents).toBe(36250n);
    expect(eOct.pieceCents).toBe(46400n);
    expect(eOct.excessCents).toBe(10150n);
    expect(eOct.taskBreakdowns.map((t) => t.excessShareCents)).toEqual([
      5250n,
      1750n,
      315n,
      210n,
      2625n,
    ]);
    expect(eOct.taskBreakdowns[0]?.inPeriodHoldReleaseCents).toBe(2625n);
    expect(eOct.heldExcessCents).toBe(656n);
    expect(eOct.payableCents).toBe(45744n);
    expect(eOct.employerBurdenCents).toBe(13723n);
    expect(eOct.monthlyPieceToBaseBps).toBe(12800);

    // Marginal cost M of REWORK_ASSIGNEE on EMP_E_1: E_without = 8710n, E_with = 10150n => M = 1440n = D
    const eOctWithoutRework = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_1',
      periodKey: '2026-10',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: eShiftsOct,
      tasks: eTasksWithoutRework,
    });
    expect(eOctWithoutRework.excessCents).toBe(8710n);

    const d16ReworkEval = evaluateReworkEvent({
      reworkId: 'RWK-TV01-D16',
      projectId: 'TV01_PRJ',
      originProjectId: 'TV01_PRJ',
      periodKey: '2026-10',
      cause: 'SELF_DEFECT',
      queue: 'REWORK_ASSIGNEE',
      wReworkMinutesTenths: 432,
      standardHourRateCents: rules.standard_hour_rate_cents,
      conditionsBps: 10000,
      faultEmployeeId: 'EMP_EM_1',
      faultEmployeeStreakBefore: 4,
      faultMilestoneHeldCents: 2750n,
      assigneeEmployeeId: 'EMP_E_1',
      assigneeGrossWithReworkCents: eOct.totalEarnedGrossCents,
      assigneeGrossWithoutReworkCents: eOctWithoutRework.totalEarnedGrossCents,
      status: 'APPROVED',
      approvedByRole: 'DIRECTOR',
      reason: 'EMP_EM_1 busy on other site; assigned to EMP_E_1 on site',
    });
    expect(d16ReworkEval.deductedFromHeldCents).toBe(1440n);
    expect(d16ReworkEval.debtOpenedCents).toBe(0n);
    expect(d16ReworkEval.assigneeMarginalCents).toBe(1440n);
    expect(d16ReworkEval.returnedToBufferCents).toBe(0n);
    expect(d16ReworkEval.bufferDeltaCents).toBe(0n);
    expect(d16ReworkEval.faultEmployeeStreakAfter).toBe(0);

    // 2026-10 Field totals
    const octFieldPayable = aeOct.payableCents + emOct.payableCents + eOct.payableCents;
    const octFieldBurden =
      aeOct.employerBurdenCents + emOct.employerBurdenCents + eOct.employerBurdenCents;
    const octFieldHeld =
      aeOct.heldExcessCents + emOct.heldExcessCents + eOct.heldExcessCents;
    expect(octFieldPayable).toBe(128704n);
    expect(octFieldBurden).toBe(38611n);
    expect(octFieldHeld).toBe(656n);

    // -----------------------------------------------------------------------
    // 4. Period 2026-10 ITR Payroll: EMP_EE_1 & EMP_SUP_1
    // -----------------------------------------------------------------------
    const eeOct = computeItrMonthlyPayroll({
      employeeId: 'EMP_EE_1',
      role: 'EE',
      periodKey: '2026-10',
      hourlyRateCents: 3000n,
      timeEntries: [
        {
          entryId: 'ITR-EE-1',
          minutes: 60,
          costTarget: 'P5_ENG_SUPERVISION',
          projectId: 'TV01_PRJ',
          artifactRef: 'TEST_PROTO_EST201_ELECTRICAL_TEST',
        },
      ],
      qualityBonus: {
        coefficientBps: 10000,
        approvalStatus: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'First-pass EAC relay test and zero uncommunicated changes',
      },
      rules,
    });
    expect(eeOct.itrPayCents).toBe(3000n);
    expect(eeOct.itrQualityBonusCents).toBe(450n);
    expect(eeOct.payableCents).toBe(3450n);
    expect(eeOct.employerBurdenCents).toBe(1035n);

    const supOct = computeItrMonthlyPayroll({
      employeeId: 'EMP_SUP_1',
      role: 'SUPERVISOR',
      periodKey: '2026-10',
      hourlyRateCents: 1800n,
      timeEntries: [
        {
          entryId: 'ITR-SUP-1',
          minutes: 90,
          costTarget: 'P5_ENG_SUPERVISION',
          projectId: 'TV01_PRJ',
          artifactRef: 'CONTOUR_B_TV01_OCT',
        },
      ],
      qualityBonus: {
        coefficientBps: 10000,
        approvalStatus: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'Zero escaped QA defects and 100% SLA compliance',
      },
      rules,
    });
    expect(supOct.itrPayCents).toBe(2700n);
    expect(supOct.itrQualityBonusCents).toBe(405n);
    expect(supOct.payableCents).toBe(3105n);
    expect(supOct.employerBurdenCents).toBe(931n);

    const totalItrPayable = eeOct.payableCents + supOct.payableCents;
    const totalItrBurden = eeOct.employerBurdenCents + supOct.employerBurdenCents;
    expect(totalItrPayable).toBe(6555n);
    expect(totalItrBurden).toBe(1966n);

    // -----------------------------------------------------------------------
    // 5. Append-Only Sub-Ledger Lock of 2026-10 & D21 ESCROW_RELEASE in 2026-11
    // -----------------------------------------------------------------------
    let ledger = createEmptyLedgerState();
    ledger = appendLedgerTransactions(ledger, [
      ...aeOct.ledgerTransactions,
      ...emOct.ledgerTransactions,
      ...eOct.ledgerTransactions,
      {
        id: 'TX-PAYOUT-2026-10-AE',
        employeeId: 'EMP_AE_1',
        projectId: null,
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'PAYOUT',
        amountCents: -aeOct.payableCents,
        sourceRef: 'BANK_RUN_2026_10',
        rulesVersionId: 'RV_ACTIVE',
      },
      {
        id: 'TX-PAYOUT-2026-10-EM',
        employeeId: 'EMP_EM_1',
        projectId: null,
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'PAYOUT',
        amountCents: -emOct.payableCents,
        sourceRef: 'BANK_RUN_2026_10',
        rulesVersionId: 'RV_ACTIVE',
      },
      {
        id: 'TX-PAYOUT-2026-10-E',
        employeeId: 'EMP_E_1',
        projectId: null,
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'PAYOUT',
        amountCents: -eOct.payableCents,
        sourceRef: 'BANK_RUN_2026_10',
        rulesVersionId: 'RV_ACTIVE',
      },
    ]);

    expect(getEmployeeBucketBalances(ledger, 'EMP_E_1')).toEqual({
      AVAILABLE: 0n,
      HELD: 656n,
      DEBT: 0n,
    });

    ledger = lockLedgerPeriod(ledger, '2026-10');
    expect(() =>
      appendLedgerTransactions(ledger, [
        {
          id: 'TX-LATE-MUTATION',
          employeeId: 'EMP_E_1',
          periodKey: '2026-10',
          bucket: 'AVAILABLE',
          txType: 'BASE_ACCRUAL',
          amountCents: 100n,
          sourceRef: 'ILLEGAL',
          rulesVersionId: 'RV_ACTIVE',
        },
      ]),
    ).toThrow(/HistoricalFreezeError/);

    // D21 (2026-11-02): FINAL_HANDOVER closes EST-301 Contour B -> ESCROW_RELEASE = 656n for EMP_E_1
    const handover = markProjectTechnicalHandover({
      projectId: 'TV01_PRJ',
      eopSettlementStatus: 'NOT_ELIGIBLE',
    });
    expect(handover.eopSettlementStatus).toBe('PENDING_MONTH_CLOSE');
    expect(handover.immediateEopBonusPayoutCents).toBe(0n);

    const eEscrowRelease = releaseMilestoneHold(ledger, {
      txIdPrefix: 'TX-ESCROW-REL-2026-11-E',
      employeeId: 'EMP_E_1',
      projectId: 'TV01_PRJ',
      accrualPeriodKey: '2026-10',
      releasePeriodKey: '2026-11',
      amountCents: 656n,
      sourceRef: 'T5_E_EST301_FINAL_HANDOVER',
      rulesVersionId: 'RV_ACTIVE',
    });
    expect(eEscrowRelease.releaseTxType).toBe('ESCROW_RELEASE');
    expect(eEscrowRelease.isPriorPeriodEscrowRelease).toBe(true);
    ledger = eEscrowRelease.nextState;
    expect(getEmployeeBucketBalances(ledger, 'EMP_E_1')).toEqual({
      AVAILABLE: 656n,
      HELD: 0n,
      DEBT: 0n,
    });

    // -----------------------------------------------------------------------
    // 6. Period 2026-11 Field Payroll: EMP_EM_1 & EMP_E_1
    // -----------------------------------------------------------------------
    const emNov = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_EM_1',
      periodKey: '2026-11',
      mode: 'LIVE',
      employeeTrustLevel: 'STANDARD_TRUST',
      baseDailyRateCents: 8500n,
      rules,
      shifts: [
        {
          date: '2026-11-02',
          projectId: 'TV01_PRJ',
          normMaturityStatus: 'LIVE_VALIDATED',
          workedMinutes: 480,
        },
      ],
      tasks: [
        {
          taskId: 'T6_EM_EST301_P2',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_5_SECOND_FIX',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 3600, // 12000n, E2 = 3500n, initialHeld = 875n released in 2026-11
          milestonePassedInPeriod: true,
        },
      ],
    });
    expect(emNov.baseWorkedCents).toBe(8500n);
    expect(emNov.pieceCents).toBe(12000n);
    expect(emNov.excessCents).toBe(3500n);
    expect(emNov.inPeriodHoldReleaseCents).toBe(875n);
    expect(emNov.heldExcessCents).toBe(0n);
    expect(emNov.payableCents).toBe(12000n);
    expect(emNov.employerBurdenCents).toBe(3600n);

    const eNov = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_1',
      periodKey: '2026-11',
      mode: 'LIVE',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [],
      tasks: [],
      priorEscrowReleases: [
        {
          projectId: 'TV01_PRJ',
          accrualPeriodKey: '2026-10',
          amountCents: 656n,
          sourceRef: 'T5_E_EST301',
        },
      ],
    });
    expect(eNov.workedMinutes).toBe(0);
    expect(eNov.baseWorkedCents).toBe(0n);
    expect(eNov.pieceCents).toBe(0n);
    expect(eNov.escrowReleaseCents).toBe(656n);
    expect(eNov.payableCents).toBe(656n);
    expect(eNov.employerBurdenCents).toBe(196n);

    // Cumulative actuals before EoP bonus
    const actualBwpBeforeEop =
      aeOct.baseWorkedCents +
      emOct.baseWorkedCents +
      eOct.baseWorkedCents +
      emNov.baseWorkedCents +
      eNov.baseWorkedCents;
    const actualMotivationBeforeEop =
      (aeOct.payableCents - aeOct.baseWorkedCents) +
      (emOct.payableCents - emOct.baseWorkedCents) +
      (eOct.payableCents - eOct.baseWorkedCents) +
      (emNov.payableCents - emNov.baseWorkedCents) +
      (eNov.payableCents - eNov.baseWorkedCents);
    const actualTaxesBeforeEop =
      octFieldBurden +
      emNov.employerBurdenCents +
      eNov.employerBurdenCents +
      totalItrBurden;

    expect(actualBwpBeforeEop).toBe(117250n);
    expect(actualMotivationBeforeEop).toBe(24110n);
    expect(actualBwpBeforeEop + actualMotivationBeforeEop).toBe(141360n);
    expect(actualTaxesBeforeEop).toBe(44373n);

    // -----------------------------------------------------------------------
    // 7. 2026-11-30 EoP Bonus Gate & Closing Sweep -> SETTLED Waterfall
    // -----------------------------------------------------------------------
    const eopSettled = settleProjectEopAndSweep({
      projectId: 'TV01_PRJ',
      eopSettlementStatus: handover.eopSettlementStatus,
      netRevenueCents: plannedBudget.netRevenueCents,
      plannedBwpCents: plannedBudget.pockets.P1_BWP,
      plannedMotivationCents: plannedBudget.pockets.P2_MOTIVATION,
      actualBeforeSweep: {
        P0_MATERIALS: 206000n,
        P1_BWP: actualBwpBeforeEop,
        P2_MOTIVATION: actualMotivationBeforeEop,
        P3_BUFFER_AWP: plannedBudget.pockets.P3_BUFFER_AWP + d16ReworkEval.bufferDeltaCents,
        P4_TAXES: actualTaxesBeforeEop,
        P5_ENG_SUPERVISION: totalItrPayable,
        P6_COMPANY_EXPENSES: plannedBudget.pockets.P6_COMPANY_EXPENSES,
      },
      crewPieceworkWeights: [
        { id: 'EMP_AE_1', weight: aeOct.pieceCents }, // 36000n
        { id: 'EMP_EM_1', weight: emOct.pieceCents + emNov.pieceCents }, // 60000n
        { id: 'EMP_E_1', weight: eOct.pieceCents + eNov.pieceCents }, // 46400n
      ],
      rules,
      approvedByDirector: true,
      approvedByRole: 'DIRECTOR',
      approvalStatus: 'APPROVED',
      reason: 'Final handover complete and direct labor within planned envelope',
    });

    expect(eopSettled.conditionMet).toBe(true);
    expect(eopSettled.actualDirectLaborCents).toBe(141360n);
    expect(eopSettled.plannedBwpPlusMotivationCents).toBe(142329n);
    expect(eopSettled.remainingBufferBeforeSweepCents).toBe(9696n);
    expect(eopSettled.intermediateP7MarginCents).toBe(79688n);
    expect(eopSettled.poolCents).toBe(4848n);
    expect(eopSettled.wagesCents).toBe(3729n);
    expect(eopSettled.burdenCents).toBe(1118n);
    expect(eopSettled.drawCents).toBe(4847n);
    expect(eopSettled.sweptToMarginCents).toBe(4849n);
    expect([
      eopSettled.crewSharesByEmployee.get('EMP_AE_1'),
      eopSettled.crewSharesByEmployee.get('EMP_EM_1'),
      eopSettled.crewSharesByEmployee.get('EMP_E_1'),
    ]).toEqual([943n, 1571n, 1215n]);

    expect(eopSettled.eopSettlementStatus).toBe('SETTLED');
    expect(eopSettled.settledPockets).toEqual({
      P0_MATERIALS: 206000n,
      P1_BWP: 117250n,
      P2_MOTIVATION: 27839n,
      P3_BUFFER_AWP: 0n,
      P4_TAXES: 45491n,
      P5_ENG_SUPERVISION: 6555n,
      P6_COMPANY_EXPENSES: 52828n,
      P7_MARGIN: 84537n,
    });
    expect(sumPocketVector(eopSettled.settledPockets)).toBe(540500n);

    // P7_MARGIN exact trajectory: 78490n -> 79246n -> 79688n -> 84537n
    expect([
      day0Budget.pockets.P7_MARGIN,
      plannedBudget.pockets.P7_MARGIN,
      eopSettled.intermediateP7MarginCents,
      eopSettled.settledPockets.P7_MARGIN,
    ]).toEqual([78490n, 79246n, 79688n, 84537n]);

    // -----------------------------------------------------------------------
    // 8. Projections ([CTR-06] CyBooks, My Pay) & Analytics Slices 2 & 5
    // -----------------------------------------------------------------------
    const octJournal = projectStatutoryAccountingJournal('PRUN_2026_10', [
      aeOct,
      emOct,
      eOct,
      eeOct,
      supOct,
    ]);
    expect(octJournal).toHaveLength(5);
    for (const row of octJournal) {
      expect(
        row.guaranteed_hourly_pay_cents + row.net_approved_period_bonus_cents,
      ).toBe(row.gross_cents);
    }

    const emMyPay = projectMyPayCard({
      payrollRunId: 'PRUN_2026_10',
      payrollStatus: 'LOCKED',
      fieldSessionMode: 'BYOD_PERSONAL_PWA',
      viewerEmployeeId: 'EMP_EM_1',
      slip: emOct,
    });
    expect(emMyPay).not.toBeNull();
    expect(emMyPay?.curtainMaskedByDefault).toBe(true);
    expect(emMyPay?.curtainPlaceholder).toBe('•••• €');
    expect(emMyPay?.guaranteedHourlyPayCents).toBe(42500n);
    expect(emMyPay?.approvedBonusToPayCents).toBe(5500n);
    expect(emMyPay?.reworkCostDeductedFromBonusCents).toBe(1440n);
    expect(emMyPay?.payableCents).toBe(46560n);

    const lossMatrix = computeLossAttributionMatrix({
      calibrationBufferCents: 4000n,
      reworkGrossCents: 1440n,
      reworkCoveredByHeldCents: 1440n,
      gradeMismatchCostCents: 0n,
      clientRecoveryRevenueCents: 2500n,
      clientRecoveryDirectLaborCents: 960n,
      uncommunicatedChangeCents: 0n,
    });
    expect(lossMatrix).toEqual({
      calibrationBufferCents: 4000n,
      reworkCostGrossCents: 1440n,
      reworkCostNetOverrunCents: 0n,
      gradeMismatchCostCents: 0n,
      clientRecoveryRevenueCents: 2500n,
      clientRecoveryDirectLaborCents: 960n,
      clientRecoveryNetCents: 1540n,
      uncommunicatedChangeCents: 0n,
      unrecoveredDebtWriteOffCents: 0n,
    });

    expect(evaluateMonthlyEscalationBand(aeOct.monthlyPieceToBaseBps, rules)).toBe('GREEN');
    expect(evaluateMonthlyEscalationBand(emOct.monthlyPieceToBaseBps, rules)).toBe('GREEN');
    expect(evaluateMonthlyEscalationBand(eOct.monthlyPieceToBaseBps, rules)).toBe('GREEN');
  });
});
