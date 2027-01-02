// @invariant [INV-01], [INV-03], [INV-06], [INV-08]
// @contract [CTR-02], [CTR-08]
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTALLATION_STAGES, parseRulesParameters, type RulesParameters } from '@dos-cgm/snapshots';
import {
  REQUIRED_SYSTEM_SKUS,
  SeedCatalogValidationError,
  auditCatalogMarginAgainstRules,
  computeSeedCatalogHash,
  loadCyprusSeedCatalogFromFile,
  parseCatalogItemsCsv,
  parseCyprusSeedCatalogJson,
  serializeCatalogItemsCsv,
} from '@dos-cgm/engine';

const SEED_JSON_PATH = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '..',
  'data',
  'cyprus-seed-catalog.v1.json',
);

function createBenchmarkRules(): RulesParameters {
  return parseRulesParameters({
    standard_hour_rate_cents: 2000n,
    bwp_share_of_norm_bps: 7500,
    motivation_share_of_norm_bps: 2600,
    buffer_bps: 1000,
    supervision_bps: 500,
    employer_burden_bps: 3000,
    overhead_to_p6_bps: 4000,
    material_markup_bps: 2000,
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
      db_mm: 1500,
      led_cabinet_mm: 500,
      box_mm: 300,
      fixture_mm: 400,
    },
    waste_factors_bps: {
      engineering_length_factor_bps: 10500,
      bom_cable_waste_factor_bps: 11200,
      bom_conduit_waste_factor_bps: 11000,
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
    handover_inspection_window_minutes: 120,
    realtime_evidence_sla_minutes: 30,
    claim_single_block_minutes_tenths: 300,
    claim_cumulative_window_minutes_tenths: 600,
    verification_sla_minutes: 240,
    geofence_radius_default_m: 150,
    opening_tolerance_diameter_mm: 5,
    opening_tolerance_z_center_mm: 10,
    min_client_version: '1.0.0',
    max_offline_hours: 24,
    benchmark_agreement_ttl_hours: 72,
    xray_prefetch_days: 7,
    clock_skew_tolerance_ms: 30000,
    vat_regimes: {
      ART_11B_REVERSE_CHARGE: 0,
      STANDARD_CY_19: 1900,
      REDUCED_CY_5: 500,
    },
    billing_milestones_bps: [4000, 4000, 2000],
    price_drift_threshold_bps: 500,
    roughin_basket_drift_threshold_bps: 800,
    pip_shift_output_floor_bps: 7000,
    pip_monthly_output_floor_bps: 7000,
    apprentice_supervision_max_per_lead: 2,
    license_expiry_alert_days: 30,
    calibration_due_alert_days: 30,
  });
}

