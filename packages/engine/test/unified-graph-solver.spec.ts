// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-07]
// @contract [CTR-01], [CTR-08]
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  findZeroCentsViolations,
  parseRulesParameters,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import {
  BOX_COMPONENT_VOLUMES_MM3,
  balancePhases,
  computeClaimId,
  loadCyprusSeedCatalogFromFile,
  solveProjectGraph,
  type BoxVolumeClaim,
  type BusDeviceClaim,
  type CableRunClaim,
  type ConduitEdgeSpec,
  type DbCircuitClaim,
  type DistributionBoardSpec,
  type EnclosureDinClaim,
  type FloorPlanSpec,
  type OpeningClaim,
  type ResourceClaim,
  type SolveInput,
  type TraySpec,
} from '@dos-cgm/engine';

const SEED_JSON_PATH = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '..',
  'data',
  'cyprus-seed-catalog.v1.json',
);

const UUID = (n: number): string =>
  `01941f00-0000-7000-8000-${String(n).padStart(12, '0')}`;

const PROJECT_ID = UUID(1);
const RULES_VERSION_ID = UUID(2);
const FLOOR_B1 = UUID(10);
const FLOOR_GF = UUID(11);
const FLOOR_1F = UUID(12);

const NODE_DB_B1 = UUID(100);
const NODE_RISER_B1 = UUID(101);
const NODE_RISER_1F = UUID(102);
const NODE_TRAY_J1 = UUID(103);
const NODE_TRAY_J2 = UUID(104);
const NODE_SOCKET_1F = UUID(105);
const NODE_VIA_PULL = UUID(106);
const NODE_ELV_HUB = UUID(107);
const NODE_WIFI_AP = UUID(108);
const NODE_BOX_A = UUID(109);
const NODE_BOX_B = UUID(110);
const NODE_HRV = UUID(111);
const NODE_WC_FAN = UUID(112);

const DB_MAIN = UUID(200);
const WAY_1 = UUID(201);
const WAY_2 = UUID(202);
const WAY_3 = UUID(203);
const WAY_4 = UUID(204);
const WAY_5 = UUID(205);
const WAY_6 = UUID(206);

function createTestRules(): RulesParameters {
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

const FLOORS_3: readonly FloorPlanSpec[] = [
  { id: FLOOR_B1, floorIndex: 0, name: 'Basement', scalePxPerMeter: 100, ceilingHeightMm: 2800 },
  { id: FLOOR_GF, floorIndex: 1, name: 'Ground Floor', scalePxPerMeter: 100, ceilingHeightMm: 3200 },
  { id: FLOOR_1F, floorIndex: 2, name: 'First Floor', scalePxPerMeter: 100, ceilingHeightMm: 3000 },
];

function makePowerRunClaim(params: {
  runUuid: string;
  floorId: string;
  fromNodeId: string;
  toNodeId: string;
  viaNodeIds?: readonly string[];
  dbWayId: string;
  csaX10?: 10 | 15 | 25 | 40 | 60;
  designCurrentMa?: number;
  ratingA?: number;
  cancellationStatus?: 'ACTIVE' | 'CANCELLED_PRE_START' | 'ABANDONED_IN_PLACE';
  ordinal?: number;
}): CableRunClaim {
  const csa = params.csaX10 ?? 25;
  const ord = params.ordinal ?? 0;
  return {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: params.floorId,
      tab: 'SOCKETS_DEDICATED_POWER',
      claimKind: 'CABLE_RUN_CLAIM',
      ownerEntityId: params.runUuid,
      ordinal: ord,
    }),
    claim_kind: 'CABLE_RUN_CLAIM',
    tab: 'SOCKETS_DEDICATED_POWER',
    owner_entity_id: params.runUuid,
    floor_id: params.floorId,
    ordinal: ord,
    cancellation_status: params.cancellationStatus ?? 'ACTIVE',
    run_id: params.runUuid,
    from_node_id: params.fromNodeId,
    to_node_id: params.toNodeId,
    via_node_ids: [...(params.viaNodeIds ?? [])],
    category: 'POWER_230V',
    cable_class: 'LV_POWER',
    conductors: [
      { role: 'PERM_LIVE', tag_code: `L-${params.runUuid.slice(-4)}`, csa_x10: csa, db_way_id: params.dbWayId },
      { role: 'NEUTRAL', tag_code: `N-${params.runUuid.slice(-4)}`, csa_x10: csa, db_way_id: params.dbWayId },
      { role: 'CPC_EARTH', tag_code: `E-${params.runUuid.slice(-4)}`, csa_x10: csa, db_way_id: params.dbWayId },
    ],
    end_kinds: { from: 'DB', to: 'BOX' },
    load_kind: 'POWER',
    topology: 'RADIAL',
    design_current_ma: params.designCurrentMa ?? 12000,
    protective_rating_a: params.ratingA ?? 20,
    ref_method_hint: 'B',
    layer_hint: null,
    external_tail_mm: 0,
    riser_id: null,
    fan_group_id: null,
    dc: null,
  };
}

