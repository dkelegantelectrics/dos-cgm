// @invariant [INV-01], [INV-03], [INV-04], [INV-06]
// @contract [CTR-01], [CTR-08]
import { describe, expect, it } from 'vitest';
import { findZeroCentsViolations, parseRulesParameters, type RulesParameters } from '@dos-cgm/snapshots';
import {
  BOX_COMPONENT_VOLUMES_MM3,
  CONDUCTOR_COLOURS,
  CY_BS7671_MODULE_HASH,
  LENGTH_FORMULA_SEED,
  MODULE_VERSION,
  TT_RA_MAX_MILLIOHM,
  assertSafeInt,
  bsColorForRole,
  caForLayer,
  cgFor,
  checkIz,
  coils,
  computeBoxVolumeAndRings,
  computeConduitFillBps,
  computeIzMa,
  conduitFillLimitBps,
  createReferenceTableViewer,
  divCeilInt,
  divFloorInt,
  dropAcMv,
  dropDcMv,
  dropRingMv,
  evaluateAcCircuitWithExplain,
  evaluateDcLedZoneWithExplain,
  lBomCableMm,
  lBomConduitMm,
  lEngMm,
  lengthConfigFromRules,
  pickDcCsa,
  selectLocalIsolator,
  ttMaxRaMilliohm,
  validateDaliSegment,
  validateKnxSegment,
} from '@dos-cgm/engine';