describe('Cyprus Seed Catalog Loader, CSV Round-Trip & 0+7 Pockets Margin Audit ([INV-08])', () => {
  it('loads cyprus-seed-catalog.v1.json, covers all 6 stages & system SKUs, and passes 0+7 Pockets margin audit with 0 blocks', () => {
    const catalog = loadCyprusSeedCatalogFromFile(SEED_JSON_PATH);
    expect(catalog.schema_version).toBe(1);
    expect(catalog.profile_id).toBe('CY_BS7671');
    expect(catalog.catalog_items.length).toBeGreaterThanOrEqual(35);
    expect(catalog.point_assemblies.length).toBeGreaterThanOrEqual(8);
    expect(catalog.containment_assemblies).toHaveLength(4);
    expect(computeSeedCatalogHash(catalog)).toMatch(/^[0-9a-f]{64}$/);

    // Every required system SKU is present
    const skus = new Set(catalog.catalog_items.map((i) => i.sku_code));
    for (const sysSku of REQUIRED_SYSTEM_SKUS) {
      expect(skus.has(sysSku)).toBe(true);
    }

    // All 6 installation stages are covered
    const coveredStages = new Set(
      catalog.catalog_items.map((i) => i.stage).filter((s): s is NonNullable<typeof s> => s !== null),
    );
    for (const st of INSTALLATION_STAGES) {
      expect(coveredStages.has(st)).toBe(true);
    }

    // Every entity starts in SHADOW_RUN
    expect(catalog.catalog_items.every((i) => i.norm_maturity_status === 'SHADOW_RUN')).toBe(true);
    expect(catalog.point_assemblies.every((p) => p.norm_maturity_status === 'SHADOW_RUN')).toBe(true);
    expect(catalog.containment_assemblies.every((c) => c.norm_maturity_status === 'SHADOW_RUN')).toBe(true);

    // Pre-flight 0 + 7 Pockets margin audit against benchmark RulesParameters
    const rules = createBenchmarkRules();
    const audit = auditCatalogMarginAgainstRules(catalog, rules);
    expect(audit.has_blocking_issues).toBe(false);
    expect(audit.blocked_count).toBe(0);
    expect(audit.issues).toEqual([]);
    expect(audit.passed_count).toBe(catalog.catalog_items.length);

    // Underpriced SKU triggers NEGATIVE_LINE_CONTRIBUTION
    const underpricedItem = {
      ...catalog.catalog_items.find((i) => i.cost_class === 'FIELD_LABOR')!,
      sku_code: 'UNDERPRICED_LABOR_TEST',
      norm_minutes_tenths: 600, // 1 hour -> V = 2000c, mandatory P1..P5 = 2956c
      client_price_cents: 1500n,
    };
    const badAudit = auditCatalogMarginAgainstRules([underpricedItem], rules);
    expect(badAudit.has_blocking_issues).toBe(true);
    expect(badAudit.issues[0]?.code).toBe('NEGATIVE_LINE_CONTRIBUTION');
    expect(badAudit.issues[0]?.margin_p7_cents).toBeLessThan(0n);
  });

  it('performs lossless deterministic CSV round-trip for catalog_items and rejects float cent/norm strings', () => {
    const catalog = loadCyprusSeedCatalogFromFile(SEED_JSON_PATH);
    const csvText = serializeCatalogItemsCsv(catalog.catalog_items);
    const parsedItems = parseCatalogItemsCsv(csvText);

    expect(parsedItems).toHaveLength(catalog.catalog_items.length);
    for (let i = 0; i < catalog.catalog_items.length; i += 1) {
      const orig = catalog.catalog_items[i]!;
      const round = parsedItems[i]!;
      expect(round.sku_code).toBe(orig.sku_code);
      expect(round.cost_class).toBe(orig.cost_class);
      expect(round.stage).toBe(orig.stage);
      expect(round.norm_minutes_tenths).toBe(orig.norm_minutes_tenths);
      expect(round.client_price_cents).toBe(orig.client_price_cents);
      expect(round.purchase_cost_cents).toBe(orig.purchase_cost_cents);
      expect(round.client_supplied).toBe(orig.client_supplied);
      expect(round.warranty_clause_key).toBe(orig.warranty_clause_key);
    }

    // Float string in client_price_cents is strictly rejected without parseFloat
    const floatCsv = csvText.replace(',35000,0,', ',350.50,0,');
    expect(() => parseCatalogItemsCsv(floatCsv)).toThrow(SeedCatalogValidationError);
  });

  it('rejects missing system SKUs, dangling assembly SKU references, mixed cost_class, and LIVE_VALIDATED in seed', () => {
    const base = loadCyprusSeedCatalogFromFile(SEED_JSON_PATH);

    // 1) Missing ESTIMATION_FEE_SKU
    expect(() =>
      parseCyprusSeedCatalogJson({
        ...base,
        catalog_items: base.catalog_items.filter((i) => i.sku_code !== 'ESTIMATION_FEE_SKU'),
      }),
    ).toThrow(/MISSING_SYSTEM_SKU:ESTIMATION_FEE_SKU/);

    // 2) Missing EXT_RING_10MM (with point assembly components also stripped so we hit MISSING_SYSTEM_SKU)
    expect(() =>
      parseCyprusSeedCatalogJson({
        ...base,
        catalog_items: base.catalog_items.filter((i) => i.sku_code !== 'EXT_RING_10MM'),
        point_assemblies: base.point_assemblies.map((pa) => ({
          ...pa,
          components: pa.components.filter((c) => c.sku_code !== 'EXT_RING_10MM'),
        })),
      }),
    ).toThrow(/MISSING_SYSTEM_SKU:EXT_RING_10MM/);

    // 3) Dangling bendSku in containment_assemblies
    expect(() =>
      parseCyprusSeedCatalogJson({
        ...base,
        containment_assemblies: base.containment_assemblies.map((ca, idx) =>
          idx === 0
            ? { ...ca, fittings: { ...ca.fittings, bendSku: 'NON_EXISTENT_BEND_SKU' } }
            : ca,
        ),
      }),
    ).toThrow(/DANGLING_FITTING_SKU:CA_TRAY_PERF_200X60:bendSku:NON_EXISTENT_BEND_SKU/);

    // 4) Attempt to mix norm_minutes_tenths > 0 with MATERIAL_SUPPLY ([INV-08])
    expect(() =>
      parseCyprusSeedCatalogJson({
        ...base,
        catalog_items: base.catalog_items.map((item) =>
          item.sku_code === 'BOX_FLUSH_38_10_1G' ? { ...item, norm_minutes_tenths: 50 } : item,
        ),
      }),
    ).toThrow(/COST_CLASS_MIXED_LINE:BOX_FLUSH_38_10_1G/);

    // 5) Attempt to inject LIVE_VALIDATED into initial seed catalog
    expect(() =>
      parseCyprusSeedCatalogJson({
        ...base,
        catalog_items: base.catalog_items.map((item) =>
          item.sku_code === 'BOX_FLUSH_38_10_1G'
            ? { ...item, norm_maturity_status: 'LIVE_VALIDATED' }
            : item,
        ),
      }),
    ).toThrow(/SEED_NORM_MATURITY_MUST_BE_SHADOW_RUN:BOX_FLUSH_38_10_1G/);
  });
});