describe('Pass 2 Unified Graph Solver (S0..S17, [INV-01], [INV-04], [INV-06], [INV-07])', () => {
  const seedCatalog = loadCyprusSeedCatalogFromFile(SEED_JSON_PATH);
  const rules = createTestRules();

  it('routes across Tray + Riser + Conduit preferring tray wcost=9000, emits PASS_THROUGH transit with single verticalLengthMm, supports via_node_ids & S0.4 idempotency', () => {
    const runId = UUID(301);
    const claim = makePowerRunClaim({
      runUuid: runId,
      floorId: FLOOR_1F,
      fromNodeId: NODE_DB_B1,
      toNodeId: NODE_SOCKET_1F,
      dbWayId: WAY_1,
    });

    // B1 -> 1F via Riser (6400 mm across intermediate GF).
    // On 1F: Tray path is 10000 mm * 0.9 = 9000 cost + 1000 mm drop = 10000 cost;
    // Conduit detour on 1F is 10500 mm * 1.0 = 10500 cost -> Dijkstra prefers Tray + Drop!
    const input: SolveInput = {
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      containmentAssemblies: seedCatalog.containment_assemblies,
      carriers: {
        conduits: [
          {
            id: 'COND_B1_TO_RISER',
            floorId: FLOOR_B1,
            fromNodeId: NODE_DB_B1,
            toNodeId: NODE_RISER_B1,
            layer: 'CEILING_BLUE',
            diameterMm: 20,
            lengthMm: 2000,
          },
          {
            id: 'COND_1F_LONG_DETOUR',
            floorId: FLOOR_1F,
            fromNodeId: NODE_RISER_1F,
            toNodeId: NODE_SOCKET_1F,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 10500,
          },
          {
            id: 'COND_1F_VIA_A',
            floorId: FLOOR_1F,
            fromNodeId: NODE_RISER_1F,
            toNodeId: NODE_VIA_PULL,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 6000,
          },
          {
            id: 'COND_1F_VIA_B',
            floorId: FLOOR_1F,
            fromNodeId: NODE_VIA_PULL,
            toNodeId: NODE_SOCKET_1F,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 6000,
          },
        ],
        risers: [
          {
            id: 'RISER_POWER_B1_1F',
            fromFloorId: FLOOR_B1,
            fromNodeId: NODE_RISER_B1,
            toFloorId: FLOOR_1F,
            toNodeId: NODE_RISER_1F,
            verticalLengthMm: 6400,
            cableClass: 'LV_POWER',
          },
        ],
        trays: [
          {
            id: 'TRAY_1F_MAIN',
            floorId: FLOOR_1F,
            kind: 'CABLE_TRAY',
            containmentAssemblyCode: 'CA_TRAY_PERF_200X60',
            fromNodeId: NODE_RISER_1F,
            toNodeId: NODE_TRAY_J2,
            lengthMm: 9500,
            isMainRun: false,
            drops: [
              {
                id: 'DROP_1F_TO_SOCKET',
                fromTrayNodeId: NODE_TRAY_J2,
                targetNodeId: NODE_SOCKET_1F,
                lengthMm: 1000,
                spurDiameterMm: 20,
                bends90Count: 0,
              },
            ],
          },
        ],
      },
      claims: [claim],
    };

    const res = solveProjectGraph(input);
    expect(res.status).toBe('OK');
    expect(findZeroCentsViolations(res)).toEqual([]);

    const route = res.outputs.routes[0]!;
    expect(route.edgeIds).toEqual([
      'COND_B1_TO_RISER',
      'RISER_POWER_B1_1F',
      'TRAY_1F_MAIN',
      'DROP_1F_TO_SOCKET',
    ]);
    // Carrier length counts verticalLengthMm (6400) strictly once: 2000 + 6400 + 9500 + 1000 = 18900 mm
    expect(route.totalCarrierLengthMm).toBe(18900);
    // PASS_THROUGH transit marker recorded on intermediate floor GF
    expect(res.outputs.pass_through_markers).toHaveLength(1);
    expect(res.outputs.pass_through_markers[0]).toMatchObject({
      runId,
      riserId: 'RISER_POWER_B1_1F',
      floorId: FLOOR_GF,
      transit: true,
    });

    // S0.4 Idempotency: passing previousSolve returns exact same object reference
    const cached = solveProjectGraph({ ...input, previousSolve: res });
    expect(cached).toBe(res);

    // Explicit via_node_ids routes sequentially through NODE_VIA_PULL
    const viaClaim = makePowerRunClaim({
      runUuid: runId,
      floorId: FLOOR_1F,
      fromNodeId: NODE_DB_B1,
      toNodeId: NODE_SOCKET_1F,
      viaNodeIds: [NODE_VIA_PULL],
      dbWayId: WAY_1,
    });
    const viaRes = solveProjectGraph({ ...input, claims: [viaClaim] });
    expect(viaRes.outputs.routes[0]!.edgeIds).toEqual([
      'COND_B1_TO_RISER',
      'RISER_POWER_B1_1F',
      'COND_1F_VIA_A',
      'COND_1F_VIA_B',
    ]);
  });

  it('enforces Band I / Band II segregation: auto-divider on tray (S5.2), rip-up & reroute on shared conduit (S5.1), and CATEGORY_MIX_IN_CONDUIT when unresolvable', () => {
    const lvRun = makePowerRunClaim({
      runUuid: UUID(310),
      floorId: FLOOR_GF,
      fromNodeId: NODE_TRAY_J1,
      toNodeId: NODE_TRAY_J2,
      dbWayId: WAY_1,
    });
    const elvRun: CableRunClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'IT_WIFI',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(311),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'IT_WIFI',
      owner_entity_id: UUID(311),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(311),
      from_node_id: NODE_TRAY_J1,
      to_node_id: NODE_TRAY_J2,
      via_node_ids: [],
      category: 'ELV_DATA',
      cable_class: 'SELV_ELV',
      conductors: [{ role: 'BUS_PAIR', tag_code: 'CAT6-01', csa_x10: 10, db_way_id: null }],
      end_kinds: { from: 'BOX', to: 'FIXTURE' },
      load_kind: 'SELV',
      topology: 'BUS_LINE',
      design_current_ma: 0,
      protective_rating_a: 0,
      ref_method_hint: null,
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: null,
    };

    // 1. Tray with divider_capable=true -> DIVIDER_REQUIRED + TRAY_DIVIDER_60_3M in BOM
    const trayRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      containmentAssemblies: seedCatalog.containment_assemblies,
      solverThresholds: { trayUnderutilizedBps: 0 },
      carriers: {
        trays: [
          {
            id: 'TRAY_MIXED_GF',
            floorId: FLOOR_GF,
            kind: 'CABLE_TRAY',
            containmentAssemblyCode: 'CA_TRAY_PERF_200X60',
            fromNodeId: NODE_TRAY_J1,
            toNodeId: NODE_TRAY_J2,
            lengthMm: 5500,
          },
        ],
      },
      claims: [lvRun, elvRun],
    });
    expect(trayRes.status).toBe('OK');
    expect(trayRes.alerts.some((a) => a.alert_key === 'DIVIDER_REQUIRED')).toBe(true);
    expect(trayRes.outputs.computed_edges[0]?.dividerRequired).toBe(true);
    expect(
      trayRes.outputs.bom.find((b) => b.sku_code === 'TRAY_DIVIDER_60_3M')?.qty,
    ).toBe(2); // ceil(5500 / 3000) = 2 pieces

    // 2. Rip-up & reroute: short conduit C_SHORT (2000 mm) + alternate conduit C_ALT (4500 mm)
    const rerouteRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_SHORT',
            floorId: FLOOR_GF,
            fromNodeId: NODE_TRAY_J1,
            toNodeId: NODE_TRAY_J2,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 2000,
          },
          {
            id: 'C_ALT',
            floorId: FLOOR_GF,
            fromNodeId: NODE_TRAY_J1,
            toNodeId: NODE_TRAY_J2,
            layer: 'CEILING_BLUE',
            diameterMm: 20,
            lengthMm: 4500,
          },
        ],
      },
      claims: [lvRun, elvRun],
    });
    expect(rerouteRes.status).toBe('OK');
    expect(rerouteRes.metrics.ripUpIterations).toBeGreaterThanOrEqual(1);
    const rLv = rerouteRes.outputs.routes.find((r) => r.runId === lvRun.run_id)!;
    const rElv = rerouteRes.outputs.routes.find((r) => r.runId === elvRun.run_id)!;
    expect(rLv.edgeIds).toEqual(['C_SHORT']);
    expect(rElv.edgeIds).toEqual(['C_ALT']);

    // 3. Single conduit with no alternate path -> blocking CATEGORY_MIX_IN_CONDUIT
    const blockedMixRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_ONLY',
            floorId: FLOOR_GF,
            fromNodeId: NODE_TRAY_J1,
            toNodeId: NODE_TRAY_J2,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 2000,
          },
        ],
      },
      claims: [lvRun, elvRun],
    });
    expect(blockedMixRes.status).toBe('BLOCKED');
    expect(
      blockedMixRes.alerts.some(
        (a) => a.alert_key === 'CATEGORY_MIX_IN_CONDUIT' && a.blocking,
      ),
    ).toBe(true);
  });

  it('implements two-branch ABANDONED_IN_PLACE (S4.2): PLANNED purges fill & Cg, PULLED retains mechanical fill in S6 while excluding dead wires from Cg in S8', () => {
    // Active 2.5 mm2 circuit + Abandoned 4.0 mm2 circuit sharing a D16 conduit (4000 mm, 1 bend -> 4000 bps fill limit).
    // Inner area of D16 FLEX_CORRUGATED = 899202 e4mm2; 40% limit = 359680 e4mm2.
    // Active 3 x 2.5 mm2 = 3 * 119459 = 358377 e4mm2 (3985 bps <= 4000 bps -> fits D16 alone!).
    // Abandoned 3 x 4.0 mm2 = 3 * 159043 = 477129 e4mm2 -> combined 835506 e4mm2 (> 4000 bps on D16, requires D25!).
    const activeRun = makePowerRunClaim({
      runUuid: UUID(320),
      floorId: FLOOR_GF,
      fromNodeId: NODE_BOX_A,
      toNodeId: NODE_BOX_B,
      dbWayId: WAY_1,
      csaX10: 25,
      designCurrentMa: 18000,
      ratingA: 20,
      cancellationStatus: 'ACTIVE',
    });
    const abandonedRun = makePowerRunClaim({
      runUuid: UUID(321),
      floorId: FLOOR_GF,
      fromNodeId: NODE_BOX_A,
      toNodeId: NODE_BOX_B,
      dbWayId: WAY_2,
      csaX10: 40,
      designCurrentMa: 25000,
      ratingA: 20,
      cancellationStatus: 'ABANDONED_IN_PLACE',
    });

    // Branch A: pullStatus = 'PLANNED' -> PURGED_UNPULLED: conduit stays D16, 1 loaded circuit
    const plannedRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'COND_ABANDON_TEST',
            floorId: FLOOR_GF,
            fromNodeId: NODE_BOX_A,
            toNodeId: NODE_BOX_B,
            layer: 'FLOOR_RED',
            diameterMm: 16,
            lengthMm: 4000,
            bends90Count: 1,
            pullStatus: 'PLANNED',
          },
        ],
      },
      claims: [activeRun, abandonedRun],
    });

    expect(plannedRes.status).toBe('OK');
    expect(
      plannedRes.alerts.some(
        (a) => a.alert_key === 'ABANDONED_CONDUCTOR_PURGED' && a.severity === 'INFO',
      ),
    ).toBe(true);
    const plannedEdge = plannedRes.outputs.computed_edges[0]!;
    expect(plannedEdge.effectiveDiameterMm).toBe(16);
    expect(plannedEdge.slots[0]?.loadedCircuitsCount).toBe(1);
    expect(plannedEdge.activePullTags).toHaveLength(3); // Only activeRun tags in pull-list

    const purgedWires = plannedRes.outputs.computed_wires.filter(
      (w) => w.runId === abandonedRun.run_id,
    );
    expect(purgedWires.every((w) => w.disposition === 'PURGED_UNPULLED')).toBe(true);
    expect(purgedWires.every((w) => !w.inPullList && !w.inMechanicalFill && !w.inThermalCg)).toBe(
      true,
    );

    // Branch B: pullStatus = 'PULLED' -> RETAINED_DEAD_ISOLATED:
    // Occupies mechanical fill (upsizes D16 -> D25 in S6!), excluded from pull-list, AND excluded from loadedCircuitsCount (stays 1, so active 2.5 mm2 20A circuit is NOT thermally derated to 4.0 mm2!)
    const pulledRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'COND_ABANDON_TEST',
            floorId: FLOOR_GF,
            fromNodeId: NODE_BOX_A,
            toNodeId: NODE_BOX_B,
            layer: 'FLOOR_RED',
            diameterMm: 16,
            lengthMm: 4000,
            bends90Count: 1,
            pullStatus: 'PULLED',
          },
        ],
      },
      claims: [activeRun, abandonedRun],
    });

    expect(pulledRes.status).toBe('WARN');
    expect(
      pulledRes.alerts.some(
        (a) => a.alert_key === 'ABANDONED_CONDUCTOR_RETAINED_IN_FILL' && a.severity === 'WARN',
      ),
    ).toBe(true);
    expect(
      pulledRes.alerts.some((a) => a.alert_key === 'CONDUIT_DIAMETER_UPSIZED'),
    ).toBe(true);

    const pulledEdge = pulledRes.outputs.computed_edges[0]!;
    expect(pulledEdge.effectiveDiameterMm).toBe(25); // Upsized due to retained dead wires in S6!
    expect(pulledEdge.slots[0]?.wireCount).toBe(6); // Both 3 active + 3 dead wires in mechanical fill!
    expect(pulledEdge.slots[0]?.loadedCircuitsCount).toBe(1); // Dead wires excluded from N_loaded in S8!
    expect(pulledEdge.activePullTags).toHaveLength(3); // Dead wires excluded from pull-list!

    // Because N_loaded=1 (Cg=10000 bps) instead of N_loaded=2 (Cg=8000 bps -> Iz=24000*0.94*0.8=18048 < 20000),
    // the active 20A circuit remains at 2.5 mm2 without false thermal upsizing!
    const activeSolvedRoute = pulledRes.outputs.routes.find(
      (r) => r.runId === activeRun.run_id,
    )!;
    expect(activeSolvedRoute.effectiveCsaX10).toBe(25);

    const retainedWires = pulledRes.outputs.computed_wires.filter(
      (w) => w.runId === abandonedRun.run_id,
    );
    expect(
      retainedWires.every(
        (w) =>
          w.disposition === 'RETAINED_DEAD_ISOLATED' &&
          w.deadIsolateBothEnds &&
          !w.inPullList &&
          w.inMechanicalFill &&
          !w.inThermalCg,
      ),
    ).toBe(true);
  });

  it('executes CSA_UPSIZE convergence loop (S8..S10), PULL_BOX_REQUIRED (S7), EXT_RING_10MM (S11), RCBO neutral rules (S12), local isolators (S13), balancePhases & ENCLOSURE_DIN (S14)', () => {
    // 1. Long 35 m power run at 18 A on 2.5 mm2 -> voltage drop forces CSA_UPSIZE 2.5 -> 4.0 mm2 + >2 bends on 35 m triggers PULL_BOX_REQUIRED
    const longRun = makePowerRunClaim({
      runUuid: UUID(330),
      floorId: FLOOR_GF,
      fromNodeId: NODE_DB_B1,
      toNodeId: NODE_BOX_A,
      dbWayId: WAY_1,
      csaX10: 25,
      designCurrentMa: 18000,
      ratingA: 20,
    });
    // Second lighting/power run into NODE_BOX_A from WAY_2 to test NEUTRAL_GROUPS_ISOLATED
    const secondWayRun = makePowerRunClaim({
      runUuid: UUID(331),
      floorId: FLOOR_GF,
      fromNodeId: NODE_DB_B1,
      toNodeId: NODE_BOX_A,
      dbWayId: WAY_2,
      csaX10: 15,
      designCurrentMa: 5000,
      ratingA: 10,
    });

    // Box claim at NODE_BOX_A requiring +10 mm ring (embedded Shelly Plus 1PM)
    const box1RingClaim: BoxVolumeClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SMART_RELAYS_SHELLY',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: NODE_BOX_A,
        ordinal: 0,
      }),
      claim_kind: 'BOX_VOLUME_CLAIM',
      tab: 'SMART_RELAYS_SHELLY',
      owner_entity_id: NODE_BOX_A,
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      box_id: NODE_BOX_A,
      gangs: 1,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms: [{ mechanism_key: 'PUSH_NO', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.PUSH_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 15, count: 4 }],
      transit_wago_count: 2,
      embedded_smart_module: 'SHELLY_PLUS_1PM',
      has_dimmer_mechanism: false,
      entries_required: 2,
      wall_type: 'MASONRY',
      z_top_mm: 1100,
    };

    // Opening claim 1:1 linked to WALL_RECUPERATOR node NODE_HRV + DbCircuitClaim with auto FCU_3A_SW isolator
    const hrvOpeningClaim: OpeningClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: UUID(340),
        ordinal: 0,
      }),
      claim_kind: 'OPENING_CLAIM',
      tab: 'OPENINGS_BWIC',
      owner_entity_id: UUID(340),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      opening_id: UUID(340),
      kind: 'WALL_HRV',
      diameter_mm: 160,
      z_center_mm: 2300,
      executed_by: 'BUILDER_BWIC',
      host_material: 'MASONRY_BRICK',
      linked_node_id: NODE_HRV,
    };

    const hrvCircuitClaim: DbCircuitClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'HVAC_BOILERS_UFH',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(341),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'HVAC_BOILERS_UFH',
      owner_entity_id: UUID(341),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(341),
      donor_kind: 'DB_WAY',
      db_id: DB_MAIN,
      db_way_id: WAY_3,
      donor_node_id: null,
      watts: 120,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'DEDICATED',
      local_isolator: {
        appliance_node_id: NODE_HRV,
        appliance_kind: 'WALL_RECUPERATOR',
        ib_ma: 600,
        power_source: 'DEDICATED_DB_WAY',
        existing_isolator_node_id: null,
        exemption: 'NONE',
      },
    };

    // Mixed BAND_I_ELV + BAND_II_LV DIN claims in DB_MAIN including SHELLY_PLUS_2PM -> ENCLOSURE_DIVIDER_REQUIRED + DIN_RAIL_BRACKET_SHELLY_PLUS
    const dinShellyClaim: EnclosureDinClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'BLINDS_SHUTTERS',
        claimKind: 'ENCLOSURE_DIN_CLAIM',
        ownerEntityId: UUID(350),
        ordinal: 0,
      }),
      claim_kind: 'ENCLOSURE_DIN_CLAIM',
      tab: 'BLINDS_SHUTTERS',
      owner_entity_id: UUID(350),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      enclosure_node_id: NODE_DB_B1,
      device_key: 'SHELLY_PLUS_2PM',
      din_modules_tenths: 10,
      dissipation_mw: 1400,
      voltage_band: 'BAND_II_LV',
    };
    const dinKnxPsuClaim: EnclosureDinClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'KNX_BUS',
        claimKind: 'ENCLOSURE_DIN_CLAIM',
        ownerEntityId: UUID(351),
        ordinal: 0,
      }),
      claim_kind: 'ENCLOSURE_DIN_CLAIM',
      tab: 'KNX_BUS',
      owner_entity_id: UUID(351),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      enclosure_node_id: NODE_DB_B1,
      device_key: 'KNX_PSU_640MA_DIN',
      din_modules_tenths: 40,
      dissipation_mw: 4000,
      voltage_band: 'BAND_I_ELV',
    };

    const res = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      planNodes: [
        { id: NODE_BOX_A, floorId: FLOOR_GF, kind: 'SWITCH_POST', zTopMm: 1100 },
        { id: NODE_HRV, floorId: FLOOR_GF, kind: 'WALL_RECUPERATOR', zTopMm: 2200 },
      ],
      boards: [
        {
          id: DB_MAIN,
          nodeId: NODE_DB_B1,
          floorId: FLOOR_GF,
          supplyType: '3P_TPN',
          dinModulesCapacity: 24,
          nicheConfirmed: true,
          ways: [
            { id: WAY_1, protectiveRatingA: 20 },
            { id: WAY_2, protectiveRatingA: 10 },
            { id: WAY_3, protectiveRatingA: 10 },
          ],
        },
      ],
      carriers: {
        conduits: [
          {
            id: 'COND_LONG_35M',
            floorId: FLOOR_GF,
            fromNodeId: NODE_DB_B1,
            toNodeId: NODE_BOX_A,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 35000,
            bends90Count: 3,
          },
        ],
      },
      claims: [
        longRun,
        secondWayRun,
        box1RingClaim,
        hrvOpeningClaim,
        hrvCircuitClaim,
        dinShellyClaim,
        dinKnxPsuClaim,
      ],
    });

    expect(res.status).toBe('WARN');
    const alertKeys = new Set(res.alerts.map((a) => a.alert_key));
    expect(alertKeys.has('CSA_UPSIZED')).toBe(true);
    expect(alertKeys.has('CONDUIT_MAX_BENDS_EXCEEDED')).toBe(true);
    expect(alertKeys.has('PULL_BOX_REQUIRED')).toBe(true);
    expect(alertKeys.has('BOX_RING_ADDED')).toBe(true);
    expect(alertKeys.has('NEUTRAL_GROUPS_ISOLATED')).toBe(true);
    expect(alertKeys.has('LOCAL_ISOLATOR_AUTO_ADDED')).toBe(true);
    expect(alertKeys.has('ENCLOSURE_DIVIDER_REQUIRED')).toBe(true);

    const solvedLong = res.outputs.routes.find((r) => r.runId === longRun.run_id)!;
    expect(solvedLong.declaredCsaX10).toBe(25);
    expect(solvedLong.effectiveCsaX10).toBe(40);
    expect(res.outputs.explain_index[longRun.run_id]?.effective_csa_x10).toBe(40);
    expect(findZeroCentsViolations(res.outputs.explain_index)).toEqual([]);

    expect(res.outputs.boxes[0]?.ringsAdded).toBe(1);
    expect(res.outputs.boxes[0]?.effectiveDepthMm).toBe(58);

    const bomSkus = new Map(res.outputs.bom.map((b) => [b.sku_code, b.qty]));
    expect(bomSkus.get('EXT_RING_10MM')).toBe(1);
    expect(bomSkus.get('PULL_BOX_100X100')).toBe(1);
    expect(bomSkus.get('ISOLATOR_FCU_3A_SW')).toBe(1);
    expect(bomSkus.get('DIN_RAIL_BRACKET_SHELLY_PLUS')).toBe(1);
    expect(bomSkus.get('DIN_SEGREGATION_DIVIDER')).toBe(1);

    // Deterministic 3P_TPN standalone balancePhases check (3P remainder + locked + greedy L1<L2<L3)
    const bal = balancePhases(
      [
        { dbWayId: WAY_1, loadWatts: 100, phase: '3P' }, // 34, 33, 33
        { dbWayId: WAY_2, loadWatts: 2000, phase: 'L2', phaseLocked: true },
        { dbWayId: WAY_3, loadWatts: 3000 },
        { dbWayId: WAY_4, loadWatts: 2500 },
        { dbWayId: WAY_5, loadWatts: 1500 },
      ],
      [{ dbWayId: WAY_6, phase: 'L3' }],
    );
    expect(bal.assignments[WAY_1]).toBe('3P');
    expect(bal.assignments[WAY_2]).toBe('L2');
    expect(bal.assignments[WAY_3]).toBe('L3'); // L3=33 < L1=34 < L2=2033 -> L3 gets 3000 (3033)
    expect(bal.assignments[WAY_4]).toBe('L1'); // L1=34 < L2=2033 < L3=3033 -> L1 gets 2500 (2534)
    expect(bal.assignments[WAY_5]).toBe('L2'); // L2=2033 < L1=2534 < L3=3033 -> L2 gets 1500 (3533)
  });

  it('catches blocking alerts across S1.4, S2, S11, S12, S13, S14, and S15 (RCBO_NEUTRAL_CONFLICT, BOX_VOLUME_EXCEEDED, OPENING_LINK_MISSING, LED, DALI)', () => {
    // 2-ring overflow box + Shelly 2PM shared neutral fed by two different RCBO ways + unlinked HRV node + LED headroom/cross-floor/double-feed + DALI > 250 mA
    const overflowBox: BoxVolumeClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SMART_RELAYS_SHELLY',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: NODE_BOX_B,
        ordinal: 0,
      }),
      claim_kind: 'BOX_VOLUME_CLAIM',
      tab: 'SMART_RELAYS_SHELLY',
      owner_entity_id: NODE_BOX_B,
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      box_id: NODE_BOX_B,
      gangs: 1,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms: [{ mechanism_key: 'DIM', volume_mm3: 180000 }],
      devices: [{ device_key: 'SHELLY_PLUS_2PM', volume_mm3: 190000 }],
      conductors: [{ csa_x10: 25, count: 6 }],
      transit_wago_count: 4,
      embedded_smart_module: 'SHELLY_PLUS_2PM',
      has_dimmer_mechanism: true,
      entries_required: 2,
      wall_type: 'DRYWALL',
      z_top_mm: 1100,
    };

    const runWay1 = makePowerRunClaim({
      runUuid: UUID(360),
      floorId: FLOOR_GF,
      fromNodeId: NODE_DB_B1,
      toNodeId: NODE_BOX_B,
      dbWayId: WAY_1,
    });
    const runWay2 = makePowerRunClaim({
      runUuid: UUID(361),
      floorId: FLOOR_GF,
      fromNodeId: NODE_DB_B1,
      toNodeId: NODE_BOX_B,
      dbWayId: WAY_2,
    });

    const wcFanMissingGang: DbCircuitClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'HVAC_BOILERS_UFH',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(362),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'HVAC_BOILERS_UFH',
      owner_entity_id: UUID(362),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(362),
      donor_kind: 'DB_WAY',
      db_id: DB_MAIN,
      db_way_id: WAY_1,
      donor_node_id: null,
      watts: 6000, // Overloads 20A WAY_1 (6000W -> 26086 mA > 20000 mA) -> DB_WAY_OVERLOAD
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'DEDICATED',
      local_isolator: {
        appliance_node_id: NODE_WC_FAN,
        appliance_kind: 'WC_EXTRACTOR_FAN',
        ib_ma: 200,
        power_source: 'LIGHT_LINE',
        existing_isolator_node_id: null,
        exemption: 'WC_FAN_PERM_LIVE_GANG',
      },
    };

    const daliOverCurrent: BusDeviceClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'DALI_BUS',
        claimKind: 'BUS_DEVICE_CLAIM',
        ownerEntityId: UUID(363),
        ordinal: 0,
      }),
      claim_kind: 'BUS_DEVICE_CLAIM',
      tab: 'DALI_BUS',
      owner_entity_id: UUID(363),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      device_id: UUID(363),
      bus_kind: 'DALI',
      node_id: NODE_BOX_B,
      device_role: 'DRIVER',
      segment_key: 'DALI-SEG-1',
      bus_current_ma: 260,
      manual_address: 0,
      psu_rating_ma: null,
    };

    const blocked = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      planNodes: [
        { id: NODE_BOX_B, floorId: FLOOR_GF, kind: 'SWITCH_POST' },
        { id: NODE_HRV, floorId: FLOOR_GF, kind: 'WALL_RECUPERATOR' }, // No linked OPENING_CLAIM -> OPENING_LINK_MISSING
        { id: NODE_WC_FAN, floorId: FLOOR_GF, kind: 'LIGHT_GROUP', hasPermLiveSwitchGang: false },
      ],
      ledDrivers: [{ id: 'DRV-1', floorId: FLOOR_GF, ratingW: 60 }],
      ledStripZones: [
        {
          id: 'ZONE-1',
          floorId: FLOOR_1F, // Cross-floor!
          driverId: 'DRV-1',
          voltageDc: 24,
          lengthMm: 6000, // > 5000 mm with feedPointsCount=1 -> LED_DOUBLE_FEED_REQUIRED, and 6m * 14.4W/m = 86.4W > 60W -> LED_HEADROOM_INSUFFICIENT
          wattsPerMeterX10: 144,
          feedPointsCount: 1,
        },
      ],
      staircaseCollectors: [
        {
          id: 'STAIR-COL-1',
          floorId: FLOOR_GF,
          entriesRequired: 18,
          sidesMm: [100, 100, 100, 100],
        },
      ],
      boards: [
        {
          id: DB_MAIN,
          nodeId: NODE_DB_B1,
          floorId: FLOOR_GF,
          supplyType: '1P_SPN',
          dinModulesCapacity: 8,
          ways: [
            { id: WAY_1, protectiveRatingA: 20 },
            { id: WAY_2, protectiveRatingA: 20 },
          ],
        },
      ],
      carriers: {
        conduits: [
          {
            id: 'C_DB_BOXB',
            floorId: FLOOR_GF,
            fromNodeId: NODE_DB_B1,
            toNodeId: NODE_BOX_B,
            layer: 'FLOOR_RED',
            diameterMm: 25,
            lengthMm: 3000,
          },
        ],
      },
      claims: [overflowBox, runWay1, runWay2, wcFanMissingGang, daliOverCurrent],
    });

    expect(blocked.status).toBe('BLOCKED');
    const keys = new Set(blocked.alerts.filter((a) => a.blocking).map((a) => a.alert_key));
    expect(keys.has('BOX_VOLUME_EXCEEDED')).toBe(true);
    expect(keys.has('RCBO_NEUTRAL_CONFLICT')).toBe(true);
    expect(keys.has('OPENING_LINK_MISSING')).toBe(true);
    expect(keys.has('LOCAL_ISOLATOR_MISSING')).toBe(true);
    expect(keys.has('DB_WAY_OVERLOAD')).toBe(true);
    expect(keys.has('LED_DRIVER_CROSS_FLOOR')).toBe(true);
    expect(keys.has('LED_HEADROOM_INSUFFICIENT')).toBe(true);
    expect(keys.has('LED_DOUBLE_FEED_REQUIRED')).toBe(true);
    expect(keys.has('STAIRCASE_COLLECTOR_AREA_INSUFFICIENT')).toBe(true);
    expect(keys.has('DALI_CURRENT_LIMIT')).toBe(true);
  });

  it('guarantees 100% permutation invariance (fast-check, numRuns: 100) across claims, conduits, trays, and DB ways', () => {
    const conduits: readonly ConduitEdgeSpec[] = [
      {
        id: 'C_GF_1',
        floorId: FLOOR_GF,
        fromNodeId: NODE_DB_B1,
        toNodeId: NODE_TRAY_J1,
        layer: 'CEILING_BLUE',
        diameterMm: 25,
        lengthMm: 2200,
      },
      {
        id: 'C_GF_2',
        floorId: FLOOR_GF,
        fromNodeId: NODE_TRAY_J2,
        toNodeId: NODE_BOX_A,
        layer: 'FLOOR_RED',
        diameterMm: 20,
        lengthMm: 3100,
      },
      {
        id: 'C_GF_3',
        floorId: FLOOR_GF,
        fromNodeId: NODE_TRAY_J2,
        toNodeId: NODE_BOX_B,
        layer: 'FLOOR_RED',
        diameterMm: 20,
        lengthMm: 4200,
      },
      {
        id: 'C_1F_1',
        floorId: FLOOR_1F,
        fromNodeId: NODE_RISER_1F,
        toNodeId: NODE_SOCKET_1F,
        layer: 'FLOOR_RED',
        diameterMm: 20,
        lengthMm: 5000,
      },
    ];

    const trays: readonly TraySpec[] = [
      {
        id: 'T_GF_A',
        floorId: FLOOR_GF,
        kind: 'CABLE_TRAY',
        containmentAssemblyCode: 'CA_TRAY_PERF_200X60',
        fromNodeId: NODE_TRAY_J1,
        toNodeId: NODE_TRAY_J2,
        lengthMm: 6000,
      },
      {
        id: 'T_GF_B',
        floorId: FLOOR_GF,
        kind: 'TRUNKING',
        containmentAssemblyCode: 'CA_TRUNKING_PVC_50X50',
        fromNodeId: NODE_TRAY_J2,
        toNodeId: NODE_ELV_HUB,
        lengthMm: 2500,
      },
    ];

    const ways: DistributionBoardSpec['ways'] = [
      { id: WAY_1, protectiveRatingA: 20 },
      { id: WAY_2, protectiveRatingA: 20 },
      { id: WAY_3, protectiveRatingA: 16 },
      { id: WAY_4, protectiveRatingA: 10 },
      { id: WAY_5, protectiveRatingA: 32 },
    ];

    const claims: readonly ResourceClaim[] = [
      makePowerRunClaim({
        runUuid: UUID(401),
        floorId: FLOOR_GF,
        fromNodeId: NODE_DB_B1,
        toNodeId: NODE_BOX_A,
        dbWayId: WAY_1,
        designCurrentMa: 14000,
      }),
      makePowerRunClaim({
        runUuid: UUID(402),
        floorId: FLOOR_GF,
        fromNodeId: NODE_DB_B1,
        toNodeId: NODE_BOX_B,
        dbWayId: WAY_2,
        designCurrentMa: 11000,
      }),
      makePowerRunClaim({
        runUuid: UUID(403),
        floorId: FLOOR_1F,
        fromNodeId: NODE_DB_B1,
        toNodeId: NODE_SOCKET_1F,
        dbWayId: WAY_5,
        designCurrentMa: 18000,
        ratingA: 32,
      }),
      {
        schema_version: 1,
        claim_id: computeClaimId({
          projectId: PROJECT_ID,
          floorId: FLOOR_GF,
          tab: 'IT_WIFI',
          claimKind: 'CABLE_RUN_CLAIM',
          ownerEntityId: UUID(404),
          ordinal: 0,
        }),
        claim_kind: 'CABLE_RUN_CLAIM',
        tab: 'IT_WIFI',
        owner_entity_id: UUID(404),
        floor_id: FLOOR_GF,
        ordinal: 0,
        cancellation_status: 'ACTIVE',
        run_id: UUID(404),
        from_node_id: NODE_TRAY_J1,
        to_node_id: NODE_ELV_HUB,
        via_node_ids: [],
        category: 'ELV_DATA',
        cable_class: 'SELV_ELV',
        conductors: [{ role: 'BUS_PAIR', tag_code: 'DATA-01', csa_x10: 10, db_way_id: null }],
        end_kinds: { from: 'BOX', to: 'BOX' },
        load_kind: 'SELV',
        topology: 'BUS_LINE',
        design_current_ma: 0,
        protective_rating_a: 0,
        ref_method_hint: null,
        layer_hint: null,
        external_tail_mm: 0,
        riser_id: null,
        fan_group_id: null,
        dc: null,
      },
      ...[
        { id: UUID(411), way: WAY_1, watts: 2800 },
        { id: UUID(412), way: WAY_2, watts: 2200 },
        { id: UUID(413), way: WAY_3, watts: 1800 },
        { id: UUID(414), way: WAY_4, watts: 900 },
        { id: UUID(415), way: WAY_5, watts: 3500 },
      ].map(
        (c): DbCircuitClaim => ({
          schema_version: 1,
          claim_id: computeClaimId({
            projectId: PROJECT_ID,
            floorId: FLOOR_GF,
            tab: 'SOCKETS_DEDICATED_POWER',
            claimKind: 'DB_CIRCUIT_CLAIM',
            ownerEntityId: c.id,
            ordinal: 0,
          }),
          claim_kind: 'DB_CIRCUIT_CLAIM',
          tab: 'SOCKETS_DEDICATED_POWER',
          owner_entity_id: c.id,
          floor_id: FLOOR_GF,
          ordinal: 0,
          cancellation_status: 'ACTIVE',
          load_id: c.id,
          donor_kind: 'DB_WAY',
          db_id: DB_MAIN,
          db_way_id: c.way,
          donor_node_id: null,
          watts: c.watts,
          diversity_bps: 10000,
          phase_hint: null,
          phase_locked: false,
          load_kind: 'SOCKET',
          local_isolator: null,
        }),
      ),
    ];

    const buildInput = (
      pClaims: readonly ResourceClaim[],
      pConduits: readonly ConduitEdgeSpec[],
      pTrays: readonly TraySpec[],
      pWays: DistributionBoardSpec['ways'],
    ): SolveInput => ({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_VERSION_ID,
      rules,
      floors: FLOORS_3,
      catalog: seedCatalog.catalog_items,
      containmentAssemblies: seedCatalog.containment_assemblies,
      boards: [
        {
          id: DB_MAIN,
          nodeId: NODE_DB_B1,
          floorId: FLOOR_GF,
          supplyType: '3P_TPN',
          dinModulesCapacity: 36,
          nicheConfirmed: true,
          ways: pWays,
        },
      ],
      carriers: {
        conduits: pConduits,
        trays: pTrays,
        risers: [
          {
            id: 'RISER_GF_1F',
            fromFloorId: FLOOR_GF,
            fromNodeId: NODE_DB_B1,
            toFloorId: FLOOR_1F,
            toNodeId: NODE_RISER_1F,
            verticalLengthMm: 3400,
            cableClass: 'LV_POWER',
          },
        ],
      },
      claims: pClaims,
    });

    const baseline = solveProjectGraph(buildInput(claims, conduits, trays, ways));

    fc.assert(
      fc.property(
        fc.shuffledSubarray([...claims], { minLength: claims.length, maxLength: claims.length }),
        fc.shuffledSubarray([...conduits], {
          minLength: conduits.length,
          maxLength: conduits.length,
        }),
        fc.shuffledSubarray([...trays], { minLength: trays.length, maxLength: trays.length }),
        fc.shuffledSubarray([...ways], { minLength: ways.length, maxLength: ways.length }),
        (sClaims, sConduits, sTrays, sWays) => {
          const permuted = solveProjectGraph(buildInput(sClaims, sConduits, sTrays, sWays));
          expect(permuted.inputHash).toBe(baseline.inputHash);
          expect(permuted.outputHash).toBe(baseline.outputHash);
          expect(permuted.outputs.routes).toEqual(baseline.outputs.routes);
          expect(permuted.outputs.boards).toEqual(baseline.outputs.boards);
          expect(permuted.outputs.bom).toEqual(baseline.outputs.bom);
          expect(permuted.alerts).toEqual(baseline.alerts);
        },
      ),
      { numRuns: 100 },
    );
  });
});
