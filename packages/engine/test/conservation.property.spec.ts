// @invariant [INV-01], [INV-08]
// @contract [CTR-02], [CTR-03], [CTR-06], [CTR-08]
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  INSTALLATION_STAGES,
  type BudgetAllocationLine,
  type BudgetAllocationSnapshot,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import {
  allocateLargestRemainder,
  buildProjectBudgetFromSnapshot,
  splitByBps,
  sumPocketVector,
} from '@dos-cgm/engine';

const stageArb = fc.constantFrom(...INSTALLATION_STAGES);

const rulesArb: fc.Arbitrary<RulesParameters> = fc
  .record({
    standard_hour_rate_cents: fc.bigInt({ min: 100n, max: 20_000n }),
    bwp_share_of_norm_bps: fc.integer({ min: 0, max: 10000 }),
    motivation_share_of_norm_bps: fc.integer({ min: 0, max: 10000 }),
    buffer_bps: fc.integer({ min: 0, max: 10000 }),
    supervision_bps: fc.integer({ min: 0, max: 10000 }),
    employer_burden_bps: fc.integer({ min: 0, max: 10000 }),
    overhead_to_p6_bps: fc.integer({ min: 0, max: 10000 }),
    material_markup_bps: fc.integer({ min: 0, max: 50000 }),
    markup_to_p6_bps: fc.integer({ min: 0, max: 10000 }),
    eng_service_p5_bps: fc.integer({ min: 0, max: 10000 }),
    debt_recovery_cap_bps: fc.integer({ min: 0, max: 5000 }),
  })
  .map((r): RulesParameters => ({
    ...r,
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
  }));

const lineArb = (idx: number): fc.Arbitrary<BudgetAllocationLine> =>
  fc.oneof(
    // FIELD_LABOR
    fc
      .record({
        stage: stageArb,
        client_price_cents: fc.bigInt({ min: 0n, max: 5_000_000n }),
        seeded_norm_minutes_tenths: fc.integer({ min: 0, max: 120_000 }),
        cancelled: fc.boolean(),
      })
      .map((x): BudgetAllocationLine => ({
        line_id: `L-FL-${String(idx)}`,
        cost_class: 'FIELD_LABOR',
        stage: x.stage,
        norm_maturity_status: 'LIVE_VALIDATED',
        qty: 1,
        client_price_cents: x.client_price_cents,
        material_purchase_cents: 0n,
        client_supplied: false,
        seeded_norm_minutes_tenths: x.seeded_norm_minutes_tenths,
        labor_rate_ref: 'STD',
        cancellation_status: x.cancelled ? 'CANCELLED_PRE_START' : 'ACTIVE',
      })),
    // MATERIAL_SUPPLY (company-supplied)
    fc
      .record({
        client_price_cents: fc.bigInt({ min: 0n, max: 5_000_000n }),
        material_purchase_cents: fc.bigInt({ min: 0n, max: 5_000_000n }),
      })
      .map((x): BudgetAllocationLine => ({
        line_id: `L-MAT-${String(idx)}`,
        cost_class: 'MATERIAL_SUPPLY',
        stage: null,
        norm_maturity_status: 'LIVE_VALIDATED',
        qty: 1,
        client_price_cents: x.client_price_cents,
        material_purchase_cents: x.material_purchase_cents,
        client_supplied: false,
        seeded_norm_minutes_tenths: 0,
        labor_rate_ref: null,
        cancellation_status: 'ACTIVE',
      })),
    // MATERIAL_SUPPLY (CLIENT_SUPPLIED)
    fc.constant<BudgetAllocationLine>({
      line_id: `L-CS-${String(idx)}`,
      cost_class: 'MATERIAL_SUPPLY',
      stage: null,
      norm_maturity_status: 'LIVE_VALIDATED',
      qty: 1,
      client_price_cents: 0n,
      material_purchase_cents: 0n,
      client_supplied: true,
      seeded_norm_minutes_tenths: 0,
      labor_rate_ref: null,
      cancellation_status: 'ACTIVE',
    }),
    // ENGINEERING_SERVICE
    fc
      .bigInt({ min: 0n, max: 2_000_000n })
      .map((price): BudgetAllocationLine => ({
        line_id: `L-ENG-${String(idx)}`,
        cost_class: 'ENGINEERING_SERVICE',
        stage: null,
        norm_maturity_status: 'LIVE_VALIDATED',
        qty: 1,
        client_price_cents: price,
        material_purchase_cents: 0n,
        client_supplied: false,
        seeded_norm_minutes_tenths: 0,
        labor_rate_ref: null,
        cancellation_status: 'ACTIVE',
      })),
  );

const linesArrayArb: fc.Arbitrary<BudgetAllocationLine[]> = fc
  .integer({ min: 1, max: 12 })
  .chain((len) => fc.tuple(...Array.from({ length: len }, (_, i) => lineArb(i))));

