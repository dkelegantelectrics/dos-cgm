// @invariant [INV-01], [INV-03], [INV-05], [INV-08]
// @contract [CTR-04], [CTR-06], [CTR-08]
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { RulesParameters } from '@dos-cgm/snapshots';
import {
  computeFieldEmployeeMonthlyPayroll,
  floorBps,
  parseRulesParameters,
  settleProjectEopAndSweep,
  sumPocketVector,
  type BonusDebtRecord,
} from '@dos-cgm/engine';

function createPropertyRules(params: {
  readonly standardHourRateCents: bigint;
  readonly debtRecoveryCapBps: number;
  readonly stageHoldBps: number;
  readonly eopCrewShareBps: number;
  readonly employerBurdenBps: number;
}): RulesParameters {
  return parseRulesParameters({
    standard_hour_rate_cents: params.standardHourRateCents,
    bwp_share_of_norm_bps: 7500,
    motivation_share_of_norm_bps: 2600,
    buffer_bps: 1000,
    supervision_bps: 500,
    employer_burden_bps: params.employerBurdenBps,
    overhead_to_p6_bps: 4000,
    material_markup_bps: 1000,
    markup_to_p6_bps: 4000,
    eng_service_p5_bps: 3500,
    escrow_hold_bps: {
      by_stage: {
        STAGE_1_BOXES: params.stageHoldBps,
        STAGE_2_CONTAINMENT: params.stageHoldBps,
        STAGE_3_CABLING: params.stageHoldBps,
        STAGE_4_DB_ENCLOSURES: params.stageHoldBps,
        STAGE_5_SECOND_FIX: params.stageHoldBps,
        STAGE_6_TESTING_EAC: params.stageHoldBps,
      },
      by_origin_override: {
        EXTRA_WORK: 0,
        CLIENT_RECOVERY: 0,
        REWORK: 0,
        WARRANTY_DLP: 0,
      },
    },
    debt_recovery_cap_bps: params.debtRecoveryCapBps,
    stand_down_burn_gap_bps: 1500,
    stand_down_sync_grace_minutes: 60,
    zero_defect_nodes: 10,
    zero_defect_bps: 500,
    eop_crew_share_bps: params.eopCrewShareBps,
    itr_bonus_target_bps: 1500,
    verification_cutoff_business_days: 2,
    'feature_flag.mentorship_bonus': 'OFF',
    quote_validity_days: 30,
    headroom_bps: 2500,
    stair_collector_fill_headroom_bps: 2500,
    tail_lengths_mm: { db_mm: 1200, led_cabinet_mm: 800, box_mm: 200, fixture_mm: 300 },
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
}

describe('Payroll Generative Conservation & Base Protection Laws (fast-check, numRuns: 250)', () => {
  it('Law 1 ([P0 / INV-05]): payableCents >= baseShadowCents + baseLiveCents and debtRecoveryCents <= floor(availablePool * cap / 10000) for all active and offboarding runs', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 15_000 }), // minShadow
        fc.integer({ min: 0, max: 15_000 }), // minLive
        fc.bigInt({ min: 4000n, max: 25_000n }), // baseDailyRateCents
        fc.integer({ min: 0, max: 150_000 }), // acceptedNormMinutesTenths
        fc.bigInt({ min: 0n, max: 10_000_000n }), // openDebtCents
        fc.integer({ min: 0, max: 5000 }), // debtRecoveryCapBps
        fc.integer({ min: 0, max: 10000 }), // stageHoldBps
        fc.boolean(), // isOffboarding
        fc.boolean(), // originSettled
        (
          minShadow,
          minLive,
          baseDailyRateCents,
          normTenths,
          openDebtCents,
          capBps,
          stageHoldBps,
          isOffboarding,
          originSettled,
        ) => {
          const rules = createPropertyRules({
            standardHourRateCents: 2000n,
            debtRecoveryCapBps: capBps,
            stageHoldBps,
            eopCrewShareBps: 5000,
            employerBurdenBps: 3000,
          });

          const openDebts: BonusDebtRecord[] =
            openDebtCents > 0n
              ? [
                  {
                    debtId: 'DEBT-PROP-1',
                    employeeId: 'EMP_HT',
                    originProjectId: 'PRJ_ORIGIN',
                    openedPeriod: '2026-09',
                    openingCents: openDebtCents,
                    recoveredCents: 0n,
                    writtenOffCents: 0n,
                    remainingCents: openDebtCents,
                    recoveryCapBps: capBps,
                    status: 'OPEN',
                  },
                ]
              : [];

          const slip = computeFieldEmployeeMonthlyPayroll({
            employeeId: 'EMP_HT',
            periodKey: '2026-10',
            employeeTrustLevel: 'HIGH_TRUST_BENCHMARK',
            baseDailyRateCents,
            rules,
            shifts: [
              ...(minShadow > 0
                ? [
                    {
                      projectId: 'PRJ_CURR',
                      normMaturityStatus: 'SHADOW_RUN' as const,
                      workedMinutes: minShadow,
                    },
                  ]
                : []),
              ...(minLive > 0
                ? [
                    {
                      projectId: 'PRJ_CURR',
                      normMaturityStatus: 'LIVE_VALIDATED' as const,
                      workedMinutes: minLive,
                    },
                  ]
                : []),
            ],
            tasks:
              normTenths > 0
                ? [
                    {
                      taskId: 'T_LIVE',
                      projectId: 'PRJ_CURR',
                      stage: 'STAGE_3_CABLING',
                      taskOriginKind: 'BASE_CONTRACT',
                      normMaturityStatus: 'LIVE_VALIDATED',
                      acceptedNormMinutesTenths: normTenths,
                    },
                  ]
                : [],
            openDebts,
            originProjectStatuses: {
              PRJ_ORIGIN: originSettled ? 'SETTLED' : 'NOT_ELIGIBLE',
            },
            isOffboarding,
            debtApproval: {
              status: 'APPROVED',
              actorRole: 'DIRECTOR',
              reason: 'Approved generative debt recovery and offboarding write-off',
            },
          });

          expect(slip.baseWorkedCents).toBe(slip.baseShadowCents + slip.baseLiveCents);
          expect(slip.payableCents >= slip.baseWorkedCents).toBe(true);
          expect(
            slip.debtRecoveryCents <=
              floorBps(slip.availableBonusPoolCents, rules.debt_recovery_cap_bps),
          ).toBe(true);

          if (isOffboarding) {
            expect(slip.remainingOpenDebtCents).toBe(0n);
            expect(slip.debtRecoveryCents + slip.unrecoveredLossCents).toBe(openDebtCents);
          } else {
            expect(slip.unrecoveredLossCents).toBe(0n);
            expect(slip.debtRecoveryCents + slip.remainingOpenDebtCents).toBe(
              openDebtCents,
            );
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('Law 2 (Rule A): SHADOW_RUN hours and prior-month ESCROW_RELEASE never cannibalize live bonuses or each other', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10_000 }), // minShadow > 0
        fc.integer({ min: 0, max: 10_000 }), // minLive
        fc.bigInt({ min: 4800n, max: 24_000n }), // baseDailyRateCents
        fc.integer({ min: 0, max: 120_000 }), // liveNormTenths
        fc.bigInt({ min: 0n, max: 500_000n }), // escrowReleaseCents
        fc.integer({ min: 0, max: 10000 }), // stageHoldBps
        (
          minShadow,
          minLive,
          baseDailyRateCents,
          liveNormTenths,
          escrowReleaseCents,
          stageHoldBps,
        ) => {
          const rules = createPropertyRules({
            standardHourRateCents: 2000n,
            debtRecoveryCapBps: 5000,
            stageHoldBps,
            eopCrewShareBps: 5000,
            employerBurdenBps: 3000,
          });

          const liveOnly = computeFieldEmployeeMonthlyPayroll({
            employeeId: 'EMP_HT',
            periodKey: '2026-11',
            employeeTrustLevel: 'HIGH_TRUST_BENCHMARK',
            baseDailyRateCents,
            rules,
            shifts: [
              {
                projectId: 'PRJ_1',
                normMaturityStatus: 'LIVE_VALIDATED',
                workedMinutes: minLive,
              },
            ],
            tasks: [
              {
                taskId: 'T_LIVE',
                projectId: 'PRJ_1',
                stage: 'STAGE_3_CABLING',
                taskOriginKind: 'BASE_CONTRACT',
                normMaturityStatus: 'LIVE_VALIDATED',
                acceptedNormMinutesTenths: liveNormTenths,
              },
            ],
            escrowReleaseCents,
            escrowReleaseProjectId: 'PRJ_1',
          });

          const withShadow = computeFieldEmployeeMonthlyPayroll({
            employeeId: 'EMP_HT',
            periodKey: '2026-11',
            employeeTrustLevel: 'HIGH_TRUST_BENCHMARK',
            baseDailyRateCents,
            rules,
            shifts: [
              {
                projectId: 'PRJ_1',
                normMaturityStatus: 'LIVE_VALIDATED',
                workedMinutes: minLive,
              },
              {
                projectId: 'PRJ_1',
                normMaturityStatus: 'SHADOW_RUN',
                workedMinutes: minShadow,
              },
            ],
            tasks: [
              {
                taskId: 'T_LIVE',
                projectId: 'PRJ_1',
                stage: 'STAGE_3_CABLING',
                taskOriginKind: 'BASE_CONTRACT',
                normMaturityStatus: 'LIVE_VALIDATED',
                acceptedNormMinutesTenths: liveNormTenths,
              },
              {
                taskId: 'T_SHADOW',
                projectId: 'PRJ_1',
                stage: 'STAGE_4_DB_ENCLOSURES',
                taskOriginKind: 'BASE_CONTRACT',
                normMaturityStatus: 'SHADOW_RUN',
                acceptedNormMinutesTenths: 3000,
              },
            ],
            escrowReleaseCents,
            escrowReleaseProjectId: 'PRJ_1',
          });

          expect(withShadow.availExcessCents).toBe(liveOnly.availExcessCents);
          expect(withShadow.heldExcessCents).toBe(liveOnly.heldExcessCents);
          expect(withShadow.escrowReleaseCents).toBe(escrowReleaseCents);
          expect(withShadow.monthlyPieceToBaseBps).toBe(liveOnly.monthlyPieceToBaseBps);
          expect(withShadow.payableCents).toBe(
            liveOnly.payableCents + withShadow.baseShadowCents,
          );
        },
      ),
      { numRuns: 250 },
    );
  });

  it('Law 3 (Rule F): zero double-payment across verification_cutoff_at — two-month sum equals timely inspection sum to the cent', () => {
    // With standard_hour_rate_cents = 600n and baseDailyRateCents = 480n,
    // 1 minute worked = 1 cent base, and 1 tenth norm minute = 1 cent piecework,
    // covering every exact integer cent value B1, P1, P_def, B2, P2 >= B2!
    const rules = createPropertyRules({
      standardHourRateCents: 600n,
      debtRecoveryCapBps: 5000,
      stageHoldBps: 0,
      eopCrewShareBps: 5000,
      employerBurdenBps: 3000,
    });

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500_000 }), // B1 cents
        fc.integer({ min: 0, max: 500_000 }), // P1 cents
        fc.integer({ min: 0, max: 500_000 }), // P_def cents
        fc.integer({ min: 0, max: 500_000 }), // B2 cents
        fc.integer({ min: 0, max: 500_000 }), // extra2 >= 0 => P2 = B2 + extra2 >= B2
        (b1Int, p1Int, pDefInt, b2Int, extra2Int) => {
          const p2Int = b2Int + extra2Int;

          // Scenario A: Deferred across verification_cutoff_at
          const m1Deferred = computeFieldEmployeeMonthlyPayroll({
            employeeId: 'EMP_RULE_F',
            periodKey: '2026-10',
            employeeTrustLevel: 'VERIFIED_TRUST',
            baseDailyRateCents: 480n,
            rules,
            shifts: [
              { projectId: 'PRJ_F', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: b1Int },
            ],
            tasks: [
              {
                taskId: 'T_M1_OK',
                projectId: 'PRJ_F',
                stage: 'STAGE_3_CABLING',
                taskOriginKind: 'BASE_CONTRACT',
                normMaturityStatus: 'LIVE_VALIDATED',
                qaVerdict: 'APPROVED',
                acceptedNormMinutesTenths: p1Int,
              },
              {
                taskId: 'T_M1_DEF',
                projectId: 'PRJ_F',
                stage: 'STAGE_3_CABLING',
                taskOriginKind: 'BASE_CONTRACT',
                normMaturityStatus: 'LIVE_VALIDATED',
                qaVerdict: 'NEED_INSPECTION',
                acceptedNormMinutesTenths: pDefInt,
              },
            ],
          });

          const carry = m1Deferred.deferredCarryovers[0]!;
          const m2Deferred = computeFieldEmployeeMonthlyPayroll({
            employeeId: 'EMP_RULE_F',
            periodKey: '2026-11',
            employeeTrustLevel: 'VERIFIED_TRUST',
            baseDailyRateCents: 480n,
            rules,
            shifts: [
              { projectId: 'PRJ_F', normMaturityStatus: 'LIVE_VALIDATED', workedMinutes: b2Int },
            ],
            tasks: [
              {
                taskId: 'T_M2_OK',
                projectId: 'PRJ_F',
                stage: 'STAGE_3_CABLING',
                taskOriginKind: 'BASE_CONTRACT',
                normMaturityStatus: 'LIVE_VALIDATED',
                qaVerdict: 'APPROVED',
                acceptedNormMinutesTenths: p2Int,
              },
            ],
            approvedDeferredTasks: [
              {
                taskId: carry.taskId,
                projectId: carry.projectId,
                deferredFromPeriodKey: carry.deferredFromPeriodKey,
                stage: carry.stage,
                taskOriginKind: carry.taskOriginKind,
                acceptedNormMinutesTenths: pDefInt,
                priorBaseTopupOffsetCents: carry.priorBaseTopupOffsetCents,
              },
            ],
          });

          // Scenario B: Timely inspection before verification_cutoff_at in Month 1
          const B1 = BigInt(b1Int);
          const P1 = BigInt(p1Int);
          const PDef = BigInt(pDefInt);
          const P2 = BigInt(p2Int);
          const timelyM1 = P1 + PDef > B1 ? P1 + PDef : B1;
          const timelyTotal = timelyM1 + P2;

          expect(m1Deferred.payableCents + m2Deferred.payableCents).toBe(timelyTotal);
          if (P1 + PDef >= B1) {
            expect(m1Deferred.payableCents + m2Deferred.payableCents).toBe(
              P1 + PDef + P2,
            );
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('Law 4 (Closing Sweep Conservation): sum(actualP0..P7) === netRevenueCents with 0n cent drift across all EoP gate outcomes', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 5_000_000n }), // netRevenueCents
        fc.bigInt({ min: 0n, max: 1_000_000n }), // plannedBwpCents
        fc.bigInt({ min: 0n, max: 500_000n }), // plannedMotivationCents
        fc.bigInt({ min: 0n, max: 1_000_000n }), // actualP0
        fc.bigInt({ min: 0n, max: 1_000_000n }), // actualP1
        fc.bigInt({ min: 0n, max: 500_000n }), // actualP2
        fc.bigInt({ min: 0n, max: 200_000n }), // remainingBuffer P3
        fc.bigInt({ min: 0n, max: 400_000n }), // actualP4
        fc.bigInt({ min: 0n, max: 200_000n }), // actualP5
        fc.bigInt({ min: 0n, max: 500_000n }), // actualP6
        fc.integer({ min: 0, max: 10000 }), // eopCrewShareBps
        fc.integer({ min: 0, max: 5000 }), // employerBurdenBps
        fc.array(fc.bigInt({ min: 1n, max: 500_000n }), { minLength: 1, maxLength: 6 }), // crew weights
        (
          netRevenueCents,
          plannedBwpCents,
          plannedMotivationCents,
          p0,
          p1,
          p2,
          p3,
          p4,
          p5,
          p6,
          eopCrewShareBps,
          employerBurdenBps,
          crewRawWeights,
        ) => {
          const rules = createPropertyRules({
            standardHourRateCents: 2000n,
            debtRecoveryCapBps: 5000,
            stageHoldBps: 0,
            eopCrewShareBps,
            employerBurdenBps,
          });

          const crewWeights = crewRawWeights.map((w, idx) => ({
            id: `EMP_${String(idx)}`,
            weight: w,
          }));

          const settled = settleProjectEopAndSweep({
            projectId: 'PRJ_SWEEP',
            eopSettlementStatus: 'PENDING_MONTH_CLOSE',
            netRevenueCents,
            plannedBwpCents,
            plannedMotivationCents,
            actualBeforeSweep: {
              P0_MATERIALS: p0,
              P1_BWP: p1,
              P2_MOTIVATION: p2,
              P3_BUFFER_AWP: p3,
              P4_TAXES: p4,
              P5_ENG_SUPERVISION: p5,
              P6_COMPANY_EXPENSES: p6,
            },
            crewPieceworkWeights: crewWeights,
            rules,
            approvedByDirector: true,
            approvedByRole: 'DIRECTOR',
            approvalStatus: 'APPROVED',
            reason: 'Automated closing sweep verification',
          });

          expect(settled.eopSettlementStatus).toBe('SETTLED');
          expect(settled.settledPockets.P3_BUFFER_AWP).toBe(0n);
          expect(sumPocketVector(settled.settledPockets)).toBe(netRevenueCents);

          let crewSum = 0n;
          for (const share of settled.crewSharesByEmployee.values()) {
            crewSum += share;
          }
          expect(crewSum).toBe(settled.wagesCents);
          expect(settled.drawCents + settled.sweptToMarginCents).toBe(p3);
        },
      ),
      { numRuns: 250 },
    );
  });
});
