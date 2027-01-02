// @invariant [INV-01], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08], [INV-09]
// @contract [CTR-02], [CTR-04], [CTR-06], [CTR-07], [CTR-08]
import { describe, expect, it } from 'vitest';
import {
  BudgetAllocationSnapshotSchema,
  parseRulesParameters,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import {
  appendLedgerTransactions,
  applyCalibrationGrant,
  assertDirectorApproval,
  buildProjectBudgetFromSnapshot,
  computeFieldEmployeeMonthlyPayroll,
  computeItrMonthlyPayroll,
  createEmptyLedgerState,
  evaluateProjectStandDownFuse,
  evaluateReworkEvent,
  evaluateRoughinBasketBenchmark,
  getEmployeeBucketBalances,
  markProjectTechnicalHandover,
  projectMyPayCard,
  recoverBonusDebt,
  settleProjectEopAndSweep,
  sumPocketVector,
  validateSplitAllocation,
  type BonusDebtRecord,
} from '@dos-cgm/engine';

function createRules(overrides: Record<string, unknown> = {}): RulesParameters {
  return parseRulesParameters({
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
        STAGE_1_BOXES: 5000,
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
    itr_bonus_target_bps: 2000,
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
    ...overrides,
  });
}

const DIRECTOR_OK = {
  status: 'APPROVED' as const,
  actorRole: 'DIRECTOR' as const,
  reason: 'Verified and approved by DIRECTOR',
};

describe('Red-Team Stage 1D-P3 Engine Payroll, Rework, HITL & Pockets Regressions', () => {
  it('RT-S1-012e: rejects 0n compensation rates in computeFieldEmployeeMonthlyPayroll and computeItrMonthlyPayroll', () => {
    const rules = createRules();

    expect(() =>
      computeFieldEmployeeMonthlyPayroll({
        employeeId: 'EMP_ZERO_RATE',
        periodKey: '2026-10',
        employeeTrustLevel: 'STANDARD_TRUST',
        baseDailyRateCents: 0n,
        rules,
        shifts: [
          {
            projectId: 'PRJ_1',
            normMaturityStatus: 'LIVE_VALIDATED',
            workedMinutes: 480,
          },
        ],
        tasks: [],
      }),
    ).toThrow(/INVALID_COMPENSATION_RATE/);

    expect(() =>
      computeItrMonthlyPayroll({
        employeeId: 'EMP_ITR_ZERO',
        role: 'ESTIMATOR',
        periodKey: '2026-10',
        hourlyRateCents: 0n,
        timeEntries: [],
        rules,
      }),
    ).toThrow(/INVALID_COMPENSATION_RATE/);
  });

  it('RT-S1-013a: enforces REWORK_DEDUCT_EXCEEDS_TASK_HELD and blocks duplicate REWORK_DEDUCT across evaluateReworkEvent & payroll', () => {
    const rules = createRules();

    // Task 1 has 2000n HELD; Task 2 has 2000n HELD. Deducting 2500n on Task 1 must throw REWORK_DEDUCT_EXCEEDS_TASK_HELD
    expect(() =>
      computeFieldEmployeeMonthlyPayroll({
        employeeId: 'EMP_RWK_1',
        periodKey: '2026-10',
        employeeTrustLevel: 'STANDARD_TRUST',
        baseDailyRateCents: 10000n,
        rules,
        reworkApproval: DIRECTOR_OK,
        shifts: [
          { projectId: 'PRJ_1', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
        ],
        tasks: [
          {
            taskId: 'T1',
            projectId: 'PRJ_1',
            stage: 'STAGE_1_BOXES',
            taskOriginKind: 'BASE_CONTRACT',
            normMaturityStatus: 'LIVE_VALIDATED',
            acceptedNormMinutesTenths: 4200, // 14000n -> excess 4000n -> initialHeld = 2000n
            inPeriodReworkDeductCents: 2500n,
          },
        ],
      }),
    ).toThrow(/REWORK_DEDUCT_EXCEEDS_TASK_HELD/);

    // Evaluate rework event RWK-DUP-1 (cRework=6000n, milestone HELD=2000n -> deduct 2000n, debt 4000n)
    const rwkEval = evaluateReworkEvent({
      reworkId: 'RWK-DUP-1',
      projectId: 'PRJ_1',
      originProjectId: 'PRJ_1',
      periodKey: '2026-10',
      cause: 'SELF_DEFECT',
      queue: 'REWORK_ASSIGNEE',
      cReworkCents: 6000n,
      faultEmployeeId: 'EMP_RWK_1',
      faultMilestoneHeldCents: 2000n,
      debtRecoveryCapBps: rules.debt_recovery_cap_bps,
      status: 'APPROVED',
      approvedByRole: 'DIRECTOR',
      reason: 'Confirmed plaster box misalignment act RWK-DUP-1',
    });

    // Seed ledger with unrelated stage HELD (3000n) + T1 HELD (2000n) and apply rwkEval transactions
    let ledger = createEmptyLedgerState();
    ledger = appendLedgerTransactions(ledger, [
      {
        id: 'TX-OTHER-STAGE-HELD',
        employeeId: 'EMP_RWK_1',
        projectId: 'PRJ_1',
        periodKey: '2026-09',
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: 3000n,
        sourceRef: 'T_OTHER_STAGE',
        rulesVersionId: 'RV_1',
      },
      {
        id: 'TX-PRE-T1-HELD',
        employeeId: 'EMP_RWK_1',
        projectId: 'PRJ_1',
        periodKey: '2026-10',
        bucket: 'HELD',
        txType: 'PIECE_EXCESS_HELD',
        amountCents: 2000n,
        sourceRef: 'T1',
        rulesVersionId: 'RV_1',
      },
      ...rwkEval.ledgerTransactions,
    ]);

    // Attempting to append a second REWORK_DEDUCT for the same (employeeId, sourceRef='RWK-DUP-1') must throw DUPLICATE_REWORK_DEDUCT
    expect(() =>
      appendLedgerTransactions(ledger, [
        {
          id: 'TX-RWK-DEDUCT-SECOND-ID',
          employeeId: 'EMP_RWK_1',
          projectId: 'PRJ_1',
          periodKey: '2026-10',
          bucket: 'HELD',
          txType: 'REWORK_DEDUCT',
          amountCents: -2000n,
          sourceRef: 'RWK-DUP-1',
          rulesVersionId: 'RV_1',
          reason: 'Accidental duplicate deduction posting',
        },
      ]),
    ).toThrow(/DUPLICATE_REWORK_DEDUCT/);

    // Passing existingLedgerState into computeFieldEmployeeMonthlyPayroll accounts for reworkDeductCents=2000n without emitting duplicate REWORK_DEDUCT
    const slipWithExisting = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_RWK_1',
      periodKey: '2026-10',
      employeeTrustLevel: 'STANDARD_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      existingLedgerState: ledger,
      reworkApproval: DIRECTOR_OK,
      shifts: [
        { projectId: 'PRJ_1', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
      ],
      tasks: [
        {
          taskId: 'T1',
          projectId: 'PRJ_1',
          stage: 'STAGE_1_BOXES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 4200, // piece=14000n -> excess=4000n -> initialHeld=2000n, initialAvail=2000n
          inPeriodReworkId: 'RWK-DUP-1',
          inPeriodReworkDeductCents: 2000n,
        },
      ],
    });

    expect(slipWithExisting.reworkDeductCents).toBe(2000n);
    expect(slipWithExisting.heldExcessCents).toBe(0n);
    expect(
      slipWithExisting.ledgerTransactions.filter((tx) => tx.txType === 'REWORK_DEDUCT'),
    ).toHaveLength(0);
  });

  it('RT-S1-013b, RT-S1-029c & RT-S1-031b: skips opening-month debt recovery, rejects future debt periods, honors per-debt recoveryCapBps, and forbids ?? 5000 fallback', () => {
    const rules = createRules();

    // Missing debtRecoveryCapBps when debtOpenedCents > 0n must throw RULES_PARAMETER_MISSING (no ?? 5000 fallback)
    expect(() =>
      evaluateReworkEvent({
        reworkId: 'RWK-NO-CAP',
        projectId: 'PRJ_1',
        periodKey: '2026-10',
        cause: 'SELF_DEFECT',
        queue: 'REWORK_ASSIGNEE',
        cReworkCents: 5000n,
        faultEmployeeId: 'EMP_1',
        faultMilestoneHeldCents: 1000n,
        status: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'Confirmed defect exceeding milestone escrow',
      }),
    ).toThrow(/RULES_PARAMETER_MISSING/);

    const sameMonthDebt: BonusDebtRecord = {
      debtId: 'DEBT-OCT',
      employeeId: 'EMP_1',
      originProjectId: 'PRJ_1',
      openedPeriod: '2026-10',
      openingCents: 4000n,
      recoveredCents: 0n,
      writtenOffCents: 0n,
      remainingCents: 4000n,
      recoveryCapBps: 5000,
      status: 'OPEN',
    };

    // Future debt period > periodKey must throw FUTURE_DEBT_PERIOD_INVALID
    expect(() =>
      recoverBonusDebt({
        employeeId: 'EMP_1',
        periodKey: '2026-09',
        availableBonusPool: 2000n,
        debtRecoveryCapBps: 5000,
        openDebts: [sameMonthDebt],
        originProjectStatuses: { PRJ_1: 'NOT_ELIGIBLE' },
      }),
    ).toThrow(/FUTURE_DEBT_PERIOD_INVALID/);

    // Same-month active run: 0n recovery from AVAILABLE in opening month
    const sameMonthActive = recoverBonusDebt({
      employeeId: 'EMP_1',
      periodKey: '2026-10',
      availableBonusPool: 2000n,
      debtRecoveryCapBps: 5000,
      openDebts: [sameMonthDebt],
      originProjectStatuses: { PRJ_1: 'NOT_ELIGIBLE' },
      isOffboarding: false,
    });
    expect(sameMonthActive.debtRecoveryCents).toBe(0n);
    expect(sameMonthActive.remainingOpenDebtAfterCents).toBe(4000n);
    expect(sameMonthActive.retainedAvailableBonusCents).toBe(2000n);

    // Same-month offboarding: 0n recovery from AVAILABLE in opening month, full 4000n written off with DIRECTOR approval
    const sameMonthOffboard = recoverBonusDebt({
      employeeId: 'EMP_1',
      periodKey: '2026-10',
      availableBonusPool: 2000n,
      debtRecoveryCapBps: 5000,
      openDebts: [sameMonthDebt],
      originProjectStatuses: { PRJ_1: 'NOT_ELIGIBLE' },
      isOffboarding: true,
      directorApproval: DIRECTOR_OK,
    });
    expect(sameMonthOffboard.debtRecoveryCents).toBe(0n);
    expect(sameMonthOffboard.unrecoveredLossCents).toBe(4000n);
    expect(sameMonthOffboard.remainingOpenDebtAfterCents).toBe(0n);

    // Subsequent month: honors per-record recoveryCapBps (2000 bps < 5000 bps)
    const customCapDebt: BonusDebtRecord = {
      ...sameMonthDebt,
      recoveryCapBps: 2000,
    };
    const nextMonthCustomCap = recoverBonusDebt({
      employeeId: 'EMP_1',
      periodKey: '2026-11',
      availableBonusPool: 10000n,
      debtRecoveryCapBps: rules.debt_recovery_cap_bps, // 5000
      openDebts: [customCapDebt],
      originProjectStatuses: { PRJ_1: 'NOT_ELIGIBLE' },
      directorApproval: DIRECTOR_OK,
    });
    expect(nextMonthCustomCap.debtRecoveryCents).toBe(2000n);
    expect(nextMonthCustomCap.remainingOpenDebtAfterCents).toBe(2000n);
  });

  it('RT-S1-014: enforces strict DIRECTOR + APPROVED + reason >= 3 Human-in-the-Loop gates across all engine mutations', () => {
    const rules = createRules();
    expect(typeof assertDirectorApproval).toBe('function');
    expect(() => assertDirectorApproval(undefined, 'TEST_CTX')).toThrow(
      /DIRECTOR_APPROVAL_REQUIRED: TEST_CTX/,
    );
    expect(() =>
      assertDirectorApproval(
        { status: 'APPROVED', actorRole: 'SUPERVISOR', reason: 'Supervisor tried' },
        'TEST_CTX',
      ),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    // 1. evaluateReworkEvent cannot omit approvedByRole
    expect(() =>
      evaluateReworkEvent({
        reworkId: 'RWK-OMIT-ROLE',
        projectId: 'PRJ_1',
        periodKey: '2026-10',
        cause: 'SELF_DEFECT',
        queue: 'REWORK_ASSIGNEE',
        cReworkCents: 1500n,
        faultEmployeeId: 'EMP_1',
        faultMilestoneHeldCents: 2000n,
        status: 'APPROVED',
        reason: 'Role was omitted',
      }),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    // 2. computeFieldEmployeeMonthlyPayroll with inPeriodReworkDeductCents > 0n or eopBonusCents > 0n requires DIRECTOR approval
    expect(() =>
      computeFieldEmployeeMonthlyPayroll({
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        employeeTrustLevel: 'STANDARD_TRUST',
        baseDailyRateCents: 10000n,
        rules,
        shifts: [
          { projectId: 'PRJ_1', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
        ],
        tasks: [
          {
            taskId: 'T1',
            projectId: 'PRJ_1',
            stage: 'STAGE_1_BOXES',
            taskOriginKind: 'BASE_CONTRACT',
            normMaturityStatus: 'LIVE_VALIDATED',
            acceptedNormMinutesTenths: 4200,
            inPeriodReworkDeductCents: 500n,
          },
        ],
      }),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    expect(() =>
      computeFieldEmployeeMonthlyPayroll({
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        employeeTrustLevel: 'STANDARD_TRUST',
        baseDailyRateCents: 10000n,
        rules,
        shifts: [],
        tasks: [],
        eopBonusCents: 1500n,
        eopBonusProjectId: 'PRJ_1',
      }),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    // 3. recoverBonusDebt with debtRecoveryCents > 0n or DEBT_WRITE_OFF requires DIRECTOR approval and stamps non-null reason
    const priorDebt: BonusDebtRecord = {
      debtId: 'DEBT-PRIOR',
      employeeId: 'EMP_1',
      originProjectId: 'PRJ_1',
      openedPeriod: '2026-09',
      openingCents: 3000n,
      recoveredCents: 0n,
      writtenOffCents: 0n,
      remainingCents: 3000n,
      recoveryCapBps: 5000,
      status: 'OPEN',
    };
    expect(() =>
      recoverBonusDebt({
        employeeId: 'EMP_1',
        periodKey: '2026-10',
        availableBonusPool: 2000n,
        debtRecoveryCapBps: 5000,
        openDebts: [priorDebt],
        originProjectStatuses: { PRJ_1: 'NOT_ELIGIBLE' },
      }),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    const approvedRecovery = recoverBonusDebt({
      employeeId: 'EMP_1',
      periodKey: '2026-10',
      availableBonusPool: 2000n,
      debtRecoveryCapBps: 5000,
      openDebts: [priorDebt],
      originProjectStatuses: { PRJ_1: 'NOT_ELIGIBLE' },
      isOffboarding: true,
      directorApproval: DIRECTOR_OK,
    });
    for (const tx of approvedRecovery.ledgerTransactions) {
      expect(tx.reason).toBe(DIRECTOR_OK.reason);
    }

    // 4. applyCalibrationGrant cannot omit approvalStatus or approvedByRole
    const budget = buildProjectBudgetFromSnapshot(
      BudgetAllocationSnapshotSchema.parse({
        project_id: 'PRJ_1',
        quote_version_id: 'QV_1',
        vat_regime: 'REDUCED_CY_5',
        graph_expected_roughin_cents: 0n,
        lines: [
          {
            line_id: 'L1',
            cost_class: 'FIELD_LABOR',
            stage: 'STAGE_1_BOXES',
            norm_maturity_status: 'LIVE_VALIDATED',
            qty: 1,
            client_price_cents: 100000n,
            material_purchase_cents: 0n,
            client_supplied: false,
            seeded_norm_minutes_tenths: 12000,
            labor_rate_ref: 'STD',
          },
        ],
        adjustments: [],
      }),
      rules,
    );
    expect(() =>
      applyCalibrationGrant(budget, {
        stage: 'STAGE_1_BOXES',
        grantNormMinutesTenths: 300,
        amountCents: 1000n,
        approvedByDirector: true,
        reason: 'Omitted status and role',
      }),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    // 5. settleProjectEopAndSweep cannot omit approvalStatus or approvedByRole when conditionMet
    const handover = markProjectTechnicalHandover({
      projectId: 'PRJ_1',
      eopSettlementStatus: 'NOT_ELIGIBLE',
    });
    expect(() =>
      settleProjectEopAndSweep({
        projectId: 'PRJ_1',
        eopSettlementStatus: handover.eopSettlementStatus,
        netRevenueCents: 100000n,
        plannedBwpCents: 30000n,
        plannedMotivationCents: 10000n,
        actualBeforeSweep: {
          P0_MATERIALS: 0n,
          P1_BWP: 28000n,
          P2_MOTIVATION: 8000n,
          P3_BUFFER_AWP: 4000n,
          P4_TAXES: 10800n,
          P5_ENG_SUPERVISION: 2000n,
          P6_COMPANY_EXPENSES: 20000n,
        },
        crewPieceworkWeights: [{ id: 'EMP_1', weight: 36000n }],
        rules,
        approvedByDirector: true,
        reason: 'Omitted approvalStatus and approvedByRole',
      }),
    ).toThrow(/DIRECTOR_APPROVAL_REQUIRED/);

    // 6. evaluateProjectStandDownFuse rejects Infinity/unapproved overrides
    expect(() =>
      evaluateProjectStandDownFuse({
        actualBwpCents: 40000n,
        paidStageBonusesCents: 0n,
        subrogatedBufferCents: 0n,
        actualEmployerBurdenCents: 12000n,
        plannedBurnEnvelopeCents: 100000n,
        confirmedPhysicalProgressBps: 1000,
        maxActiveDeviceSyncLagMinutes: 10,
        nowMs: 1_700_000_000_000,
        activeOverride: {
          overrideUntilMs: Number.POSITIVE_INFINITY,
          reason: 'x',
        } as unknown as NonNullable<
          Parameters<typeof evaluateProjectStandDownFuse>[0]['activeOverride']
        >,
        rules,
      }),
    ).toThrow();
  });

  it('RT-S1-015: isolates WARRANTY_DLP payroll from SETTLED projectAllocations into corporate P7_MARGIN and requires explicit originProjectStatuses in recoverBonusDebt', () => {
    const rules = createRules();

    // Missing originProjectId on WARRANTY_DLP shift or task must throw WARRANTY_DLP_ORIGIN_PROJECT_REQUIRED
    expect(() =>
      computeFieldEmployeeMonthlyPayroll({
        employeeId: 'EMP_WARR',
        periodKey: '2026-12',
        employeeTrustLevel: 'VERIFIED_TRUST',
        baseDailyRateCents: 10000n,
        rules,
        shifts: [
          {
            projectId: 'PRJ_SETTLED',
            normMaturityStatus: 'LIVE_VALIDATED',
            taskOriginKind: 'WARRANTY_DLP',
            workedMinutes: 480,
          },
        ],
        tasks: [],
      }),
    ).toThrow(/WARRANTY_DLP_ORIGIN_PROJECT_REQUIRED/);

    // Mixed month: 1 active project shift/task + 1 post-project WARRANTY_DLP visit on a SETTLED project
    const warrantySlip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_WARR',
      periodKey: '2026-12',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [
        {
          projectId: 'PRJ_ACTIVE',
          normMaturityStatus: 'LIVE_VALIDATED',
          taskOriginKind: 'BASE_CONTRACT',
          workedMinutes: 480, // 10000n base
        },
        {
          projectId: 'PRJ_SETTLED',
          originProjectId: 'PRJ_SETTLED',
          normMaturityStatus: 'LIVE_VALIDATED',
          taskOriginKind: 'WARRANTY_DLP',
          workedMinutes: 480, // 10000n base
        },
      ],
      tasks: [
        {
          taskId: 'T_ACT_1',
          projectId: 'PRJ_ACTIVE',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 3600, // 12000n
          milestonePassedInPeriod: true,
        },
        {
          taskId: 'T_WARR_1',
          projectId: 'PRJ_SETTLED',
          originProjectId: 'PRJ_SETTLED',
          stage: 'STAGE_5_SECOND_FIX',
          taskOriginKind: 'WARRANTY_DLP',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 3600, // 12000n, hold=0
        },
      ],
    });

    expect(warrantySlip.baseWorkedCents).toBe(20000n);
    expect(warrantySlip.pieceCents).toBe(24000n);
    expect(warrantySlip.payableCents).toBe(24000n);
    expect(warrantySlip.projectAllocations.map((p) => p.projectId)).toEqual([
      'PRJ_ACTIVE',
    ]);
    expect(
      warrantySlip.signals.some(
        (s) =>
          s.code === 'PROJECT_BASE_SUBSIDY_ALERT' && s.projectId === 'PRJ_SETTLED',
      ),
    ).toBe(false);
    expect(
      warrantySlip.signals.some(
        (s) =>
          s.code === 'POST_PROJECT_WARRANTY_COST' &&
          s.severity === 'SILENT_LEDGER_TAG',
      ),
    ).toBe(true);

    const warrantyAllocations = warrantySlip.warrantyMarginAllocations;
    expect(warrantyAllocations).toHaveLength(1);
    expect(warrantyAllocations[0]?.originProjectId).toBe('PRJ_SETTLED');
    expect(warrantyAllocations[0]?.targetCorporatePocket).toBe('P7_MARGIN');
    expect(warrantyAllocations[0]?.originProjectBudgetMutationCents).toBe(0n);
    expect(
      warrantySlip.projectAllocations[0]!.employerBurdenCents +
        warrantyAllocations[0]!.employerBurdenCents,
    ).toBe(warrantySlip.employerBurdenCents);

    // Missing originProjectStatuses entry in recoverBonusDebt must throw ORIGIN_PROJECT_STATUS_REQUIRED
    expect(() =>
      recoverBonusDebt({
        employeeId: 'EMP_WARR',
        periodKey: '2026-12',
        availableBonusPool: 5000n,
        debtRecoveryCapBps: 5000,
        openDebts: [
          {
            debtId: 'D1',
            employeeId: 'EMP_WARR',
            originProjectId: 'PRJ_SETTLED',
            openedPeriod: '2026-10',
            openingCents: 2000n,
            recoveredCents: 0n,
            writtenOffCents: 0n,
            remainingCents: 2000n,
            recoveryCapBps: 5000,
            status: 'OPEN',
          },
        ],
        originProjectStatuses: {},
        directorApproval: DIRECTOR_OK,
      }),
    ).toThrow(/ORIGIN_PROJECT_STATUS_REQUIRED/);
  });

  it('RT-S1-025: reconciles Rule F batch priorPeriodBaseTopupByPeriod on partial rejection, awards ZERO_DEFECT_BONUS + streak, and caps deferred HELD', () => {
    const rules = createRules();

    // Month 1: B1 = 100000n (4800m @ 10000n), accepted P1 = 90000n (27000 tenths) -> baseTopup = 10000n
    // Two NEED_INSPECTION tasks of 10000n each (3000 tenths each -> carryover split 5000n + 5000n).
    // Month 2: B2 = 100000n, accepted P2 = 105000n (31500 tenths). Only ONE deferred task (10000n) is APPROVED; second is REJECTED!
    // Timely M1+M2 total would have been: M1 max(100000, 90000+10000) = 100000n + M2 105000n = 205000n (+ ZDB if eligible).
    const m2 = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_RULE_F_BATCH',
      periodKey: '2026-11',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      initialZeroDefectStreak: 10,
      priorPeriodBaseTopupByPeriod: { '2026-10': 10000n },
      shifts: [
        { projectId: 'PRJ_F', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 4800 },
      ],
      tasks: [
        {
          taskId: 'M2_LIVE',
          projectId: 'PRJ_F',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 31500, // 105000n
          milestonePassedInPeriod: true,
        },
      ],
      approvedDeferredTasks: [
        {
          taskId: 'M1_DEF_APPROVED',
          projectId: 'PRJ_F',
          deferredFromPeriodKey: '2026-10',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          acceptedNormMinutesTenths: 3000, // 10000n piece -> 100% absorbed by M1 10000n topup -> netCredit = 0n!
          priorBaseTopupOffsetCents: 5000n, // stale per-task half-share that previously caused +5000n overpayment
          milestonePassedInPeriod: true,
          completesNodeFirstPass: true,
        },
      ],
    });

    expect(m2.netDeferredCreditAvailCents).toBe(0n);
    expect(m2.netDeferredCreditHeldCents).toBe(0n);
    // ZDB on M1_DEF_APPROVED (500 bps of 10000n = 500n) + ZDB on M2_LIVE (500 bps of 105000n = 5250n) = 5750n
    expect(m2.zeroDefectAvailCents).toBe(5750n);
    expect(m2.endingZeroDefectStreak).toBe(11);
    expect(m2.payableCents).toBe(105000n + 5750n);

    // Base-Absorbed Escrow Ceiling on open-milestone deferred task
    const m2CappedHold = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_RULE_F_CEIL',
      periodKey: '2026-11',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      shifts: [],
      tasks: [],
      approvedDeferredTasks: [
        {
          taskId: 'M1_DEF_OPEN_MS',
          projectId: 'PRJ_F',
          deferredFromPeriodKey: '2026-10',
          stage: 'STAGE_4_DB_ENCLOSURES', // 10000 bps hold
          taskOriginKind: 'BASE_CONTRACT',
          acceptedNormMinutesTenths: 3000, // 10000n piece
          priorBaseTopupOffsetCents: 2000n, // netCredit = 8000n
          priorPeriodExcessCeilingCents: 3000n, // cap HELD at 3000n
          milestonePassedInPeriod: false,
        },
      ],
    });
    expect(m2CappedHold.netDeferredCreditHeldCents).toBe(3000n);
    expect(m2CappedHold.netDeferredCreditAvailCents).toBe(5000n);
  });

  it('RT-S1-026: suppresses ZERO_DEFECT_BONUS and resets streak to 0 before bonus computation when a defect occurs', () => {
    const rules = createRules();

    const defectiveTaskSlip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_ZDB_DEF',
      periodKey: '2026-10',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      initialZeroDefectStreak: 10,
      reworkApproval: DIRECTOR_OK,
      shifts: [
        { projectId: 'PRJ_1', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
      ],
      tasks: [
        {
          taskId: 'T_DEFECT',
          projectId: 'PRJ_1',
          stage: 'STAGE_1_BOXES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 7200, // 24000n
          inPeriodReworkDeductCents: 1440n,
          milestonePassedInPeriod: true,
          completesNodeFirstPass: true,
        },
      ],
    });

    expect(defectiveTaskSlip.zeroDefectAvailCents).toBe(0n);
    expect(defectiveTaskSlip.zeroDefectHeldCents).toBe(0n);
    expect(defectiveTaskSlip.endingZeroDefectStreak).toBe(0);

    const periodSelfDefectSlip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_ZDB_PERIOD_DEF',
      periodKey: '2026-10',
      employeeTrustLevel: 'VERIFIED_TRUST',
      baseDailyRateCents: 10000n,
      rules,
      initialZeroDefectStreak: 12,
      selfDefectOccurredInPeriod: true,
      shifts: [
        { projectId: 'PRJ_1', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 480 },
      ],
      tasks: [
        {
          taskId: 'T_CLEAN_OTHER',
          projectId: 'PRJ_1',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 7200,
          milestonePassedInPeriod: true,
          completesNodeFirstPass: true,
        },
      ],
    });
    expect(periodSelfDefectSlip.zeroDefectAvailCents).toBe(0n);
    expect(periodSelfDefectSlip.zeroDefectHeldCents).toBe(0n);
    expect(periodSelfDefectSlip.endingZeroDefectStreak).toBe(0);
  });

  it('RT-S1-027-TS: requires viewerEmployeeId in projectMyPayCard and preserves base + approvedBonus - reworkDeducted === payableCents', () => {
    const baseRules = createRules();
    const rules: RulesParameters = {
      ...baseRules,
      escrow_hold_bps: {
        ...baseRules.escrow_hold_bps,
        by_stage: {
          ...baseRules.escrow_hold_bps.by_stage,
          STAGE_1_BOXES: 10000,
        },
      },
    };
    const slip = computeFieldEmployeeMonthlyPayroll({
      employeeId: 'EMP_EM_1',
      periodKey: '2026-10',
      employeeTrustLevel: 'STANDARD_TRUST',
      baseDailyRateCents: 8500n,
      rules,
      reworkApproval: DIRECTOR_OK,
      shifts: [
        { projectId: 'TV01_PRJ', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: 2400 },
      ],
      tasks: [
        {
          taskId: 'T1',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_3_CABLING',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 7200,
          milestonePassedInPeriod: true,
        },
        {
          taskId: 'T2',
          projectId: 'TV01_PRJ',
          stage: 'STAGE_1_BOXES',
          taskOriginKind: 'BASE_CONTRACT',
          normMaturityStatus: 'LIVE_VALIDATED',
          acceptedNormMinutesTenths: 7200,
          inPeriodReworkDeductCents: 1440n,
          milestonePassedInPeriod: true,
        },
      ],
    });

    // Omitted viewerEmployeeId must fail closed (return null)
    expect(
      projectMyPayCard({
        payrollRunId: 'PRUN_1',
        payrollStatus: 'LOCKED',
        fieldSessionMode: 'BYOD_PERSONAL_PWA',
        slip,
      } as unknown as Parameters<typeof projectMyPayCard>[0]),
    ).toBeNull();

    const card = projectMyPayCard({
      payrollRunId: 'PRUN_1',
      payrollStatus: 'LOCKED',
      fieldSessionMode: 'BYOD_PERSONAL_PWA',
      viewerEmployeeId: 'EMP_EM_1',
      slip,
    });
    expect(card).not.toBeNull();
    expect(card!.guaranteedHourlyPayCents).toBe(42500n);
    expect(card!.approvedBonusToPayCents).toBe(5500n);
    expect(card!.reworkCostDeductedFromBonusCents).toBe(1440n);
    expect(
      card!.guaranteedHourlyPayCents +
        card!.approvedBonusToPayCents -
        card!.reworkCostDeductedFromBonusCents,
    ).toBe(card!.payableCents);
  });

  it('RT-S1-028a & RT-S1-029d: hardens stand-down 0n envelope + safe ints, P7_MARGIN discount insolvency, split exclusivity, ITR burden ceilings, and all-SHADOW_RUN EoP', () => {
    const rules = createRules();

    // 1. STAND_DOWN: 0n envelope with positive burn must trigger STAND_DOWN_ACTIVE even at 8600 bps progress, and NaN throws
    const zeroEnvStandDown = evaluateProjectStandDownFuse({
      actualBwpCents: 400000n,
      paidStageBonusesCents: 0n,
      subrogatedBufferCents: 0n,
      actualEmployerBurdenCents: 100000n,
      plannedBurnEnvelopeCents: 0n,
      confirmedPhysicalProgressBps: 8600,
      maxActiveDeviceSyncLagMinutes: 10,
      nowMs: 1_700_000_000_000,
      rules,
    });
    expect(zeroEnvStandDown.status).toBe('STAND_DOWN_ACTIVE');
    expect(zeroEnvStandDown.blocksNewClockIn).toBe(true);

    expect(() =>
      evaluateProjectStandDownFuse({
        actualBwpCents: 1000n,
        paidStageBonusesCents: 0n,
        subrogatedBufferCents: 0n,
        actualEmployerBurdenCents: 0n,
        plannedBurnEnvelopeCents: 10000n,
        confirmedPhysicalProgressBps: Number.NaN,
        maxActiveDeviceSyncLagMinutes: 10,
        nowMs: 1_700_000_000_000,
        rules,
      }),
    ).toThrow();

    expect(() =>
      evaluateRoughinBasketBenchmark({
        projectId: 'PRJ_1',
        actualSparkreceiptRoughinCents: 10000n,
        graphExpectedRoughinCents: 10000n,
        comparatorRatioBps: Number.NaN,
        rules,
      }),
    ).toThrow();

    // 2. DIRECTOR_DISCOUNT > pre-discount P7_MARGIN -> HARD_BLOCK DISCOUNT_EXCEEDS_PROJECT_MARGIN
    const insolventBudget = buildProjectBudgetFromSnapshot(
      BudgetAllocationSnapshotSchema.parse({
        project_id: 'PRJ_DISC',
        quote_version_id: 'QV_DISC',
        vat_regime: 'REDUCED_CY_5',
        graph_expected_roughin_cents: 0n,
        lines: [
          {
            line_id: 'L1',
            cost_class: 'MATERIAL_SUPPLY',
            stage: null,
            norm_maturity_status: 'LIVE_VALIDATED',
            qty: 1,
            client_price_cents: 100000n,
            material_purchase_cents: 80000n, // Rest = 20000n -> P6=8000n, pre-discount P7=12000n
            client_supplied: false,
            seeded_norm_minutes_tenths: 0,
            labor_rate_ref: null,
          },
        ],
        adjustments: [
          {
            kind: 'DIRECTOR_DISCOUNT',
            amount_cents: 25000n, // exceeds P7=12000n -> P7=-13000n
            reason: 'Aggressive discount exceeding margin',
          },
        ],
      }),
      rules,
    );
    expect(insolventBudget.pockets.P7_MARGIN).toBe(-13000n);
    expect(insolventBudget.blocksQuoteFreeze).toBe(true);
    expect(insolventBudget.signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'DISCOUNT_EXCEEDS_PROJECT_MARGIN',
          severity: 'HARD_BLOCK',
        }),
      ]),
    );

    // 3. validateSplitAllocation: empty splits = [] on 0n line and non-exclusive target fields
    const emptySplitsViolations = validateSplitAllocation(
      { lineId: 'L0', costBasisCents: 0n, skuCode: null, correctsLineId: null },
      [],
      { clientSuppliedByProject: new Map() },
    );
    expect(emptySplitsViolations.length).toBeGreaterThan(0);

    const nonExclusiveSplitViolations = validateSplitAllocation(
      { lineId: 'L1', costBasisCents: 1000n, skuCode: null, correctsLineId: null },
      [
        {
          splitNo: 1,
          kind: 'PROJECT_MATERIAL',
          projectId: 'PRJ_1',
          originProjectId: 'PRJ_OLD',
          expenseCategory: 'TOOLS_CONSUMABLES',
          amountCents: 1000n,
        },
      ],
      { clientSuppliedByProject: new Map() },
    );
    expect(nonExclusiveSplitViolations.length).toBeGreaterThan(0);

    // 4. computeItrMonthlyPayroll: employerBurdenComponents ceilings + itrQualityBonusCapBps
    const itrSlip = computeItrMonthlyPayroll({
      employeeId: 'EMP_EE_1',
      role: 'EE',
      periodKey: '2026-10',
      hourlyRateCents: 3000n,
      timeEntries: [
        {
          entryId: 'E1',
          minutes: 9600, // 160h * 3000n = 480000n
          costTarget: 'P5_ENG_SUPERVISION',
          projectId: 'PRJ_1',
          artifactRef: 'QV_1',
        },
      ],
      qualityBonus: {
        coefficientBps: 10000, // raw = 2000 bps of 480000n = 96000n
        approvalStatus: 'APPROVED',
        approvedByRole: 'DIRECTOR',
        reason: 'Clean engineering release',
      },
      itrQualityBonusCapBps: 1000, // cap = 1000 bps of 480000n = 48000n
      employerBurdenComponents: [
        { code: 'SI_FUND', rateBps: 2000, monthlyCeilingCents: 300000n }, // 60000n
        { code: 'GHS_COHESION', rateBps: 1000, monthlyCeilingCents: null }, // 10% of 528000n = 52800n
      ],
      rules,
    });
    expect(itrSlip.itrQualityBonusCents).toBe(48000n);
    expect(itrSlip.payableCents).toBe(528000n);
    expect(itrSlip.employerBurdenCents).toBe(112800n);

    // 5. settleProjectEopAndSweep on all-SHADOW_RUN project (sum(pieceworkWeights) === 0n)
    const eopByMinutes = settleProjectEopAndSweep({
      projectId: 'PRJ_SHADOW_ALL',
      eopSettlementStatus: 'PENDING_MONTH_CLOSE',
      netRevenueCents: 200000n,
      plannedBwpCents: 60000n,
      plannedMotivationCents: 20000n,
      actualBeforeSweep: {
        P0_MATERIALS: 50000n,
        P1_BWP: 55000n,
        P2_MOTIVATION: 0n,
        P3_BUFFER_AWP: 10000n,
        P4_TAXES: 16500n,
        P5_ENG_SUPERVISION: 5000n,
        P6_COMPANY_EXPENSES: 25000n,
      },
      crewPieceworkWeights: [
        { id: 'EMP_HT_1', weight: 0n },
        { id: 'EMP_HT_2', weight: 0n },
      ],
      crewWorkedMinutesWeights: [
        { id: 'EMP_HT_1', weight: 3000n },
        { id: 'EMP_HT_2', weight: 1000n },
      ],
      rules,
      approvedByDirector: true,
      approvalStatus: 'APPROVED',
      approvedByRole: 'DIRECTOR',
      reason: 'All-SHADOW_RUN benchmark project handover approved',
    });
    expect(eopByMinutes.wagesCents).toBeGreaterThan(0n);
    expect(
      (eopByMinutes.crewSharesByEmployee.get('EMP_HT_1') ?? 0n) +
        (eopByMinutes.crewSharesByEmployee.get('EMP_HT_2') ?? 0n),
    ).toBe(eopByMinutes.wagesCents);
    expect(sumPocketVector(eopByMinutes.settledPockets)).toBe(200000n);

    // Both piecework and workedMinutes == 0 -> wagesCents=0n, swept cleanly to P7_MARGIN without ZERO_WEIGHT_SUM
    const eopZeroBoth = settleProjectEopAndSweep({
      projectId: 'PRJ_ZERO_BOTH',
      eopSettlementStatus: 'PENDING_MONTH_CLOSE',
      netRevenueCents: 200000n,
      plannedBwpCents: 60000n,
      plannedMotivationCents: 20000n,
      actualBeforeSweep: {
        P0_MATERIALS: 50000n,
        P1_BWP: 0n,
        P2_MOTIVATION: 0n,
        P3_BUFFER_AWP: 10000n,
        P4_TAXES: 0n,
        P5_ENG_SUPERVISION: 5000n,
        P6_COMPANY_EXPENSES: 25000n,
      },
      crewPieceworkWeights: [{ id: 'EMP_HT_1', weight: 0n }],
      rules,
      approvedByDirector: true,
      approvalStatus: 'APPROVED',
      approvedByRole: 'DIRECTOR',
      reason: 'Zero crew activity buffer sweep',
    });
    expect(eopZeroBoth.wagesCents).toBe(0n);
    expect(eopZeroBoth.burdenCents).toBe(0n);
    expect(eopZeroBoth.sweptToMarginCents).toBe(10000n);
    expect(sumPocketVector(eopZeroBoth.settledPockets)).toBe(200000n);
  });
});