describe('Generative Cent-Conservation & Idempotency Laws (fast-check, numRuns: 250)', () => {
  it('conserves 100% of cents across 0 + 7 Pockets for all cost_class combinations and DIRECTOR_DISCOUNT ([INV-01], [INV-08])', () => {
    fc.assert(
      fc.property(
        rulesArb,
        linesArrayArb,
        fc.bigInt({ min: 0n, max: 500_000n }),
        (rules, lines, discountCents) => {
          const snapshot: BudgetAllocationSnapshot = {
            project_id: 'FC_PRJ',
            quote_version_id: 'FC_QV',
            vat_regime: 'STANDARD_CY_19',
            graph_expected_roughin_cents: 100_000n,
            lines,
            adjustments:
              discountCents > 0n
                ? [
                    {
                      kind: 'DIRECTOR_DISCOUNT',
                      amount_cents: discountCents,
                      reason: 'Commercial package discount',
                    },
                  ]
                : [],
          };

          const budget = buildProjectBudgetFromSnapshot(snapshot, rules);

          const expectedGross = lines
            .filter((l) => l.cancellation_status !== 'CANCELLED_PRE_START')
            .reduce((acc, l) => acc + l.client_price_cents, 0n);
          const expectedNet = expectedGross - discountCents;

          expect(budget.grossLinesCents).toBe(expectedGross);
          expect(budget.netRevenueCents).toBe(expectedNet);
          expect(sumPocketVector(budget.pockets)).toBe(expectedNet);

          const stageMotivationSum = INSTALLATION_STAGES.reduce(
            (acc, st) => acc + budget.motivationByStage[st],
            0n,
          );
          expect(stageMotivationSum).toBe(budget.pockets.P2_MOTIVATION);

          for (const alloc of budget.lineAllocations) {
            expect(sumPocketVector(alloc.pockets)).toBe(alloc.clientPriceCents);
            if (alloc.costClass === 'ENGINEERING_SERVICE') {
              expect(alloc.pockets.P0_MATERIALS).toBe(0n);
              expect(alloc.pockets.P1_BWP).toBe(0n);
              expect(alloc.pockets.P2_MOTIVATION).toBe(0n);
              expect(alloc.pockets.P3_BUFFER_AWP).toBe(0n);
            }
            if (alloc.costClass === 'FIELD_LABOR') {
              expect(alloc.pockets.P0_MATERIALS).toBe(0n);
            }
            if (alloc.clientSupplied) {
              expect(sumPocketVector(alloc.pockets)).toBe(0n);
            }
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('conserves totalCents, bounds error < 1 cent, and is permutation-invariant in allocateLargestRemainder ([INV-01])', () => {
    const weightsArb = fc
      .array(fc.bigInt({ min: 0n, max: 1_000_000n }), { minLength: 1, maxLength: 15 })
      .filter((ws) => ws.some((w) => w > 0n))
      .map((ws) => ws.map((weight, i) => ({ id: `id-${String(i).padStart(3, '0')}`, weight })));

    fc.assert(
      fc.property(
        fc.bigInt({ min: -5_000_000n, max: 5_000_000n }),
        weightsArb,
        (totalCents, weights) => {
          const mapForward = allocateLargestRemainder(totalCents, weights);
          const permuted = [...weights].reverse();
          const mapReversed = allocateLargestRemainder(totalCents, permuted);

          const weightSum = weights.reduce((acc, w) => acc + w.weight, 0n);
          let allocatedSum = 0n;

          for (const item of weights) {
            const share = mapForward.get(item.id)!;
            expect(mapReversed.get(item.id)).toBe(share);
            allocatedSum += share;

            // |share - (totalCents * w_i) / W| < 1  <=>  |share * W - totalCents * w_i| < W
            const diffScaled = share * weightSum - totalCents * item.weight;
            const absDiffScaled = diffScaled < 0n ? -diffScaled : diffScaled;
            expect(absDiffScaled < weightSum).toBe(true);
          }

          expect(allocatedSum).toBe(totalCents);
        },
      ),
      { numRuns: 250 },
    );
  });

  it('conserves totalCents and sign symmetry in splitByBps ([INV-01])', () => {
    const bpsListArb = fc
      .array(fc.integer({ min: 0, max: 10000 }), { minLength: 1, maxLength: 8 })
      .map((raw) => {
        const sum = raw.reduce((a, b) => a + b, 0);
        if (sum === 0) {
          const out = raw.map(() => 0n);
          out[out.length - 1] = 10000n;
          return out;
        }
        let acc = 0n;
        const scaled = raw.map((v, idx) => {
          if (idx === raw.length - 1) {
            return 10000n - acc;
          }
          const part = (BigInt(v) * 10000n) / BigInt(sum);
          acc += part;
          return part;
        });
        return scaled;
      });

    fc.assert(
      fc.property(
        fc.bigInt({ min: -10_000_000n, max: 10_000_000n }),
        bpsListArb,
        (totalCents, bpsList) => {
          const posShares = splitByBps(totalCents, bpsList);
          const negShares = splitByBps(-totalCents, bpsList);

          expect(posShares.reduce((a, b) => a + b, 0n)).toBe(totalCents);
          expect(negShares).toEqual(posShares.map((s) => -s));
        },
      ),
      { numRuns: 250 },
    );
  });
});