function createCyprusProfileRules(): RulesParameters {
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

describe('cy_bs7671 physical normative module & Explain Calculation ([INV-01], [INV-04], [INV-06])', () => {
  it('enforces integer fixed-point primitives, deterministic module hash, and CSS colour tokens', () => {
    expect(MODULE_VERSION).toBe('1.0.0');
    expect(CY_BS7671_MODULE_HASH).toMatch(/^[0-9a-f]{64}$/);

    expect(assertSafeInt(28000)).toBe(28000);
    expect(() => assertSafeInt(12.5, 'length')).toThrow(/NON_INTEGER_ENGINEERING_VALUE/);
    expect(() => assertSafeInt(Number.NaN)).toThrow(/NON_INTEGER_ENGINEERING_VALUE/);
    expect(() => assertSafeInt(Number.MAX_SAFE_INTEGER + 1)).toThrow(/NON_INTEGER_ENGINEERING_VALUE/);

    expect(divFloorInt(10080 * 10000, 230000)).toBe(438);
    expect(divCeilInt(26666 * 10500, 10000)).toBe(28000);
    expect(divCeilInt(0, 100000)).toBe(0);

    expect(CONDUCTOR_COLOURS).toHaveLength(9);
    for (const row of CONDUCTOR_COLOURS) {
      expect(row.token.startsWith('--wire-')).toBe(true);
      expect(row.token).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(|hsl\(/);
    }
    expect(bsColorForRole('NEUTRAL')).toBe('BLUE');
    expect(bsColorForRole('STRAPPER_2W')).toBe('BLACK_SLEEVED_BROWN');
  });

  it('reproduces End-to-End Example 1 (01 §12.12): 20A Radial, 2.5 mm2, FLOOR_RED 35C, 2 circuits, ExplainCard & TableRowRef resolution', () => {
    const rules = createCyprusProfileRules();
    const cfg = lengthConfigFromRules(rules);
    expect(cfg).toEqual(LENGTH_FORMULA_SEED);

    const res = evaluateAcCircuitWithExplain({
      project_id: '018f0000-0000-7000-8000-000000000001',
      solve_id: '018f0000-0000-7000-8000-000000000002',
      rules_version_id: '018f0000-0000-7000-8000-000000000003',
      subject_id: '018f0000-0000-7000-8000-000000000010',
      subject_label: 'DB-GF Way 4 — Kitchen Radial 20A',
      l_raw_mm: 26666,
      design_current_ma: 20000,
      protective_rating_a: 20,
      declared_csa_x10: 25,
      ref_method: 'C',
      thermal_zone: 'FLOOR_RED',
      carrier_kind: 'ENCLOSED',
      loaded_circuits_in_carrier: 2,
      load_kind: 'POWER',
      topology: 'RADIAL',
      length_config: rules,
    });

    expect(res.l_eng_mm).toBe(28000);
    expect(res.ambient_c).toBe(35);
    expect(res.ca_bps).toBe(9400);
    expect(res.cg_bps).toBe(8000);
    expect(res.it_ma).toBe(27000);
    expect(res.iz_ma).toBe(20304);
    expect(res.required_iz_ma).toBe(20000);
    expect(res.drop_mv).toBe(10080);
    expect(res.limit_mv).toBe(11500);
    expect(res.drop_bps).toBe(438);
    expect(res.overall).toBe('PASS');

    // ExplainCard validation: zero *_cents ([INV-04]), valid XPL- Crockford Base32 ID, all TableRowRef resolve
    const card = res.card;
    expect(card.card_id).toMatch(/^XPL-[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(card.module_version).toBe(MODULE_VERSION);
    expect(card.module_hash).toBe(CY_BS7671_MODULE_HASH);
    expect(card.steps.map((s) => s.key)).toEqual([
      'LENGTH_ENG',
      'DESIGN_CURRENT',
      'AMBIENT_CA',
      'GROUPING_CG',
      'BASE_CURRENT_IT',
      'IZ_CHECK',
      'VOLTAGE_DROP_AC',
    ]);
    expect(findZeroCentsViolations(card)).toEqual([]);
    expect(JSON.stringify(card)).not.toContain('_cents');

    const viewer = createReferenceTableViewer();
    const refs = card.steps.flatMap((s) => s.table_refs);
    expect(refs.length).toBeGreaterThanOrEqual(4);
    for (const ref of refs) {
      const resolved = viewer.resolve(ref);
      expect(resolved).not.toBeNull();
      expect(resolved?.versionMatch).toBe(true);
    }

    // BOM length & coil calculations from RulesParameters
    expect(lBomCableMm(26666, rules)).toBe(29866);
    expect(lBomConduitMm(26666, rules)).toBe(29333);
    expect(coils(240000, rules)).toBe(3);
  });

  it('reproduces Ring Final Example (01 §12.12): 32A Ring Final auto-upsize 2.5 -> 4.0 mm2 & eligibility bounds', () => {
    const rules = createCyprusProfileRules();

    // Direct check at 2.5 mm2 fails Iz (20304 < 21440), while voltage drop at 2.5 mm2 is 6912 mV
    expect(computeIzMa(25, 'C', 9400, 8000)).toBe(20304);
    const iz25 = checkIz({
      csaX10: 25,
      refMethod: 'C',
      caBps: 9400,
      cgBps: 8000,
      ratingA: 32,
      topology: 'RING_FINAL',
    });
    expect(iz25.requiredIzMa).toBe(21440);
    expect(iz25.pass).toBe(false);
    expect(dropRingMv(25, 24000, 64000)).toBe(6912);

    // Ring final eligibility rejects 1.5 mm2 or >32A protection
    expect(
      checkIz({
        csaX10: 15,
        refMethod: 'C',
        caBps: 10000,
        cgBps: 10000,
        ratingA: 32,
        topology: 'RING_FINAL',
      }).ringFinalEligible,
    ).toBe(false);
    expect(
      checkIz({
        csaX10: 40,
        refMethod: 'C',
        caBps: 10000,
        cgBps: 10000,
        ratingA: 40,
        topology: 'RING_FINAL',
      }).ringFinalEligible,
    ).toBe(false);

    // Auto-upsize resolves to 4.0 mm2 (Iz = 27824 mA >= 21440 mA, dropRingMv = 4224 mV)
    // l_raw_mm = 60952 -> ceil(60952 * 10500 / 10000) = 64000 mm
    const evalRing = evaluateAcCircuitWithExplain({
      project_id: '018f0000-0000-7000-8000-000000000001',
      solve_id: '018f0000-0000-7000-8000-000000000002',
      rules_version_id: '018f0000-0000-7000-8000-000000000003',
      subject_id: '018f0000-0000-7000-8000-000000000011',
      subject_label: 'DB-GF Way 5 — 32A Ring Final',
      l_raw_mm: 60952,
      design_current_ma: 24000,
      protective_rating_a: 32,
      declared_csa_x10: 25,
      ref_method: 'C',
      thermal_zone: 'FLOOR_RED',
      loaded_circuits_in_carrier: 2,
      load_kind: 'POWER',
      topology: 'RING_FINAL',
      auto_upsize: true,
      length_config: rules,
    });

    expect(evalRing.l_eng_mm).toBe(64000);
    expect(evalRing.effective_csa_x10).toBe(40);
    expect(evalRing.iz_ma).toBe(27824);
    expect(evalRing.drop_mv).toBe(4224);
    expect(evalRing.overall).toBe('PASS');
    expect(evalRing.upsize_history).toEqual([
      {
        iteration: 1,
        from_csa_x10: 25,
        to_csa_x10: 40,
        trigger_step: 'IZ_CHECK',
      },
    ]);
  });

  it('reproduces End-to-End DC LED Example (01 §12.12): 24V 4.8m 14.4W/m at 18m, 6m, and hard-limit overflow', () => {
    const rules = createCyprusProfileRules();

    // Long 18000 mm feed -> 4.0 mm2 (535 mV, 222 bps, TARGET), 100W driver
    const longRes = evaluateDcLedZoneWithExplain({
      project_id: '018f0000-0000-7000-8000-000000000001',
      solve_id: '018f0000-0000-7000-8000-000000000002',
      rules_version_id: '018f0000-0000-7000-8000-000000000003',
      subject_id: '018f0000-0000-7000-8000-000000000021',
      subject_label: 'Living Cove 24V LED',
      strip_length_mm: 4800,
      watts_per_meter_x10: 144,
      voltage_dc: 24,
      l_eng_mm: 18000,
      headroom_bps: rules.headroom_bps,
      length_config: rules,
    });

    expect(longRes.power_mw).toBe(69120);
    expect(longRes.required_driver_mw).toBe(86400);
    expect(longRes.selected_driver_w).toBe(100);
    expect(longRes.current_ma).toBe(2880);
    expect(dropDcMv(15, 2880, 18000)).toBe(1426);
    expect(dropDcMv(25, 2880, 18000)).toBe(856);
    expect(dropDcMv(40, 2880, 18000)).toBe(535);
    expect(longRes.picked_csa).toEqual({
      csa: 40,
      dropMv: 535,
      dropBps: 222,
      band: 'TARGET',
    });
    expect(longRes.double_feed_required).toBe(false);
    expect(longRes.overall).toBe('PASS');
    expect(findZeroCentsViolations(longRes.card)).toEqual([]);

    // Short 6000 mm feed -> 1.5 mm2 (476 mV, 198 bps, TARGET)
    const shortPick = pickDcCsa(24000, 2880, 6000);
    expect(shortPick).toEqual({
      csa: 15,
      dropMv: 476,
      dropBps: 198,
      band: 'TARGET',
    });

    // Excessive 35000 mm feed -> exceeds 400 bps (960 mV) even at 4.0 mm2 -> null / VOLTAGE_DROP_DC_EXCEEDED
    expect(pickDcCsa(24000, 2880, 35000)).toBeNull();
    const failRes = evaluateDcLedZoneWithExplain({
      project_id: '018f0000-0000-7000-8000-000000000001',
      solve_id: '018f0000-0000-7000-8000-000000000002',
      rules_version_id: '018f0000-0000-7000-8000-000000000003',
      subject_id: '018f0000-0000-7000-8000-000000000022',
      subject_label: 'Overlong Garden Cove 24V LED',
      strip_length_mm: 6000,
      watts_per_meter_x10: 144,
      voltage_dc: 24,
      feed_points: 1,
      l_eng_mm: 35000,
      headroom_bps: rules.headroom_bps,
      length_config: rules,
    });
    expect(failRes.overall).toBe('FAIL');
    expect(failRes.alerts).toContain('VOLTAGE_DROP_DC_EXCEEDED');
    expect(failRes.alerts).toContain('LED_DOUBLE_FEED_REQUIRED');
  });

  it('evaluates S11 38+10 backboxes (0/1/2 EXT_RING_10MM, smart module min ring, DRYWALL ON_SITE, BOX_VOLUME_EXCEEDED)', () => {
    // 1) Simple 1-gang switch (1 mech + 3 x 1.5mm2 wires = 25000 + 66000 = 91000 <= 235200) -> 0 rings (48 mm)
    const zeroRings = computeBoxVolumeAndRings({
      box_id: 'box-0',
      gangs: 1,
      mechanisms: [{ mechanism_key: '1W', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.MODULAR_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 15, count: 3 }],
      transit_wago_count: 0,
      has_dimmer_mechanism: false,
      wall_type: 'MASONRY',
    });
    expect(zeroRings.rings).toBe(0);
    expect(zeroRings.effective_depth_mm).toBe(48);
    expect(zeroRings.field_resolution).toBeNull();
    expect(zeroRings.blocking).toBe(false);

    // 2) Embedded Shelly Plus 1PM forces min 1 ring (58 mm), and DRYWALL sets field_resolution = 'ON_SITE'
    const smartDrywall = computeBoxVolumeAndRings({
      box_id: 'box-1',
      gangs: 1,
      mechanisms: [{ mechanism_key: 'PUSH_NO', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.PUSH_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 15, count: 4 }],
      transit_wago_count: 1,
      embedded_smart_module: 'SHELLY_PLUS_1PM',
      has_dimmer_mechanism: false,
      wall_type: 'DRYWALL',
    });
    expect(smartDrywall.rings).toBe(1);
    expect(smartDrywall.effective_depth_mm).toBe(58);
    expect(smartDrywall.field_resolution).toBe('ON_SITE');
    expect(smartDrywall.alerts).toContain('BOX_RING_ADDED');

    // 3) Shelly Plus 2PM + 6 x 2.5mm2 + 3 transit Wago = 25000 + 70000 + 180000 + 42000 = 317000 mm3
    // 1 ring cap = 284200 < 317000 <= 2 rings cap = 333200 -> 2 rings (68 mm)
    const twoRings = computeBoxVolumeAndRings({
      box_id: 'box-2',
      gangs: 1,
      mechanisms: [{ mechanism_key: 'SHUTTER_UP_DN', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.MODULAR_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 25, count: 6 }],
      transit_wago_count: 3,
      embedded_smart_module: 'SHELLY_PLUS_2PM',
      has_dimmer_mechanism: false,
      wall_type: 'MASONRY',
    });
    expect(twoRings.rings).toBe(2);
    expect(twoRings.effective_depth_mm).toBe(68);
    expect(twoRings.blocking).toBe(false);

    // 4) Overloaded 1-gang > 333200 mm3 -> BOX_VOLUME_EXCEEDED (blocking)
    const overflow = computeBoxVolumeAndRings({
      box_id: 'box-over',
      gangs: 1,
      mechanisms: [{ mechanism_key: 'DIMMER', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.DIMMER_MECHANISM }],
      devices: [{ device_key: 'SHELLY_PLUS_2PM', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.SHELLY_PLUS_2PM }],
      conductors: [{ csa_x10: 25, count: 8 }],
      transit_wago_count: 3,
      embedded_smart_module: 'SHELLY_PLUS_2PM',
      has_dimmer_mechanism: true,
      wall_type: 'MASONRY',
    });
    expect(overflow.exceeded).toBe(true);
    expect(overflow.blocking).toBe(true);
    expect(overflow.rings).toBeNull();
    expect(overflow.alerts).toContain('BOX_VOLUME_EXCEEDED');
  });

  it('selects S13 Mandatory Local Isolators across all 5 rating bands and WC_FAN_PERM_LIVE_GANG exemption', () => {
    const mkIsoClaim = (
      watts: number,
      ibMa: number,
      exemption: 'NONE' | 'WC_FAN_PERM_LIVE_GANG' = 'NONE',
    ) => ({
      watts,
      local_isolator: {
        appliance_node_id: 'node-app',
        appliance_kind: 'FIXED_APPLIANCE',
        ib_ma: ibMa,
        power_source: 'DEDICATED_DB_WAY' as const,
        existing_isolator_node_id: null,
        exemption,
      },
    });

    expect(selectLocalIsolator(mkIsoClaim(120, 522)).isolator_type).toBe('FCU_3A_SW');
    expect(selectLocalIsolator(mkIsoClaim(690, 3000)).isolator_type).toBe('FCU_3A_SW');
    expect(selectLocalIsolator(mkIsoClaim(2200, 9566)).isolator_type).toBe('FCU_13A_SW');
    expect(selectLocalIsolator(mkIsoClaim(2990, 13000)).isolator_type).toBe('FCU_13A_SW');
    expect(selectLocalIsolator(mkIsoClaim(3800, 16522)).isolator_type).toBe('DP_20A');
    expect(selectLocalIsolator(mkIsoClaim(6500, 28261)).isolator_type).toBe('DP_32A');
    expect(selectLocalIsolator(mkIsoClaim(9200, 40000)).isolator_type).toBe('DP_45A');

    // WC fan exemption with L_perm gang present -> passes without adding isolator
    const wcOk = selectLocalIsolator(mkIsoClaim(35, 153, 'WC_FAN_PERM_LIVE_GANG'), true);
    expect(wcOk.blocking).toBe(false);
    expect(wcOk.isolator_type).toBeNull();
    expect(wcOk.action).toBe('EXEMPT_PERM_LIVE_GANG');

    // WC fan exemption missing L_perm gang -> blocking LOCAL_ISOLATOR_MISSING
    const wcMissing = selectLocalIsolator(mkIsoClaim(35, 153, 'WC_FAN_PERM_LIVE_GANG'), false);
    expect(wcMissing.blocking).toBe(true);
    expect(wcMissing.alerts).toContain('LOCAL_ISOLATOR_MISSING');
  });

  it('validates S15.1 DALI segments (64 addresses, 250 mA, 2000 mV drop at rho=17500, ring & long-star blocks)', () => {
    // Boundary PASS: 1 PSU + 64 drivers (250 mA total), 200 m on 1.0 mm2 -> R = 7 Ohm, dV = 1750 mV <= 2000 mV
    const devices64 = [
      { id: 'psu', vertex_id: 'v0', role: 'PSU' as const, bus_current_ma: 0, addresses_used: 0 },
      ...Array.from({ length: 64 }, (_, i) => ({
        id: `drv-${String(i)}`,
        vertex_id: 'v1',
        role: 'DRIVER' as const,
        bus_current_ma: i < 58 ? 4 : 3, // 58*4 + 6*3 = 232 + 18 = 250 mA
        addresses_used: 1,
      })),
    ];

    const validDali = validateDaliSegment({
      segment_key: 'DALI-GF-1',
      vertices: [
        { id: 'v0', room_id: 'r1' },
        { id: 'v1', room_id: 'r1' },
      ],
      edges: [
        { id: 'e1', from_vertex_id: 'v0', to_vertex_id: 'v1', length_mm: 200000, csa_x10: 10 },
      ],
      devices: devices64,
    });
    expect(validDali.pass).toBe(true);
    expect(validDali.metrics.addresses_used).toBe(64);
    expect(validDali.metrics.bus_current_ma).toBe(250);
    expect(validDali.metrics.drop_mv).toBe(1750);

    // 65 addresses + 252 mA + 240 m (> 2000 mV drop) -> blocks
    const overDali = validateDaliSegment({
      segment_key: 'DALI-OVER',
      vertices: [{ id: 'v0' }, { id: 'v1' }],
      edges: [
        { id: 'e1', from_vertex_id: 'v0', to_vertex_id: 'v1', length_mm: 240000, csa_x10: 10 },
      ],
      devices: [
        ...devices64,
        { id: 'drv-65', vertex_id: 'v1', role: 'DRIVER', bus_current_ma: 2, addresses_used: 1 },
      ],
    });
    expect(overDali.pass).toBe(false);
    const overCodes = overDali.alerts.map((a) => a.code);
    expect(overCodes).toContain('DALI_ADDRESS_LIMIT_EXCEEDED');
    expect(overCodes).toContain('DALI_BUS_CURRENT_EXCEEDED');
    expect(overCodes).toContain('DALI_VOLTAGE_DROP_EXCEEDED');

    // Ring topology forbidden
    const ringDali = validateDaliSegment({
      segment_key: 'DALI-RING',
      vertices: [{ id: 'v0' }, { id: 'v1' }, { id: 'v2' }],
      edges: [
        { id: 'e1', from_vertex_id: 'v0', to_vertex_id: 'v1', length_mm: 10000, csa_x10: 15 },
        { id: 'e2', from_vertex_id: 'v1', to_vertex_id: 'v2', length_mm: 10000, csa_x10: 15 },
        { id: 'e3', from_vertex_id: 'v2', to_vertex_id: 'v0', length_mm: 10000, csa_x10: 15 },
      ],
      devices: [
        { id: 'psu', vertex_id: 'v0', role: 'PSU', bus_current_ma: 0 },
        { id: 'd1', vertex_id: 'v1', role: 'DRIVER', bus_current_ma: 2 },
      ],
    });
    expect(ringDali.pass).toBe(false);
    expect(ringDali.alerts.map((a) => a.code)).toContain('DALI_RING_TOPOLOGY_FORBIDDEN');

    // Long star (> 10000 mm branch leg) forbidden
    const starDali = validateDaliSegment({
      segment_key: 'DALI-STAR',
      vertices: [
        { id: 'v0', room_id: 'r1' },
        { id: 'hub', room_id: 'r1' },
        { id: 'leafA', room_id: 'r1' },
        { id: 'leafB', room_id: 'r1' },
      ],
      edges: [
        { id: 'e0', from_vertex_id: 'v0', to_vertex_id: 'hub', length_mm: 5000, csa_x10: 15 },
        { id: 'eA', from_vertex_id: 'hub', to_vertex_id: 'leafA', length_mm: 12000, csa_x10: 15 },
        { id: 'eB', from_vertex_id: 'hub', to_vertex_id: 'leafB', length_mm: 4000, csa_x10: 15 },
      ],
      devices: [
        { id: 'psu', vertex_id: 'v0', role: 'PSU', bus_current_ma: 0 },
        { id: 'dA', vertex_id: 'leafA', role: 'DRIVER', bus_current_ma: 2 },
        { id: 'dB', vertex_id: 'leafB', role: 'DRIVER', bus_current_ma: 2 },
      ],
    });
    expect(starDali.pass).toBe(false);
    expect(starDali.alerts.map((a) => a.code)).toContain('DALI_LONG_STAR_FORBIDDEN');
  });

  it('validates S15.2 KNX TP segments (64 devices, I_PSU budget, 350/700/1000 m limits, ring block) & ReferenceTableViewer', () => {
    // Valid Y-tree at exact boundary: PSU at center 'vPsu', left branch 350 m, right branch 350 m, third branch 300 m ->
    // PSU->dev = 350 m <= 350 m, dev<->dev = 700 m <= 700 m, total = 1000 m <= 1000 m, 64 devices * 10 mA = 640 mA <= 640 mA
    const knxDevices = [
      { id: 'knx-psu', vertex_id: 'vPsu', role: 'PSU' as const, bus_current_ma: 0, psu_rating_ma: 640 },
      ...Array.from({ length: 64 }, (_, i) => ({
        id: `knx-dev-${String(i)}`,
        vertex_id: i % 2 === 0 ? 'vLeft' : 'vRight',
        role: 'DEVICE' as const,
        bus_current_ma: 10,
      })),
    ];

    const validKnx = validateKnxSegment({
      segment_key: 'KNX-LINE-1',
      vertices: [{ id: 'vPsu' }, { id: 'vLeft' }, { id: 'vRight' }, { id: 'vSpur' }],
      edges: [
        { id: 'eL', from_vertex_id: 'vPsu', to_vertex_id: 'vLeft', length_mm: 350000 },
        { id: 'eR', from_vertex_id: 'vPsu', to_vertex_id: 'vRight', length_mm: 350000 },
        { id: 'eS', from_vertex_id: 'vPsu', to_vertex_id: 'vSpur', length_mm: 300000 },
      ],
      devices: knxDevices,
    });
    expect(validKnx.pass).toBe(true);
    expect(validKnx.metrics.device_count).toBe(64);
    expect(validKnx.metrics.device_current_sum_ma).toBe(640);
    expect(validKnx.metrics.max_psu_to_device_mm).toBe(350000);
    expect(validKnx.metrics.max_device_to_device_mm).toBe(700000);
    expect(validKnx.metrics.total_length_mm).toBe(1000000);

    // Exceeding 64 devices, I_PSU, 350m, 700m, 1000m, and ring
    const invalidKnx = validateKnxSegment({
      segment_key: 'KNX-BAD',
      vertices: [{ id: 'vPsu' }, { id: 'vLeft' }, { id: 'vRight' }],
      edges: [
        { id: 'eL', from_vertex_id: 'vPsu', to_vertex_id: 'vLeft', length_mm: 360000 },
        { id: 'eR', from_vertex_id: 'vPsu', to_vertex_id: 'vRight', length_mm: 360000 },
        { id: 'eExtra', from_vertex_id: 'vLeft', to_vertex_id: 'vFar', length_mm: 300000 },
      ],
      devices: [
        ...knxDevices,
        { id: 'knx-dev-65', vertex_id: 'vFar', role: 'DEVICE', bus_current_ma: 10 },
      ],
    });
    expect(invalidKnx.pass).toBe(false);
    const knxCodes = invalidKnx.alerts.map((a) => a.code);
    expect(knxCodes).toContain('KNX_DEVICE_LIMIT_EXCEEDED');
    expect(knxCodes).toContain('KNX_PSU_CURRENT_EXCEEDED');
    expect(knxCodes).toContain('KNX_PSU_DISTANCE_EXCEEDED');
    expect(knxCodes).toContain('KNX_DEVICE_DISTANCE_EXCEEDED');
    expect(knxCodes).toContain('KNX_TOTAL_LENGTH_EXCEEDED');

    const ringKnx = validateKnxSegment({
      segment_key: 'KNX-RING',
      vertices: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'e1', from_vertex_id: 'a', to_vertex_id: 'b', length_mm: 5000 },
        { id: 'e2', from_vertex_id: 'b', to_vertex_id: 'c', length_mm: 5000 },
        { id: 'e3', from_vertex_id: 'c', to_vertex_id: 'a', length_mm: 5000 },
      ],
      devices: [
        { id: 'psu', vertex_id: 'a', role: 'PSU', bus_current_ma: 0, psu_rating_ma: 640 },
        { id: 'd1', vertex_id: 'b', role: 'DEVICE', bus_current_ma: 10 },
      ],
    });
    expect(ringKnx.pass).toBe(false);
    expect(ringKnx.alerts.map((a) => a.code)).toContain('KNX_RING_TOPOLOGY_FORBIDDEN');

    // Conduit fill, Cg bounds, TT earthing & ReferenceTableViewer checks
    expect(caForLayer('CEILING_BLUE')).toBe(8700);
    expect(cgFor('ENCLOSED', 0)).toBe(10000);
    expect(cgFor('ENCLOSED', 11)).toBe(4500);
    expect(cgFor('ENCLOSED', 21)).toBeNull();
    expect(conduitFillLimitBps(2500, 0)).toBe(4500);
    expect(conduitFillLimitBps(4000, 0)).toBe(4000);
    expect(computeConduitFillBps([{ csa_x10: 25, count: 3 }], 20, 'FLEX_CORRUGATED')).toBeLessThan(4000);
    expect(TT_RA_MAX_MILLIOHM[300]).toBe(166666);
    expect(ttMaxRaMilliohm(300)).toBe(166666);

    const viewer = createReferenceTableViewer();
    expect(viewer.listTables().length).toBeGreaterThanOrEqual(10);
    expect(viewer.getTable('CCC_PVC70_CU_2L').descriptor.source_note).toBe('PROFILE_TABLE_VALUE');
    expect(viewer.getTable('BOX_COMPONENT_VOLUMES').descriptor.source_note).toBe('DESIGN_POLICY');
    expect(viewer.search('FLOOR_RED').length).toBe(0);
    expect(viewer.search('SHELLY_PLUS_2PM').length).toBeGreaterThan(0);
  });
});
