// @invariant [INV-01], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08], [INV-09]
// @contract [CTR-02], [CTR-04], [CTR-06], [CTR-07], [CTR-08]
import { describe, expect, it } from 'vitest';
import type { RulesParameters } from '@dos-cgm/snapshots';
import {
  LEDGER_TX_TYPES,
  LedgerBucketInvariantError,
  allocateQuoteLineToPockets,
  appendLedgerTransactions,
  appendReversingLedgerTransaction,
  assertShadowRunAdmission,
  computeFieldEmployeeMonthlyPayroll,
  createEmptyLedgerState,
  evaluateReworkEvent,
  getEmployeeBucketBalances,
  markProjectTechnicalHandover,
  parseRulesParameters,
  projectMyPayCard,
  settleProjectEopAndSweep,
  sumPocketVector,
} from '@dos-cgm/engine';

function createBaseRules(overrides?: Partial<RulesParameters>): RulesParameters {
  const base = parseRulesParameters({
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
        STAGE_1_BOXES: 0,
        STAGE_2_CONTAINMENT: 4000,
        STAGE_3_CABLING: 0,
        STAGE_4_DB_ENCLOSURES: 0,
        STAGE_5_SECOND_FIX: 0,
        STAGE_6_TESTING_EAC: 0,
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
  return { ...base, ...overrides };
}

describe('TV-02..TV-07 Reference Vector Suite (03 §10.2)', () => {
  it('TV-02: isolates ESCROW_RELEASE (30000n) above max(B_m=120000n, P_m=115000n) -> 150000n and emits MONTHLY_BASE_TOPUP_SIGNAL + PROJECT_BASE_SUBSIDY_ALERT', () => {
    const rules = createBaseRules();

    // baseDailyRateCents = 10000n (480m): 8 days (3840m) on PRJ_A = 80000n, 4 days (1920m) on PRJ_B = 40000n
    // standard_hour_rate_cents = 2000n: 28500 tenths = 95000n on PRJ_A, 6000 tenths = 20000n on PRJ_B
    const slip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_2',
      periodKey: '2026-11',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [
        { projectId: 'TV02_PRJ_A', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 3840 },
        { projectId: 'TV02_PRJ_B', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 1920 },
      ],
      tasks: [
        {
          taskId: 'TV02_T_A',
          projectId: 'TV02_PRJ_A',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 28500, // 95000n
        },
        {
          taskId: 'TV02_T_B',
          projectId: 'TV02_PRJ_B',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 6000, // 20000n
        },
      ],
      priorEscrowReleases: [
        {
          projectId: 'TV02_PRJ_A',
          accrualPeriodKey: '2026-10',
          amountCents: 30000n,
        },
      ],
    });

    expect(slip.baseWorkedCents).toBe(120000n);
    expect(slip.pieceCents).toBe(115000n);
    expect(slip.baseTopupCents).toBe(5000n);
    expect(slip.escrowReleaseCents).toBe(30000n);
    expect(slip.payableCents).toBe(150000n);
    expect(slip.monthlyPieceToBaseBps).toBe(9583);

    expect(slip.signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'MONTHLY_BASE_TOPUP_SIGNAL',
          severity: 'DECISION_SIGNAL',
          topupCents: 5000n,
        }),
        expect.objectContaining({
          code: 'PROJECT_BASE_SUBSIDY_ALERT',
          severity: 'DECISION_SIGNAL',
          projectId: 'TV02_PRJ_B',
          baseFloorSubsidyCents: 20000n,
        }),
      ]),
    );
  });

  it('TV-03: enforces Buffer Subrogation (M1), active 5000 bps AVAILABLE-only cap -> P3(PRJ_A) (M2), and offboarding 5000 bps cap -> P6 + DEBT_WRITE_OFF (M3)', () => {
    const rules = createBaseRules();

    // Month 1: rework c_rework = 10000n on TV03_PRJ_A, fault HELD = 2000n
    let ledger = createEmptyLedgerState();
    ledger = appendLedgerTransactions(ledger, [
      {
        id: 'TX-M1-HELD-INIT',
        employeeId: 'EMP_EM_3',
        projectId: 'TV03_PRJ_A',
        periodKey: '2026-09',
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: 2000n,
        sourceRef: 'TV03_MILESTONE_1',
        rulesVersionId: 'RV_ACTIVE',
      },
    ]);

    const m1Rework = evaluateReworkEvent({
      reworkId: 'RWK_TV03_M1',
      projectId: 'TV03_PRJ_A',
      originProjectId: 'TV03_PRJ_A',
      periodKey: '2026-09',
      cause: 'SELF_DEFECT',
      queue: 'REWORK_ASSIGNEE',
      cReworkCents: 10000n,
      faultEmployeeId: 'EMP_EM_3',
      faultMilestoneHeldCents: 2000n,
      assigneeEmployeeId: 'EMP_E_1',
      debtRecoveryCapBps: rules.debt_recovery_cap_bps,
      status: 'APPROVED',
      approvedByRole: 'DIRECTOR',
      reason: 'Confirmed box alignment defect on TV03_PRJ_A',
    });

    expect(m1Rework.deductedFromHeldCents).toBe(2000n);
    expect(m1Rework.subrogatedFromBufferCents).toBe(8000n);
    expect(m1Rework.bufferDeltaCents).toBe(-8000n);
    expect(m1Rework.debtOpenedCents).toBe(8000n);
    expect(m1Rework.bonusDebtRecord).toMatchObject({
      originProjectId: 'TV03_PRJ_A',
      openingCents: 8000n,
      remainingCents: 8000n,
      status: 'OPEN',
    });

    ledger = appendLedgerTransactions(ledger, m1Rework.ledgerTransactions);
    expect(getEmployeeBucketBalances(ledger, 'EMP_EM_3')).toEqual({
      AVAILABLE: 0n,
      HELD: 0n,
      DEBT: -8000n,
    });

    // Month 2: active employee on TV03_PRJ_B (TV03_PRJ_A is NOT_ELIGIBLE)
    // B2 = 100000n, P2 = 115000n (34500 tenths @ 2000n/h) => E2 = 15000n.
    // Stage STAGE_2_CONTAINMENT has hold 4000 bps => HELD = 6000n, AVAIL = 9000n.
    const m2Slip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_EM_3',
      periodKey: '2026-10',
      employeeTrustLevel: 'STANDARD_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [
        { projectId: 'TV03_PRJ_B', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 4800 },
      ],
      tasks: [
        {
          taskId: 'TV03_M2_TASK',
          projectId: 'TV03_PRJ_B',
          stage: 'STAGE_2_CONTAINMENT', // 4000 bps hold -> 6000n HELD, 9000n AVAIL
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 34500,
          milestonePassedInPeriod: false,
        },
      ],
      openDebts: [m1Rework.bonusDebtRecord!],
      originProjectStatuses: { TV03_PRJ_A: 'NOT_ELIGIBLE' },
      isOffboarding: false,
      debtApproval: {
        status: 'APPROVED',
        actorRole: 'DIRECTOR',
        reason: 'Approved FIFO bonus debt recovery under 5000 bps cap',
      },
    });

    expect(m2Slip.baseWorkedCents).toBe(100000n);
    expect(m2Slip.pieceCents).toBe(115000n);
    expect(m2Slip.excessCents).toBe(15000n);
    expect(m2Slip.heldExcessCents).toBe(6000n);
    expect(m2Slip.availExcessCents).toBe(9000n);
    expect(m2Slip.debtRecoveryCents).toBe(4500n);
    expect(m2Slip.payableCents).toBe(104500n);
    expect(m2Slip.remainingOpenDebtCents).toBe(3500n);
    expect(m2Slip.projectAllocations[0]?.motivationAccruedCents).toBe(15000n);
    expect(m2Slip.debtRecovery.recoveryRoutings).toEqual([
      expect.objectContaining({
        originProjectId: 'TV03_PRJ_A',
        targetPocket: 'P3_BUFFER_AWP',
        targetProjectId: 'TV03_PRJ_A',
        recoveredCents: 4500n,
      }),
    ]);

    ledger = appendLedgerTransactions(ledger, [
      ...m2Slip.ledgerTransactions,
      {
        id: 'TX-M2-PAYOUT',
        employeeId: 'EMP_EM_3',
        projectId: null,
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'PAYOUT',
        amountCents: -m2Slip.payableCents,
        sourceRef: 'PAYROLL:2026-10',
        rulesVersionId: 'RV_ACTIVE',
      },
    ]);
    expect(getEmployeeBucketBalances(ledger, 'EMP_EM_3')).toEqual({
      AVAILABLE: 0n,
      HELD: 6000n,
      DEBT: -3500n,
    });

    // Month 3: offboarding, TV03_PRJ_A is already SETTLED.
    // B3 = 50000n (2400m @ 10000n), final AVAIL bonus = 2000n (P3 = 52000n => 15600 tenths, hold 0).
    const m3Slip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_EM_3',
      periodKey: '2026-11',
      employeeTrustLevel: 'STANDARD_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [
        { projectId: 'TV03_PRJ_B', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 2400 },
      ],
      tasks: [
        {
          taskId: 'TV03_M3_FINAL_TASK',
          projectId: 'TV03_PRJ_B',
          stage: 'STAGE_3_CABLING', // hold 0 -> AVAIL = 2000n
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 15600,
        },
      ],
      openDebts: m2Slip.debtRecovery.updatedDebts,
      originProjectStatuses: { TV03_PRJ_A: 'SETTLED' },
      isOffboarding: true,
      debtApproval: {
        status: 'APPROVED',
        actorRole: 'DIRECTOR',
        reason: 'Approved final offboarding 5000 bps debt recovery and write-off',
      },
    });

    expect(m3Slip.baseWorkedCents).toBe(50000n);
    expect(m3Slip.availExcessCents).toBe(2000n);
    expect(m3Slip.debtRecoveryCents).toBe(1000n); // unified 5000 bps cap!
    expect(m3Slip.payableCents).toBe(51000n); // 100% base + 50% final bonus!
    expect(m3Slip.unrecoveredLossCents).toBe(2500n);
    expect(m3Slip.remainingOpenDebtCents).toBe(0n);
    expect(m3Slip.debtRecovery.recoveryRoutings).toEqual([
      expect.objectContaining({
        originProjectId: 'TV03_PRJ_A',
        originProjectSettlementStatus: 'SETTLED',
        targetPocket: 'P6_COMPANY_EXPENSES',
        targetProjectId: null,
        recoveredCents: 1000n,
      }),
    ]);
    expect(m3Slip.debtRecovery.writeOffs).toEqual([
      expect.objectContaining({
        originProjectId: 'TV03_PRJ_A',
        unrecoveredLossCents: 2500n,
      }),
    ]);

    ledger = appendLedgerTransactions(ledger, [
      ...m3Slip.ledgerTransactions,
      {
        id: 'TX-M3-PAYOUT',
        employeeId: 'EMP_EM_3',
        projectId: null,
        periodKey: '2026-11',
        bucket: 'AVAILABLE',
        txType: 'PAYOUT',
        amountCents: -m3Slip.payableCents,
        sourceRef: 'PAYROLL:2026-11',
        rulesVersionId: 'RV_ACTIVE',
      },
    ]);
    expect(getEmployeeBucketBalances(ledger, 'EMP_EM_3').DEBT).toBe(0n);
  });

  it('TV-04a & TV-04b: handles UNCOMMUNICATED_CHANGE without worker penalty and conserves two-month pay across verification_cutoff_at (Rule F)', () => {
    const rules = createBaseRules();

    // TV-04a: UNCOMMUNICATED_CHANGE = 3000n
    const tv04a = evaluateReworkEvent({
      reworkId: 'RWK_TV04A',
      projectId: 'TV04_PRJ',
      periodKey: '2026-10',
      cause: 'UNCOMMUNICATED_CHANGE',
      cReworkCents: 3000n,
      faultEmployeeStreakBefore: 12,
    });
    expect(tv04a.deductedFromHeldCents).toBe(0n);
    expect(tv04a.debtOpenedCents).toBe(0n);
    expect(tv04a.resetZeroDefectStreak).toBe(false);
    expect(tv04a.faultEmployeeStreakAfter).toBe(12);
    expect(tv04a.bufferDeltaCents).toBe(-3000n);
    expect(tv04a.signals).toEqual([
      expect.objectContaining({
        code: 'UNCOMMUNICATED_CHANGE',
        severity: 'DECISION_SIGNAL',
      }),
    ]);

    // TV-04b: Month 1 B1=100000n, accepted P1=92000n (27600 tenths), NEED_INSPECTION P_def=18000n (5400 tenths)
    const m1 = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_1',
      periodKey: '2026-10',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [
        { projectId: 'TV04_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 4800 },
      ],
      tasks: [
        {
          taskId: 'TV04B_ACCEPTED_M1',
          projectId: 'TV04_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          qaVerdict: 'APPROVED',
          acceptedNormMinutesTenths: 27600, // 92000n
        },
        {
          taskId: 'TV04B_DEFERRED_M1',
          projectId: 'TV04_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          qaVerdict: 'NEED_INSPECTION',
          acceptedNormMinutesTenths: 5400, // 18000n
        },
      ],
    });

    expect(m1.baseWorkedCents).toBe(100000n);
    expect(m1.pieceCents).toBe(92000n);
    expect(m1.baseTopupCents).toBe(8000n);
    expect(m1.priorBaseTopupOffsetCents).toBe(8000n);
    expect(m1.payableCents).toBe(100000n);
    expect(m1.deferredCarryovers).toEqual([
      expect.objectContaining({
        taskId: 'TV04B_DEFERRED_M1',
        deferredPieceCents: 18000n,
        priorBaseTopupOffsetCents: 8000n,
      }),
    ]);

    // Month 2: B2=100000n, P2=105000n (31500 tenths), deferred task now APPROVED
    const carryover = m1.deferredCarryovers[0]!;
    const m2 = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_1',
      periodKey: '2026-11',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [
        { projectId: 'TV04_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 4800 },
      ],
      tasks: [
        {
          taskId: 'TV04B_ACCEPTED_M2',
          projectId: 'TV04_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          qaVerdict: 'APPROVED',
          acceptedNormMinutesTenths: 31500, // 105000n
        },
      ],
      approvedDeferredTasks: [
        {
          taskId: carryover.taskId,
          projectId: carryover.projectId,
          deferredFromPeriodKey: carryover.deferredFromPeriodKey,
          stage: carryover.stage,
          taskOriginKind: carryover.taskOriginKind,
          acceptedNormMinutesTenths: 5400, // 18000n
          priorBaseTopupOffsetCents: carryover.priorBaseTopupOffsetCents, // 8000n
        },
      ],
    });

    expect(m2.netDeferredCreditAvailCents).toBe(10000n);
    expect(m2.payableCents).toBe(115000n);
    expect(m1.payableCents + m2.payableCents).toBe(215000n);
    expect(110000n + 105000n).toBe(215000n);
  });

  it('TV-05: defers mid-month FINAL_HANDOVER to PENDING_MONTH_CLOSE (0n payout) and sweeps 8800n buffer to P7_MARGIN when 131000n > 128000n', () => {
    const rules = createBaseRules();

    // Day 12: mid-month technical handover
    const day12 = markProjectTechnicalHandover({
      projectId: 'TV05_PRJ',
      eopSettlementStatus: 'NOT_ELIGIBLE',
    });
    expect(day12.eopSettlementStatus).toBe('PENDING_MONTH_CLOSE');
    expect(day12.immediateEopBonusPayoutCents).toBe(0n);

    // Month-end close: Actual Direct Labor = 131000n > Planned = 128000n, Remaining Buffer = 8800n
    const settled = settleProjectEopAndSweep({
      projectId: 'TV05_PRJ',
      eopSettlementStatus: day12.eopSettlementStatus,
      netRevenueCents: 400000n,
      plannedBwpCents: 96000n,
      plannedMotivationCents: 32000n, // 96000 + 32000 = 128000n
      actualBeforeSweep: {
        P0_MATERIALS: 120000n,
        P1_BWP: 105000n,
        P2_MOTIVATION: 26000n, // 105000 + 26000 = 131000n > 128000n
        P3_BUFFER_AWP: 8800n,
        P4_TAXES: 39300n,
        P5_ENG_SUPERVISION: 6000n,
        P6_COMPANY_EXPENSES: 40000n,
      },
      crewPieceworkWeights: [{ id: 'EMP_E_1', weight: 100000n }],
      rules,
    });

    expect(settled.conditionMet).toBe(false);
    expect(settled.wagesCents).toBe(0n);
    expect(settled.burdenCents).toBe(0n);
    expect(settled.sweptToMarginCents).toBe(8800n);
    expect(settled.eopSettlementStatus).toBe('SETTLED');
    expect(settled.settledPockets.P3_BUFFER_AWP).toBe(0n);
    expect(settled.settledPockets.P7_MARGIN).toBe(
      settled.intermediateP7MarginCents + 8800n,
    );
    expect(sumPocketVector(settled.settledPockets)).toBe(400000n);
  });

  it('TV-06a & TV-06b: enforces CLIENT_SUPPLIED P0=0n with 300 norm_minutes_tenths intact and blocks NEGATIVE_LINE_CONTRIBUTION (-450n) until DIRECTOR override', () => {
    const rules = createBaseRules({
      bwp_share_of_norm_bps: 6000,
      motivation_share_of_norm_bps: 2000,
      buffer_bps: 1000,
      supervision_bps: 2000,
      employer_burden_bps: 3000,
    });

    // TV-06a
    const clientMat = allocateQuoteLineToPockets(
      {
        lineId: 'TV06A-MAT',
        costClass: 'MATERIAL_SUPPLY',
        stage: null,
        clientPriceCents: 0n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 0,
        clientSupplied: true,
      },
      rules,
    );
    expect(clientMat.pockets.P0_MATERIALS).toBe(0n);

    const clientLabor = allocateQuoteLineToPockets(
      {
        lineId: 'TV06A-LABOR',
        costClass: 'FIELD_LABOR',
        stage: 'STAGE_5_SECOND_FIX',
        clientPriceCents: 2500n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 300,
      },
      rules,
    );
    expect(clientLabor.seededNormMinutesTenths).toBe(300);
    expect(sumPocketVector(clientLabor.pockets)).toBe(2500n);

    // TV-06b: 525 tenths @ 2000n => V=1750n => P1..P5 = 1050+350+175+525+350 = 2450n > C=2000n
    const blocked = allocateQuoteLineToPockets(
      {
        lineId: 'TV06B-UNDERPRICED',
        costClass: 'FIELD_LABOR',
        stage: 'STAGE_1_BOXES',
        clientPriceCents: 2000n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 525,
      },
      rules,
    );
    expect(blocked.blocksQuoteFreeze).toBe(true);
    expect(blocked.signals).toEqual([
      expect.objectContaining({
        code: 'NEGATIVE_LINE_CONTRIBUTION',
        severity: 'HARD_BLOCK',
      }),
    ]);

    const approved = allocateQuoteLineToPockets(
      {
        lineId: 'TV06B-UNDERPRICED',
        costClass: 'FIELD_LABOR',
        stage: 'STAGE_1_BOXES',
        clientPriceCents: 2000n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 525,
      },
      rules,
      { approvedByDirector: true, reason: 'Package promotional line override' },
    );
    expect(approved.blocksQuoteFreeze).toBe(false);
    expect(approved.pockets.P6_COMPANY_EXPENSES).toBe(0n);
    expect(approved.pockets.P7_MARGIN).toBe(-450n);
    expect(sumPocketVector(approved.pockets)).toBe(2000n);
  });

  it('TV-07a & TV-07b: blocks STANDARD_TRUST on SHADOW_RUN and preserves 100% of +35000n live bonus for HIGH_TRUST_BENCHMARK (195000n, 12916 bps) + My Pay privacy gate', () => {
    const rules = createBaseRules();

    // TV-07a: STANDARD_TRUST rejected with HARD_BLOCK SHADOW_RUN_TRUST_REQUIRED
    const denied = assertShadowRunAdmission('SHADOW_RUN', 'STANDARD_TRUST');
    expect(denied.allowed).toBe(false);
    expect(denied.signal).toEqual(
      expect.objectContaining({
        code: 'SHADOW_RUN_TRUST_REQUIRED',
        severity: 'HARD_BLOCK',
      }),
    );

    expect(() =>
      computeFieldEmployeeMonthlyPayroll({
        employeeId: 'EMP_E_STD_1',
        periodKey: '2026-10',
        employeeTrustLevel: 'STANDARD_TRUST',
        baseDailyRateCents: 8000n,
        rules,
        shifts: [
          { projectId: 'TV07_PRJ', normMaturityStatus: 'SHADOW_RUN', workedMinutes: 480 },
        ],
        tasks: [],
      }),
    ).toThrow(/SHADOW_RUN_TRUST_REQUIRED/);

    // TV-07b: HIGH_TRUST_BENCHMARK (base 8000n / 8h = 1000n/h):
    // 120h (7200m) LIVE_VALIDATED => B_live = 120000n, P_live = 155000n (46500 tenths @ 2000n/h, hold 0)
    // 40h (2400m) SHADOW_RUN => B_shadow = 40000n
    const htSlip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_E_HT_1',
      periodKey: '2026-10',
      employeeTrustLevel: 'HIGH_TRUST_BENCHMARK',
      baseDailyRateCents: 8000n,
      rules,
      shifts: [
        { projectId: 'TV07_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 7200 },
        { projectId: 'TV07_PRJ', normMaturityStatus: 'SHADOW_RUN', workedMinutes: 2400 },
      ],
      tasks: [
        {
          taskId: 'TV07_LIVE_TASKS',
          projectId: 'TV07_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 46500, // 155000n
        },
        {
          taskId: 'TV07_SHADOW_ASSEMBLY',
          projectId: 'TV07_PRJ',
          stage: 'STAGE_4_DB_ENCLOSURES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'SHADOW_RUN',
          catalogSkuOrAssembly: 'ASM-DALI-CABINET-V2',
          seededNormMinutesTenths: 18000,
          acceptedNormMinutesTenths: 18000,
          observedWorkedMinutesTenths: 24000,
        },
      ],
    });

    expect(htSlip.baseLiveCents).toBe(120000n);
    expect(htSlip.baseShadowCents).toBe(40000n);
    expect(htSlip.baseWorkedCents).toBe(160000n);
    expect(htSlip.pieceCents).toBe(155000n);
    expect(htSlip.availExcessCents).toBe(35000n);
    expect(htSlip.grossBeforeDebtCents).toBe(195000n);
    expect(htSlip.payableCents).toBe(195000n);
    expect(htSlip.monthlyPieceToBaseBps).toBe(12916);
    expect(htSlip.shadowRunObservations).toEqual([
      {
        projectId: 'TV07_PRJ',
        employeeId: 'EMP_E_HT_1',
        periodKey: '2026-10',
        taskId: 'TV07_SHADOW_ASSEMBLY',
        catalogSkuOrAssembly: 'ASM-DALI-CABINET-V2',
        stage: 'STAGE_4_DB_ENCLOSURES',
        seededNormMinutesTenths: 18000,
        observedWorkedMinutesTenths: 24000,
        baseShadowPaidCents: 40000n,
      },
    ]);

    // My Pay session & status isolation ([INV-04], [INV-09])
    expect(
      projectMyPayCard({
        payrollRunId: 'PRUN_TV07',
        payrollStatus: 'LOCKED',
        fieldSessionMode: 'BORROWED_DEVICE_SESSION',
        viewerEmployeeId: 'EMP_E_HT_1',
        slip: htSlip,
      }),
    ).toBeNull();
    expect(
      projectMyPayCard({
        payrollRunId: 'PRUN_TV07',
        payrollStatus: 'LOCKED',
        fieldSessionMode: 'BENCH_DRAWING_VIEWER',
        viewerEmployeeId: 'EMP_E_HT_1',
        slip: htSlip,
      }),
    ).toBeNull();
    expect(
      projectMyPayCard({
        payrollRunId: 'PRUN_TV07',
        payrollStatus: 'APPROVED',
        fieldSessionMode: 'BYOD_PERSONAL_PWA',
        viewerEmployeeId: 'EMP_E_HT_1',
        slip: htSlip,
      }),
    ).toBeNull();

    const card = projectMyPayCard({
      payrollRunId: 'PRUN_TV07',
      payrollStatus: 'PAID',
      fieldSessionMode: 'BYOD_PERSONAL_PWA',
      viewerEmployeeId: 'EMP_E_HT_1',
      slip: htSlip,
    });
    expect(card).not.toBeNull();
    expect(card?.curtainMaskedByDefault).toBe(true);
    expect(card?.curtainPlaceholder).toBe('•••• €');
    expect(card?.lines).toHaveLength(5);
    for (const line of card!.lines) {
      expect(line.labelRu.toLowerCase()).not.toContain('штраф');
      expect(line.labelEn.toLowerCase()).not.toContain('penalty');
      expect(line.labelEn.toLowerCase()).not.toContain('fine');
    }
  });

  it('supports all 16 LedgerTxType values, compensating storno reversals, HOLD_RELEASE vs ESCROW_RELEASE, and throws LEDGER_BUCKET_INVARIANT_VIOLATION on bucket breach', () => {
    expect(LEDGER_TX_TYPES).toHaveLength(16);

    let state = createEmptyLedgerState();
    state = appendLedgerTransactions(state, [
      {
        id: 'L-1',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'BASE_ACCRUAL',
        amountCents: 10000n,
        sourceRef: 'S1',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-2',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'PIECE_EXCESS_AVAILABLE',
        amountCents: 1500n,
        sourceRef: 'S2',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-3',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: 2000n,
        sourceRef: 'S3',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-4H',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'HELD',
        txType: 'HOLD_RELEASE',
        amountCents: -500n,
        sourceRef: 'S4',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-4A',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'HOLD_RELEASE',
        amountCents: 500n,
        sourceRef: 'S4',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-5H',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'HELD',
        txType: 'ESCROW_RELEASE',
        amountCents: -300n,
        sourceRef: 'S5',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-5A',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'ESCROW_RELEASE',
        amountCents: 300n,
        sourceRef: 'S5',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-6',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'ZERO_DEFECT_BONUS',
        amountCents: 200n,
        sourceRef: 'S6',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-7',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'HELD',
        txType: 'REWORK_DEDUCT',
        amountCents: -400n,
        sourceRef: 'S7',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-8',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'REWORK_FUNDING_CREDIT',
        amountCents: 0n,
        sourceRef: 'S8',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-9',
        employeeId: 'EMP_1',
        originProjectId: 'PRJ_ORIG',
        periodKey: '2026-10',
        bucket: 'DEBT',
        txType: 'BONUS_DEBT_OPEN',
        amountCents: -600n,
        sourceRef: 'S9',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-10A',
        employeeId: 'EMP_1',
        originProjectId: 'PRJ_ORIG',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'BONUS_DEBT_RECOVERY',
        amountCents: -250n,
        sourceRef: 'S10',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-10D',
        employeeId: 'EMP_1',
        originProjectId: 'PRJ_ORIG',
        periodKey: '2026-10',
        bucket: 'DEBT',
        txType: 'BONUS_DEBT_RECOVERY',
        amountCents: 250n,
        sourceRef: 'S10',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-11',
        employeeId: 'EMP_1',
        originProjectId: 'PRJ_ORIG',
        periodKey: '2026-10',
        bucket: 'DEBT',
        txType: 'DEBT_WRITE_OFF',
        amountCents: 350n,
        sourceRef: 'S11',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-12',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'CALIBRATION_GRANT',
        amountCents: 0n,
        sourceRef: 'S12',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-13',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'OVERTIME_APPROVED',
        amountCents: 500n,
        sourceRef: 'S13',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-14',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'EOP_BONUS',
        amountCents: 400n,
        sourceRef: 'S14',
        rulesVersionId: 'RV1',
      },
      {
        id: 'L-15',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'ADJUSTMENT_APPROVED',
        amountCents: 50n,
        sourceRef: 'S15',
        rulesVersionId: 'RV1',
        reason: 'Approved audit rounding adjustment',
      },
      {
        id: 'L-16',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'AVAILABLE',
        txType: 'PAYOUT',
        amountCents: -13200n,
        sourceRef: 'S16',
        rulesVersionId: 'RV1',
      },
    ]);

    const postedTypes = new Set(state.transactions.map((t) => t.txType));
    expect(postedTypes.size).toBe(16);
    expect(getEmployeeBucketBalances(state, 'EMP_1')).toEqual({
      AVAILABLE: 0n,
      HELD: 800n,
      DEBT: 0n,
    });

    // Storno reversal of L-3 (-2000n would breach HELD=800n; add +1200n first, then reverse L-3)
    const topped = appendLedgerTransactions(state, [
      {
        id: 'L-TOP',
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: 1200n,
        sourceRef: 'S_TOP',
        rulesVersionId: 'RV1',
      },
    ]);
    const afterStorno = appendReversingLedgerTransaction(topped, {
      targetTransactionId: 'L-3',
      reversalTransactionId: 'L-3-REV',
      periodKey: '2026-10',
      sourceRef: 'AUDIT_STORNO',
      rulesVersionId: 'RV1',
      reason: 'Duplicate milestone submission reversed',
    });
    expect(getEmployeeBucketBalances(afterStorno, 'EMP_1').HELD).toBe(0n);

    // Violating HELD >= 0n throws LEDGER_BUCKET_INVARIANT_VIOLATION
    expect(() =>
      appendLedgerTransactions(afterStorno, [
        {
          id: 'L-BAD-HELD',
          employeeId: 'EMP_1',
          periodKey: '2026-10',
          bucket: 'HELD',
          txType: 'REWORK_DEDUCT',
          amountCents: -1n,
          sourceRef: 'RWK',
          rulesVersionId: 'RV1',
        },
      ]),
    ).toThrow(LedgerBucketInvariantError);

    // Violating DEBT <= 0n throws LEDGER_BUCKET_INVARIANT_VIOLATION
    expect(() =>
      appendLedgerTransactions(afterStorno, [
        {
          id: 'L-BAD-DEBT',
          employeeId: 'EMP_1',
          periodKey: '2026-10',
          bucket: 'DEBT',
          txType: 'DEBT_WRITE_OFF',
          amountCents: 100n,
          sourceRef: 'OFFBOARD',
          rulesVersionId: 'RV1',
        },
      ]),
    ).toThrow(/LEDGER_BUCKET_INVARIANT_VIOLATION/);
  });

  it('validates APPROVAL_REQUIRED on REWORK_ASSIGNEE, returnedToBufferCents when M < D, SELF_REWORK base protection, and component-ceiling Slip-First burden', () => {
    const rules = createBaseRules();

    // Missing DIRECTOR approval on REWORK_ASSIGNEE throws APPROVAL_REQUIRED ([INV-06])
    expect(() =>
      evaluateReworkEvent({
        reworkId: 'RWK-NO-APP',
        projectId: 'PRJ_1',
        periodKey: '2026-10',
        cause: 'SELF_DEFECT',
        queue: 'REWORK_ASSIGNEE',
        cReworkCents: 1500n,
        faultEmployeeId: 'EMP_1',
        faultMilestoneHeldCents: 2000n,
        status: 'PENDING_APPROVAL',
        reason: 'Pending',
      }),
    ).toThrow(/APPROVAL_REQUIRED/);

    // When assignee stays on base floor (M = 0n < D = 1500n), difference returns to P3_BUFFER_AWP
    const marginalReturn = evaluateReworkEvent({
      reworkId: 'RWK-MARG-RET',
      projectId: 'PRJ_1',
      periodKey: '2026-10',
      cause: 'SELF_DEFECT',
      queue: 'REWORK_ASSIGNEE',
      cReworkCents: 1500n,
      faultEmployeeId: 'EMP_1',
      faultMilestoneHeldCents: 2000n,
      assigneeGrossWithReworkCents: 80000n,
      assigneeGrossWithoutReworkCents: 80000n,
      status: 'APPROVED',
      approvedByRole: 'DIRECTOR',
      reason: 'Assignee absorbed within base shift hours',
    });
    expect(marginalReturn.deductedFromHeldCents).toBe(1500n);
    expect(marginalReturn.assigneeMarginalCents).toBe(0n);
    expect(marginalReturn.returnedToBufferCents).toBe(1500n);
    expect(marginalReturn.bufferDeltaCents).toBe(1500n);

    // Queue 1 SELF_REWORK: 0n deduction, 0 additional norm minutes, streak reset to 0
    const selfRework = evaluateReworkEvent({
      reworkId: 'RWK-SELF-1',
      projectId: 'PRJ_1',
      periodKey: '2026-10',
      cause: 'SELF_DEFECT',
      queue: 'SELF_REWORK',
      cReworkCents: 1500n,
      faultEmployeeId: 'EMP_1',
      faultEmployeeStreakBefore: 8,
    });
    expect(selfRework.deductedFromHeldCents).toBe(0n);
    expect(selfRework.debtOpenedCents).toBe(0n);
    expect(selfRework.additionalPieceMinutesTenths).toBe(0);
    expect(selfRework.faultEmployeeStreakAfter).toBe(0);

    // Detailed employer_burden_components with monthlyCeilingCents
    const ceilingSlip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_CEIL',
      periodKey: '2026-10',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 20000n,
      rules,
      shifts: [
        { projectId: 'PRJ_1', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 9600 }, // 400000n
      ],
      tasks: [],
      employerBurdenComponents: [
        { code: 'SI_FUND', rateBps: 2000, monthlyCeilingCents: 300000n }, // floor(300000 * 0.20) = 60000n
        { code: 'GHS_COHESION', rateBps: 1000, monthlyCeilingCents: null }, // floor(400000 * 0.10) = 40000n
      ],
    });
    expect(ceilingSlip.payableCents).toBe(400000n);
    expect(ceilingSlip.employerBurdenCents).toBe(100000n);
  });
});
