// @invariant [INV-01], [INV-02], [INV-03], [INV-04], [INV-06], [INV-07], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-08]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BudgetAllocationLineSchema,
  canonicalJson,
  findZeroCentsViolations,
  parseRulesParameters,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import * as EngineRoot from '@dos-cgm/engine';
import {
  BOX_COMPONENT_VOLUMES_MM3,
  auditCatalogMarginAgainstRules,
  buildProjectBudgetFromSnapshot,
  compileQuoteBomAndSnapshots,
  computeClaimId,
  encodeSha256CrockfordBase32_26,
  evaluateDcLedZoneWithExplain,
  loadCyprusSeedCatalogFromFile,
  selectLocalIsolator,
  solveProjectGraph,
  stripCompiledQuoteForEngineering,
  validateKnxSegment,
  type BoxVolumeClaim,
  type BusDeviceClaim,
  type CableRunClaim,
  type DbCircuitClaim,
  type FloorPlanSpec,
  type OpeningClaim,
  type SolveInput,
} from '@dos-cgm/engine';

const TEST_DIR = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = join(TEST_DIR, '..', '..', '..');
const SEED_JSON_PATH = join(TEST_DIR, '..', 'data', 'cyprus-seed-catalog.v1.json');

const UUID = (n: number): string =>
  `01941f00-0000-7000-8000-${String(n).padStart(12, '0')}`;

const ORG_ID = UUID(900);
const DIRECTOR_EMP_ID = UUID(901);
const PROJECT_ID = UUID(910);
const QUOTE_V_ID = UUID(911);
const CUSTOMER_ID = UUID(912);
const RULES_V_ID = UUID(913);
const FLOOR_GF = UUID(920);
const FLOOR_1F = UUID(921);

function createRedTeamRules(overrides?: Partial<Record<string, unknown>>): RulesParameters {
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
      tray_underutilized_bps: 0,
      tray_fill_limit_bps: 4500,
      long_run_mm: 10000,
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
    ...(overrides ?? {}),
  });
}

const FLOORS_2: readonly FloorPlanSpec[] = [
  { id: FLOOR_GF, floorIndex: 0, name: 'GF', scalePxPerMeter: 100, ceilingHeightMm: 3200 },
  { id: FLOOR_1F, floorIndex: 1, name: '1F', scalePxPerMeter: 100, ceilingHeightMm: 3000 },
];

function makeSimplePowerRun(params: {
  runId: string;
  floorId?: string;
  fromNodeId: string;
  toNodeId: string;
  viaNodeIds?: readonly string[];
  dbWayId: string;
  csaX10?: 10 | 15 | 25 | 40 | 60;
  designCurrentMa?: number;
  ratingA?: number;
  cancellationStatus?: 'ACTIVE' | 'CANCELLED_PRE_START' | 'ABANDONED_IN_PLACE';
  pullStatus?: 'PLANNED' | 'PULLED' | 'VERIFIED';
  lockedRouteEdgeIds?: readonly string[];
  ordinal?: number;
}): CableRunClaim {
  const floorId = params.floorId ?? FLOOR_GF;
  const csa = params.csaX10 ?? 25;
  const ordinal = params.ordinal ?? 0;
  return {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId,
      tab: 'SOCKETS_DEDICATED_POWER',
      claimKind: 'CABLE_RUN_CLAIM',
      ownerEntityId: params.runId,
      ordinal,
    }),
    claim_kind: 'CABLE_RUN_CLAIM',
    tab: 'SOCKETS_DEDICATED_POWER',
    owner_entity_id: params.runId,
    floor_id: floorId,
    ordinal,
    cancellation_status: params.cancellationStatus ?? 'ACTIVE',
    run_id: params.runId,
    from_node_id: params.fromNodeId,
    to_node_id: params.toNodeId,
    via_node_ids: [...(params.viaNodeIds ?? [])],
    category: 'POWER_230V',
    cable_class: 'LV_POWER',
    conductors: [
      { role: 'PERM_LIVE', tag_code: `L-${params.runId.slice(-4)}`, csa_x10: csa, db_way_id: params.dbWayId },
      { role: 'NEUTRAL', tag_code: `N-${params.runId.slice(-4)}`, csa_x10: csa, db_way_id: params.dbWayId },
      { role: 'CPC_EARTH', tag_code: `E-${params.runId.slice(-4)}`, csa_x10: csa, db_way_id: params.dbWayId },
    ],
    end_kinds: { from: 'DB', to: 'BOX' },
    load_kind: 'POWER',
    topology: 'RADIAL',
    design_current_ma: params.designCurrentMa ?? 15000,
    protective_rating_a: params.ratingA ?? 20,
    ref_method_hint: 'B',
    layer_hint: null,
    external_tail_mm: 0,
    riser_id: null,
    fan_group_id: null,
    dc: null,
    ...(params.pullStatus !== undefined ? { pull_status: params.pullStatus } : {}),
    ...(params.lockedRouteEdgeIds !== undefined
      ? { locked_route_edge_ids: [...params.lockedRouteEdgeIds] }
      : {}),
  } as CableRunClaim;
}

describe('Stage 1D-P4 Red-Team Regression Suite: Solver, compileBom, Seed Catalog & Static Gates', () => {
  const catalog = loadCyprusSeedCatalogFromFile(SEED_JSON_PATH);
  const rules = createRedTeamRules();

  it('RT-S1-016a: persists validated DIRECTOR negative_contribution_override inside [CTR-02] so Node 3 unblocks without out-of-band options', () => {
    const nDb = UUID(1001);
    const nSock = UUID(1002);
    const way1 = UUID(1003);

    const solveResult = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C1',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: nSock,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 3000,
          },
        ],
      },
      claims: [makeSimplePowerRun({ runId: UUID(1004), fromNodeId: nDb, toNodeId: nSock, dbWayId: way1 })],
    });

    const compiled = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult,
      catalog,
      rules,
      priceAndNormOverrides: [
        {
          overrideTargetKey: 'LINE:LABOR_CABLE_PULL_CIRCUIT',
          overrideUnitPriceCents: 200n,
          reason: 'Strategic loss-leader pulling rate',
        },
      ],
      negativeContributionOverrides: {
        'LINE:LABOR_CABLE_PULL_CIRCUIT': {
          approvedByDirector: true,
          approvedByEmployeeId: DIRECTOR_EMP_ID,
          reason: 'Approved by Director and covered by overall villa margin',
        } as unknown as EngineRoot.DirectorLineOverride,
      },
    });

    expect(compiled.canFreezeAndApprove).toBe(true);
    expect(compiled.ctr02BudgetAllocation).not.toBeNull();

    // Node 3 consumes [CTR-02] standalone without out-of-band options
    const standaloneNode3Budget = buildProjectBudgetFromSnapshot(
      compiled.ctr02BudgetAllocation!,
      rules,
    );
    expect(standaloneNode3Budget.blocksQuoteFreeze).toBe(false);

    const overriddenLine = compiled.ctr02BudgetAllocation!.lines.find(
      (l) => l.cost_class === 'FIELD_LABOR' && l.client_price_cents === 200n,
    ) as Record<string, unknown> | undefined;
    expect(overriddenLine?.['negative_contribution_override']).toEqual({
      approved_by_employee_id: DIRECTOR_EMP_ID,
      actor_role: 'DIRECTOR',
      status: 'APPROVED',
      reason: 'Approved by Director and covered by overall villa margin',
    });

    // Forged non-DIRECTOR override on [CTR-02] line must fail Zod validation
    expect(
      BudgetAllocationLineSchema.safeParse({
        ...overriddenLine,
        negative_contribution_override: {
          approved_by_employee_id: DIRECTOR_EMP_ID,
          actor_role: 'ESTIMATOR',
          status: 'APPROVED',
          reason: 'Attempted estimator bypass',
        },
      }).success,
    ).toBe(false);
  });

  it('RT-S1-016b: preserves per-floor, per-room, and integer z_m_mm granularity in [CTR-01] task_projection_snapshot', () => {
    const nDb = UUID(1010);
    const nSock = UUID(1011);
    const way1 = UUID(1012);
    const openingId = UUID(1013);

    const openingClaim: OpeningClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: openingId,
        ordinal: 0,
      }),
      claim_kind: 'OPENING_CLAIM',
      tab: 'OPENINGS_BWIC',
      owner_entity_id: openingId,
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      opening_id: openingId,
      kind: 'CONDUIT_PASSAGE',
      diameter_mm: 25,
      z_center_mm: 2600,
      executed_by: 'DK_INHOUSE',
      host_material: 'REINFORCED_CONCRETE',
      linked_node_id: null,
    };

    const solveResult = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_GF',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: nSock,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 3000,
          },
        ],
      },
      claims: [
        makeSimplePowerRun({ runId: UUID(1014), fromNodeId: nDb, toNodeId: nSock, dbWayId: way1 }),
        openingClaim,
      ],
    });

    const compiled = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult,
      catalog,
      rules,
      placedAssemblies: [
        {
          placementId: 'PL-GF-KITCHEN',
          assemblyCode: 'PA_SOCKET_BS1363_2G',
          qty: 6,
          floorId: FLOOR_GF,
          roomId: 'ROOM-KITCHEN',
          zDatum: 'TOP_OF_BOX_FFL',
          zMm: 1150,
        },
        {
          placementId: 'PL-GF-LIVING',
          assemblyCode: 'PA_SOCKET_BS1363_2G',
          qty: 2,
          floorId: FLOOR_GF,
          roomId: 'ROOM-LIVING',
          zDatum: 'TOP_OF_BOX_FFL',
          zMm: 300,
        },
        {
          placementId: 'PL-1F-MASTER',
          assemblyCode: 'PA_SOCKET_BS1363_2G',
          qty: 4,
          floorId: FLOOR_1F,
          roomId: 'ROOM-MASTER',
          zDatum: 'TOP_OF_BOX_FFL',
          zMm: 300,
        },
      ],
    });

    expect(compiled.canFreezeAndApprove).toBe(true);
    const stage1SocketTasks = compiled.ctr01TaskProjection!.tasks.filter(
      (t) =>
        t.stage === 'STAGE_1_BOXES' &&
        t.catalog_ref.assembly_id === 'PA_SOCKET_BS1363_2G',
    );
    expect(stage1SocketTasks).toHaveLength(3);
    expect(
      stage1SocketTasks.map((t) => ({
        floor_id: t.floor_id,
        room_id: t.room_id,
        qty: t.qty,
        z_datum: t.z_datum,
        z_m_mm: t.z_m_mm,
      })),
    ).toEqual(
      expect.arrayContaining([
        { floor_id: FLOOR_GF, room_id: 'ROOM-KITCHEN', qty: 6, z_datum: 'TOP_OF_BOX_FFL', z_m_mm: 1150 },
        { floor_id: FLOOR_GF, room_id: 'ROOM-LIVING', qty: 2, z_datum: 'TOP_OF_BOX_FFL', z_m_mm: 300 },
        { floor_id: FLOOR_1F, room_id: 'ROOM-MASTER', qty: 4, z_datum: 'TOP_OF_BOX_FFL', z_m_mm: 300 },
      ]),
    );

    const drillTask = compiled.ctr01TaskProjection!.tasks.find(
      (t) => t.catalog_ref.sku_code === 'LABOR_DRILL_DK_INHOUSE_LE32',
    );
    expect(drillTask?.floor_id).toBe(FLOOR_GF);
    expect(drillTask?.z_datum).toBe('CENTER_AXIS_FFL');
    expect(drillTask?.z_m_mm).toBe(2600);
  });

  it('RT-S1-017a: enforces two-branch ABANDONED_IN_PLACE on PULLED trays, locked_route_edge_ids, abandoned carriers, and acceptedStages cutoff', () => {
    const nA = UUID(1020);
    const nB = UUID(1021);
    const nC = UUID(1022);
    const way1 = UUID(1023);
    const way2 = UUID(1024);

    // 1. PULLED trunking (50x50 = 2500 mm2; 4500 bps = 1125 mm2) with PULLED abandoned bundle + active bundle -> TRAY_OVERFLOW
    const abandonedHeavyRuns = Array.from({ length: 2 }, (_, idx) =>
      makeSimplePowerRun({
        runId: UUID(1030 + idx),
        fromNodeId: nA,
        toNodeId: nB,
        dbWayId: way1,
        csaX10: 60, // 3 * 21.24 mm2 = 63.72 mm2 per run (or let's use 8 runs = 510 mm2, 20 runs = 1274 mm2 > 1125 mm2!)
        cancellationStatus: 'ABANDONED_IN_PLACE',
        ordinal: idx,
      }),
    );
    const moreAbandoned = Array.from({ length: 18 }, (_, idx) =>
      makeSimplePowerRun({
        runId: UUID(1040 + idx),
        fromNodeId: nA,
        toNodeId: nB,
        dbWayId: way1,
        csaX10: 60,
        cancellationStatus: 'ABANDONED_IN_PLACE',
        ordinal: idx + 2,
      }),
    );
    const activeTrunkRun = makeSimplePowerRun({
      runId: UUID(1065),
      fromNodeId: nA,
      toNodeId: nB,
      dbWayId: way2,
      csaX10: 25,
    });

    const traySolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      containmentAssemblies: catalog.containment_assemblies,
      carriers: {
        trays: [
          {
            id: 'TRUNK_PULLED',
            floorId: FLOOR_GF,
            kind: 'TRUNKING',
            containmentAssemblyCode: 'CA_TRUNKING_PVC_50X50',
            fromNodeId: nA,
            toNodeId: nB,
            lengthMm: 2000,
            pullStatus: 'PULLED',
          } as unknown as EngineRoot.TraySpec,
        ],
      },
      claims: [...abandonedHeavyRuns, ...moreAbandoned, activeTrunkRun],
    });
    expect(traySolve.alerts.some((a) => a.alert_key === 'TRAY_OVERFLOW' && a.blocking)).toBe(true);

    // 2. locked_route_edge_ids prevents Dijkstra from moving pulled abandoned run onto new shorter PLANNED conduit,
    //    and abandoned carrier does not cause false ROUTE_NOT_FOUND for its abandoned run
    const lockedAbandoned = makeSimplePowerRun({
      runId: UUID(1070),
      fromNodeId: nA,
      toNodeId: nB,
      dbWayId: way1,
      csaX10: 40,
      cancellationStatus: 'ABANDONED_IN_PLACE',
      pullStatus: 'PULLED',
      lockedRouteEdgeIds: ['C_OLD_LONG'],
    });
    const activeOnNew = makeSimplePowerRun({
      runId: UUID(1071),
      fromNodeId: nA,
      toNodeId: nB,
      dbWayId: way2,
      csaX10: 25,
    });
    const abandonedCarrierRun = makeSimplePowerRun({
      runId: UUID(1072),
      fromNodeId: nA,
      toNodeId: nC,
      dbWayId: way1,
      csaX10: 25,
      cancellationStatus: 'ABANDONED_IN_PLACE',
      pullStatus: 'PULLED',
      lockedRouteEdgeIds: ['C_ABANDONED_CARRIER'],
    });

    const lockedSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_OLD_LONG',
            floorId: FLOOR_GF,
            fromNodeId: nA,
            toNodeId: nB,
            layer: 'FLOOR_RED',
            diameterMm: 16,
            lengthMm: 9000,
            pullStatus: 'PULLED',
          },
          {
            id: 'C_NEW_SHORT',
            floorId: FLOOR_GF,
            fromNodeId: nA,
            toNodeId: nB,
            layer: 'FLOOR_RED',
            diameterMm: 16,
            lengthMm: 2000,
            pullStatus: 'PLANNED',
          },
          {
            id: 'C_ABANDONED_CARRIER',
            floorId: FLOOR_GF,
            fromNodeId: nA,
            toNodeId: nC,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 3000,
            pullStatus: 'PULLED',
            cancellationStatus: 'ABANDONED_IN_PLACE',
          },
        ],
      },
      claims: [lockedAbandoned, activeOnNew, abandonedCarrierRun],
    });

    expect(lockedSolve.alerts.some((a) => a.alert_key === 'ROUTE_NOT_FOUND')).toBe(false);
    const solvedLockedRoute = lockedSolve.outputs.routes.find(
      (r) => r.runId === lockedAbandoned.run_id,
    );
    expect(solvedLockedRoute?.edgeIds).toEqual(['C_OLD_LONG']);

    // 3. compile-bom acceptedStages cutoff excludes unstarted STAGE_5_SECOND_FIX on ABANDONED_IN_PLACE placement
    const compiled = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult: lockedSolve,
      catalog,
      rules,
      placedAssemblies: [
        {
          placementId: 'PL-ABANDONED-AFTER-BOXES',
          assemblyCode: 'PA_SOCKET_BS1363_2G',
          qty: 2,
          floorId: FLOOR_GF,
          cancellationStatus: 'ABANDONED_IN_PLACE',
          acceptedStages: ['STAGE_1_BOXES'],
        } as unknown as EngineRoot.PlacedPointAssemblyInput,
      ],
      manualLines: [
        {
          manualKey: 'MAN-ABANDONED-CABLING',
          skuCode: 'MAN_ABANDONED_CABLING',
          description: 'Abandoned cabling stage task',
          costClass: 'FIELD_LABOR',
          stage: 'STAGE_3_CABLING',
          qty: 1,
          unitPriceCents: 3000n,
          unitNormMinutesTenths: 120,
          cancellationStatus: 'ABANDONED_IN_PLACE',
          reason: 'Abandoned after first fix layout revision',
        } as unknown as EngineRoot.ManualQuoteLineInput,
      ],
    });

    expect(compiled.canFreezeAndApprove).toBe(true);
    expect(
      compiled.lines.some(
        (l) =>
          l.cancellationStatus === 'ABANDONED_IN_PLACE' &&
          l.stage === 'STAGE_5_SECOND_FIX',
      ),
    ).toBe(false);
    expect(
      compiled.lines.some(
        (l) =>
          l.cancellationStatus === 'ABANDONED_IN_PLACE' &&
          l.stage === 'STAGE_1_BOXES',
      ),
    ).toBe(true);

    const abandonedCablingTask = compiled.ctr01TaskProjection!.tasks.find(
      (t) => t.cancellation_status === 'ABANDONED_IN_PLACE' && t.stage === 'STAGE_3_CABLING',
    );
    expect(abandonedCablingTask?.conduit_pull_refs).toEqual([]);
  });

  it('RT-S1-017b: keeps ExplainCard synced with converged CSA_UPSIZE after conduit split, updates S11 box conductors, and checks S6.5 Divider compartments + S6 RISER fill', () => {
    const nDb = UUID(1100);
    const nBox = UUID(1101);
    const nRiserTop = UUID(1102);

    // 5 x 20A 2.5mm2 circuits sharing D25 conduit (4000mm, 1 bend):
    // iter=1: N_loaded=5 (Cg=6000) -> Iz(2.5)=24000*0.94*0.60=13536 < 20000 -> upsizes all 5 to 4.0mm2 (40)!
    // iter=2: 15 x 4.0mm2 wires overflow single D32 (40% = 188.6 mm2 < 15 * 15.9 = 238.5 mm2) -> splits into 2 parallel D32 tubes (3 + 2 circuits)!
    const fiveRuns = Array.from({ length: 5 }, (_, idx) => ({
      ...makeSimplePowerRun({
        runId: UUID(1110 + idx),
        fromNodeId: nDb,
        toNodeId: nBox,
        dbWayId: UUID(1120 + idx),
        csaX10: 25,
        designCurrentMa: 19000,
        ratingA: 20,
        ordinal: idx,
      }),
      ref_method_hint: 'C' as const,
    }));

    // Box at nBox: Shelly 1PM (55000) + Push mech (22000) + 1 Wago (14000) + 6 x 2.5mm2 (180000) = 271000 <= 284200 (1 ring at 2.5mm2),
    // but after 6 incoming wires upsize 2.5 -> 4.0mm2 (+72000 -> 343000 > 333200, or 3 wires upsize +36000 -> 307000 in 2-ring band 284200..333200 -> 2 rings!)
    const boxClaim: BoxVolumeClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SMART_RELAYS_SHELLY',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: nBox,
        ordinal: 0,
      }),
      claim_kind: 'BOX_VOLUME_CLAIM',
      tab: 'SMART_RELAYS_SHELLY',
      owner_entity_id: nBox,
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      box_id: nBox,
      gangs: 1,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms: [{ mechanism_key: 'PUSH_NO', volume_mm3: 22000 }],
      devices: [],
      conductors: [
        { csa_x10: 25, count: 3 },
        { csa_x10: 15, count: 3 },
      ], // 22000 + 55000 + 14000 + 90000 + 66000 = 247000 (1 ring); when 3 x 2.5 upsize to 4.0 (+36000) -> 283000; add 1 more 1.5mm2 (+22000): 269000 (1 ring) -> +36000 = 305000 (2 rings!)
      transit_wago_count: 1,
      embedded_smart_module: 'SHELLY_PLUS_1PM',
      has_dimmer_mechanism: false,
      entries_required: 2,
      wall_type: 'MASONRY',
      z_top_mm: 1100,
    };
    const tunedBoxClaim: BoxVolumeClaim = {
      ...boxClaim,
      conductors: [
        { csa_x10: 25, count: 3 },
        { csa_x10: 15, count: 4 },
      ],
    };

    const res = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_SPLIT_5',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: nBox,
            layer: 'FLOOR_RED',
            diameterMm: 25,
            lengthMm: 4000,
            bends90Count: 1,
          },
        ],
      },
      claims: [...fiveRuns, tunedBoxClaim],
    });

    for (const run of fiveRuns) {
      const route = res.outputs.routes.find((r) => r.runId === run.run_id)!;
      expect(route.effectiveCsaX10).toBe(40);
      expect(res.outputs.explain_index[run.run_id]?.effective_csa_x10).toBe(40);
      expect(
        res.alerts.some((a) => a.alert_key === 'CSA_UPSIZED' && a.subject_id === run.run_id),
      ).toBe(true);
    }
    expect(res.outputs.boxes[0]?.ringsAdded).toBe(2);

    // S6.5 Divided Trunking compartment overflow + S6 Riser sleeve fill overflow
    const nT1 = UUID(1130);
    const nT2 = UUID(1131);
    const lvHeavyRuns = Array.from({ length: 12 }, (_, idx) =>
      makeSimplePowerRun({
        runId: UUID(1140 + idx),
        fromNodeId: nT1,
        toNodeId: nRiserTop,
        dbWayId: UUID(1160 + idx),
        csaX10: 60, // 3 * 21.24 = 63.72 mm2 * 12 = 764.6 mm2 -> 3058 bps of full 50x50 trunking (<=4500), but 6117 bps of 50% divided compartment (>4500 -> TRAY_OVERFLOW!)
        designCurrentMa: 0,
        ordinal: idx,
      }),
    );
    const elvRun: CableRunClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'IT_WIFI',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(1180),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'IT_WIFI',
      owner_entity_id: UUID(1180),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(1180),
      from_node_id: nT1,
      to_node_id: nT2,
      via_node_ids: [],
      category: 'ELV_DATA',
      cable_class: 'SELV_ELV',
      conductors: [{ role: 'BUS_PAIR', tag_code: 'CAT6-1', csa_x10: 10, db_way_id: null }],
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
    };

    const divRiserSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      containmentAssemblies: catalog.containment_assemblies,
      carriers: {
        trays: [
          {
            id: 'TRUNK_DIV_50X50',
            floorId: FLOOR_GF,
            kind: 'TRUNKING',
            containmentAssemblyCode: 'CA_TRUNKING_PVC_50X50',
            fromNodeId: nT1,
            toNodeId: nT2,
            lengthMm: 2000,
          },
        ],
        risers: [
          {
            id: 'RISER_SLEEVE_D25',
            fromFloorId: FLOOR_GF,
            fromNodeId: nT2,
            toFloorId: FLOOR_1F,
            toNodeId: nRiserTop,
            verticalLengthMm: 3200,
            cableClass: 'LV_POWER',
            carrierKind: 'SLEEVE',
            diameterMm: 25,
          } as unknown as EngineRoot.RiserSpec,
        ],
      },
      claims: [...lvHeavyRuns, elvRun],
    });

    expect(
      divRiserSolve.alerts.some(
        (a) => a.alert_key === 'TRAY_OVERFLOW' && a.subject_id === 'TRUNK_DIV_50X50' && a.blocking,
      ),
    ).toBe(true);
    expect(
      divRiserSolve.alerts.some(
        (a) =>
          a.alert_key === 'CONDUIT_FILL_EXCEEDED' &&
          a.subject_id === 'RISER_SLEEVE_D25' &&
          a.blocking,
      ),
    ).toBe(true);
  });

  it('RT-S1-017c: merges multi-tab BOX_VOLUME_CLAIMs by box_id without overwriting SHELLY_PLUS_2PM in S11/S12', () => {
    const nDb = UUID(1200);
    const sharedBox = UUID(1201);
    const way1 = UUID(1202);
    const way2 = UUID(1203);

    // BLINDS_SHUTTERS (earlier tab rank) places SHELLY_PLUS_2PM in sharedBox;
    // SOCKETS_DEDICATED_POWER (later tab rank!) adds a mechanism & conductors on the same sharedBox without embedded_smart_module
    const shutterBoxClaim: BoxVolumeClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'BLINDS_SHUTTERS',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: UUID(1210),
        ordinal: 0,
      }),
      claim_kind: 'BOX_VOLUME_CLAIM',
      tab: 'BLINDS_SHUTTERS',
      owner_entity_id: UUID(1210),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      box_id: sharedBox,
      gangs: 1,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms: [{ mechanism_key: 'SHUTTER_UP_DN', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.MODULAR_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 15, count: 4 }],
      transit_wago_count: 1,
      embedded_smart_module: 'SHELLY_PLUS_2PM',
      has_dimmer_mechanism: false,
      entries_required: 1,
      wall_type: 'MASONRY',
      z_top_mm: 1100,
    };

    const socketTabBoxClaim: BoxVolumeClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: UUID(1211),
        ordinal: 0,
      }),
      claim_kind: 'BOX_VOLUME_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(1211),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      box_id: sharedBox,
      gangs: 2,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms: [{ mechanism_key: 'FCU_3A', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.MODULAR_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 25, count: 3 }],
      transit_wago_count: 2,
      has_dimmer_mechanism: false,
      entries_required: 1,
      wall_type: 'MASONRY',
      z_top_mm: 1100,
    };

    const res = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_DB_SHARED',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: sharedBox,
            layer: 'FLOOR_RED',
            diameterMm: 25,
            lengthMm: 3000,
          },
        ],
      },
      claims: [
        shutterBoxClaim,
        socketTabBoxClaim,
        makeSimplePowerRun({ runId: UUID(1212), fromNodeId: nDb, toNodeId: sharedBox, dbWayId: way1 }),
        makeSimplePowerRun({ runId: UUID(1213), fromNodeId: nDb, toNodeId: sharedBox, dbWayId: way2 }),
      ],
    });

    expect(res.outputs.boxes).toHaveLength(1);
    expect(res.outputs.boxes[0]?.gangs).toBe(2);
    expect(
      res.alerts.some(
        (a) => a.alert_key === 'RCBO_NEUTRAL_CONFLICT' && a.subject_id === sharedBox && a.blocking,
      ),
    ).toBe(true);
  });

  it('RT-S1-018a: enforces P0 S13 local isolator effectiveIbMa bounds and blocks > 45A with DEDICATED_ISOLATOR_ENGINEER_REQUIRED', () => {
    const mkIso = (watts: number, ibMa: number) => ({
      watts,
      local_isolator: {
        appliance_node_id: UUID(1300),
        appliance_kind: 'FIXED_APPLIANCE',
        ib_ma: ibMa,
        power_source: 'DEDICATED_DB_WAY' as const,
        existing_isolator_node_id: null,
        exemption: 'NONE' as const,
      },
    });

    // Low-PF motor: 500W (<= 690W) but 5000 mA (> 3000 mA) -> must NOT select FCU_3A_SW!
    const lowPfMotor = selectLocalIsolator(mkIso(500, 5000));
    expect(lowPfMotor.isolator_type).toBe('FCU_13A_SW');

    // > 45000 mA -> null isolator + blocking DEDICATED_ISOLATOR_ENGINEER_REQUIRED
    const over45A = selectLocalIsolator(mkIso(12000, 52174)) as unknown as Record<string, unknown>;
    expect(over45A['isolator_type']).toBeNull();
    expect(over45A['isolatorSku']).toBeNull();
    expect(over45A['blocking']).toBe(true);
    expect(over45A['alerts']).toContain('DEDICATED_ISOLATOR_ENGINEER_REQUIRED');

    // Solver S13 forwards DEDICATED_ISOLATOR_ENGINEER_REQUIRED as BLOCKED
    const dbId = UUID(1301);
    const wayId = UUID(1302);
    const appNode = UUID(1303);
    const heavyClaim: DbCircuitClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'HVAC_BOILERS_UFH',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(1304),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'HVAC_BOILERS_UFH',
      owner_entity_id: UUID(1304),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(1304),
      donor_kind: 'DB_WAY',
      db_id: dbId,
      db_way_id: wayId,
      donor_node_id: null,
      watts: 12000,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'DEDICATED',
      local_isolator: {
        appliance_node_id: appNode,
        appliance_kind: 'COOKER',
        ib_ma: 55000,
        power_source: 'DEDICATED_DB_WAY',
        existing_isolator_node_id: null,
        exemption: 'NONE',
      },
    };

    const solveRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      boards: [
        {
          id: dbId,
          floorId: FLOOR_GF,
          supplyType: '1P_SPN',
          dinModulesCapacity: 12,
          nicheConfirmed: true,
          ways: [{ id: wayId, protectiveRatingA: 63 }],
        },
      ],
      carriers: {},
      claims: [heavyClaim],
    });
    expect(solveRes.status).toBe('BLOCKED');
    expect(
      solveRes.alerts.some(
        (a) => a.alert_key === 'DEDICATED_ISOLATOR_ENGINEER_REQUIRED' && a.blocking,
      ),
    ).toBe(true);
  });

  it('RT-S1-018b: resolves NODE_DONOR chains (blocking unresolved), preserves RIGID_PVC SKUs, scales conduit labor by meters, raises BOM_UNPRICED_SKU, and covers 16..35mm2 + RIGID_PVC D16..32 in seed catalog', () => {
    // 1. Seed catalog completeness & 0 margin blocks
    const skus = new Set(catalog.catalog_items.map((i) => i.sku_code));
    for (const reqSku of [
      'WIRE_6491X_160_COIL100',
      'WIRE_6491X_250_COIL100',
      'WIRE_6491X_350_COIL100',
      'CONDUIT_RIGID_PVC_D16',
      'CONDUIT_RIGID_PVC_D20',
      'CONDUIT_RIGID_PVC_D25',
      'CONDUIT_RIGID_PVC_D32',
    ]) {
      expect(skus.has(reqSku)).toBe(true);
    }
    expect(auditCatalogMarginAgainstRules(catalog, rules).has_blocking_issues).toBe(false);

    // 2. NODE_DONOR load contributes to DB_WAY_OVERLOAD, and unresolved donor blocks with DB_DONOR_WAY_UNRESOLVED
    const dbId = UUID(1400);
    const way1 = UUID(1401);
    const nDb = UUID(1402);
    const donorSocketNode = UUID(1403);
    const childShutterNode = UUID(1404);

    const baseSocketCircuit: DbCircuitClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: donorSocketNode,
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: donorSocketNode,
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: donorSocketNode,
      donor_kind: 'DB_WAY',
      db_id: dbId,
      db_way_id: way1,
      donor_node_id: null,
      watts: 3500,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'SOCKET',
      local_isolator: null,
    };

    const nodeDonorCircuit: DbCircuitClaim = {
      ...baseSocketCircuit,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'BLINDS_SHUTTERS',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: childShutterNode,
        ordinal: 0,
      }),
      tab: 'BLINDS_SHUTTERS',
      owner_entity_id: childShutterNode,
      load_id: childShutterNode,
      donor_kind: 'NODE_DONOR',
      db_way_id: null,
      donor_node_id: donorSocketNode,
      watts: 1500, // 3500 + 1500 = 5000W -> 21739 mA > 20A (WAY_1) -> DB_WAY_OVERLOAD!
    };

    // Also include a RIGID_PVC D20 conduit (10000mm) carrying 3 x 20A 4.0mm2 circuits -> upsizes to RIGID_PVC D25!
    const rigidRuns = Array.from({ length: 3 }, (_, idx) =>
      makeSimplePowerRun({
        runId: UUID(1410 + idx),
        fromNodeId: nDb,
        toNodeId: donorSocketNode,
        dbWayId: way1,
        csaX10: 40,
        designCurrentMa: 0,
        ordinal: idx,
      }),
    );

    const donorSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      boards: [
        {
          id: dbId,
          nodeId: nDb,
          floorId: FLOOR_GF,
          supplyType: '1P_SPN',
          dinModulesCapacity: 12,
          nicheConfirmed: true,
          ways: [{ id: way1, protectiveRatingA: 20 }],
        },
      ],
      carriers: {
        conduits: [
          {
            id: 'C_RIGID_10M',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: donorSocketNode,
            layer: 'FLOOR_RED',
            material: 'RIGID_PVC',
            diameterMm: 20,
            lengthMm: 10000,
            bends90Count: 1,
          },
        ],
      },
      claims: [baseSocketCircuit, nodeDonorCircuit, ...rigidRuns],
    });

    expect(
      donorSolve.alerts.some((a) => a.alert_key === 'DB_WAY_OVERLOAD' && a.subject_id === way1),
    ).toBe(true);
    expect(donorSolve.outputs.bom.some((b) => b.sku_code === 'CONDUIT_RIGID_PVC_D25')).toBe(true);
    expect(donorSolve.outputs.bom.some((b) => b.sku_code === 'CONDUIT_FLEX_RED_D25')).toBe(false);

    // Conduit installation labor scales with length: lBomConduitMm(10000, 11000 bps) = 11000 mm -> 11 meters (> 1!)
    const conduitLabor = donorSolve.outputs.bom.find(
      (b) =>
        b.sku_code === 'LABOR_CONDUIT_RIGID_PVC_M' || b.sku_code === 'LABOR_CONDUIT_RUN_STEP',
    );
    expect(conduitLabor?.qty).toBe(11);

    // Unresolved NODE_DONOR emits blocking DB_DONOR_WAY_UNRESOLVED
    const danglingDonorSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      boards: [
        {
          id: dbId,
          nodeId: nDb,
          floorId: FLOOR_GF,
          supplyType: '1P_SPN',
          dinModulesCapacity: 12,
          nicheConfirmed: true,
          ways: [{ id: way1, protectiveRatingA: 20 }],
        },
      ],
      carriers: {},
      claims: [
        {
          ...nodeDonorCircuit,
          donor_node_id: UUID(1499),
        },
      ],
    });
    expect(
      danglingDonorSolve.alerts.some(
        (a) => a.alert_key === 'DB_DONOR_WAY_UNRESOLVED' && a.blocking,
      ),
    ).toBe(true);

    // Deleting a solver-referenced SKU from catalog must raise BOM_UNPRICED_SKU instead of silent suppression
    const okSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      carriers: {
        conduits: [
          {
            id: 'C_SIMPLE',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: donorSocketNode,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 3000,
          },
        ],
      },
      claims: [
        makeSimplePowerRun({
          runId: UUID(1450),
          fromNodeId: nDb,
          toNodeId: donorSocketNode,
          dbWayId: way1,
        }),
      ],
    });
    const strippedCatalog = {
      ...catalog,
      catalog_items: catalog.catalog_items.filter(
        (i) => i.sku_code !== 'LABOR_CABLE_PULL_CIRCUIT',
      ),
    };
    const unpricedCompile = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult: okSolve,
      catalog: strippedCatalog,
      rules,
    });
    expect(unpricedCompile.canFreezeAndApprove).toBe(false);
    expect(
      unpricedCompile.alerts.some(
        (a) => a.alert_key === 'BOM_UNPRICED_SKU' && a.subject_id === 'LABOR_CABLE_PULL_CIRCUIT',
      ),
    ).toBe(true);
  });

  it('RT-S1-019: exposes Pass-1-only @dos-cgm/engine/claims and catches relative ../sockets/foo & barrel imports in arch-lint.sh', async () => {
    const enginePkg = JSON.parse(
      readFileSync(join(REPO_ROOT, 'packages', 'engine', 'package.json'), 'utf8'),
    ) as { exports?: Record<string, unknown> };
    expect(enginePkg.exports?.['./claims']).toBeDefined();

    const claimsSubmoduleName = '@dos-cgm/engine/claims';
    const claimsSubmodule = (await import(claimsSubmoduleName)) as Record<string, unknown>;
    expect(typeof claimsSubmodule['computeClaimId']).toBe('function');
    expect(claimsSubmodule['solveProjectGraph']).toBeUndefined();
    expect(claimsSubmodule['computeFieldEmployeeMonthlyPayroll']).toBeUndefined();

    // Run scripts/arch-lint.sh against temporary fixture with relative cross-tab import ../sockets/foo.js
    const tmpDir = mkdtempSync(join(tmpdir(), 'dos-cgm-archlint-'));
    try {
      const lightingDir = join(tmpDir, 'apps', 'node1', 'src', 'tabs', 'lighting');
      const socketsDir = join(tmpDir, 'apps', 'node1', 'src', 'tabs', 'sockets');
      mkdirSync(lightingDir, { recursive: true });
      mkdirSync(socketsDir, { recursive: true });
      writeFileSync(join(socketsDir, 'foo.ts'), 'export const x = 1;\n', 'utf8');
      writeFileSync(
        join(lightingDir, 'A.ts'),
        "import { x } from '../sockets/foo.js';\nexport const y = x;\n",
        'utf8',
      );

      let failedWithTabViolation = false;
      try {
        execFileSync('bash', [join(REPO_ROOT, 'scripts', 'arch-lint.sh')], {
          cwd: REPO_ROOT,
          env: { ...process.env, ARCH_LINT_EXTRA_DIR: tmpDir },
          encoding: 'utf8',
          stdio: 'pipe',
        });
      } catch (err) {
        const stderr = (err as { stderr?: string }).stderr ?? '';
        if (stderr.includes('TAB_IMPORT_VIOLATION')) {
          failedWithTabViolation = true;
        }
      }
      expect(failedWithTabViolation).toBe(true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('RT-S1-028b: blocks canFreezeAndApprove & [CTR-01..03] when DIRECTOR_DISCOUNT exceeds P7_MARGIN and rejects non-integer inputs', () => {
    const nDb = UUID(1500);
    const nSock = UUID(1501);
    const way1 = UUID(1502);

    const solveResult = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C1',
            floorId: FLOOR_GF,
            fromNodeId: nDb,
            toNodeId: nSock,
            layer: 'FLOOR_RED',
            diameterMm: 20,
            lengthMm: 3000,
          },
        ],
      },
      claims: [makeSimplePowerRun({ runId: UUID(1503), fromNodeId: nDb, toNodeId: nSock, dbWayId: way1 })],
    });

    // Baseline quote to measure discountBaseCents and P7_MARGIN
    const baseQuote = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult,
      catalog,
      rules,
    });
    expect(baseQuote.canFreezeAndApprove).toBe(true);
    const p7Before = baseQuote.projectBudget!.pockets.P7_MARGIN;
    const discountBase = baseQuote.totals.discountBaseCents;
    // Pick a discount strictly between P7_MARGIN and discountBaseCents -> drives P7_MARGIN negative!
    const insolventDiscount = p7Before + 500n;
    expect(insolventDiscount).toBeLessThan(discountBase);

    const insolventQuote = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult,
      catalog,
      rules,
      directorDiscount: {
        amountCents: insolventDiscount,
        reason: 'Excessive commercial discount driving P7_MARGIN below zero',
        actorRole: 'DIRECTOR',
      },
    });

    expect(insolventQuote.canFreezeAndApprove).toBe(false);
    expect(
      insolventQuote.alerts.some(
        (a) => a.alert_key === 'DISCOUNT_EXCEEDS_PROJECT_MARGIN' && a.blocking,
      ),
    ).toBe(true);
    expect(insolventQuote.ctr01TaskProjection).toBeNull();
    expect(insolventQuote.ctr02BudgetAllocation).toBeNull();
    expect(insolventQuote.ctr03Billing).toBeNull();

    // Negative non-integer qty (-1.5) on extraCatalogItems must throw NON_INTEGER_ENGINEERING_VALUE
    expect(() =>
      compileQuoteBomAndSnapshots({
        organizationId: ORG_ID,
        projectId: PROJECT_ID,
        quoteVersionId: QUOTE_V_ID,
        customerId: CUSTOMER_ID,
        solveResult,
        catalog,
        rules,
        extraCatalogItems: [{ skuCode: 'BOX_FLUSH_38_10_1G', qty: -1.5 }],
      }),
    ).toThrow(/NON_INTEGER_ENGINEERING_VALUE/);
  });

  it('RT-S1-030: routes dead-end switch spurs (DB -> J -> SW -> J -> LIGHT), isolates S15 bus segments & duplicate DALI addresses & KNX stubs, and strips commercial alerts in ENGINEERING_VIEW', () => {
    const nDb = UUID(1600);
    const nJ = UUID(1601);
    const nSw = UUID(1602);
    const nLight = UUID(1603);
    const nDaliA = UUID(1604);
    const nDaliB = UUID(1605);
    const way1 = UUID(1606);

    // 1. Dead-end switch spur: DB -> J -> SW -> J -> LIGHT
    const spurLightingRun = makeSimplePowerRun({
      runId: UUID(1610),
      fromNodeId: nDb,
      toNodeId: nLight,
      viaNodeIds: [nSw],
      dbWayId: way1,
      csaX10: 15,
      designCurrentMa: 3000,
      ratingA: 10,
    });

    // 2. Two DALI segments sharing PSU anchor nDb, plus duplicate manual_address on SEG-B
    const makeDaliDevice = (
      idNum: number,
      nodeId: string,
      role: 'PSU' | 'DRIVER',
      segKey: string,
      manualAddr: number | null,
    ): BusDeviceClaim => ({
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'DALI_BUS',
        claimKind: 'BUS_DEVICE_CLAIM',
        ownerEntityId: UUID(idNum),
        ordinal: 0,
      }),
      claim_kind: 'BUS_DEVICE_CLAIM',
      tab: 'DALI_BUS',
      owner_entity_id: UUID(idNum),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      device_id: UUID(idNum),
      bus_kind: 'DALI',
      node_id: nodeId,
      device_role: role,
      segment_key: segKey,
      bus_current_ma: role === 'PSU' ? 0 : 2,
      manual_address: manualAddr,
      psu_rating_ma: role === 'PSU' ? 250 : null,
    });

    const makeDaliRun = (
      idNum: number,
      fromId: string,
      toId: string,
      segKey: string,
    ): CableRunClaim =>
      ({
        schema_version: 1,
        claim_id: computeClaimId({
          projectId: PROJECT_ID,
          floorId: FLOOR_GF,
          tab: 'DALI_BUS',
          claimKind: 'CABLE_RUN_CLAIM',
          ownerEntityId: UUID(idNum),
          ordinal: 0,
        }),
        claim_kind: 'CABLE_RUN_CLAIM',
        tab: 'DALI_BUS',
        owner_entity_id: UUID(idNum),
        floor_id: FLOOR_GF,
        ordinal: 0,
        cancellation_status: 'ACTIVE',
        run_id: UUID(idNum),
        from_node_id: fromId,
        to_node_id: toId,
        via_node_ids: [],
        category: 'DALI_BUS',
        cable_class: 'SELV_ELV',
        bus_segment_key: segKey,
        conductors: [{ role: 'BUS_PAIR', tag_code: 'DALI-1', csa_x10: 15, db_way_id: null }],
        end_kinds: { from: 'DB', to: 'LED_CABINET' },
        load_kind: 'BUS',
        topology: 'BUS_LINE',
        design_current_ma: 0,
        protective_rating_a: 0,
        ref_method_hint: null,
        layer_hint: null,
        external_tail_mm: 0,
        riser_id: null,
        fan_group_id: null,
        dc: null,
      }) as unknown as CableRunClaim;

    const spurAndDaliRes = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          { id: 'E_DB_J', floorId: FLOOR_GF, fromNodeId: nDb, toNodeId: nJ, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 3000 },
          { id: 'E_J_SW', floorId: FLOOR_GF, fromNodeId: nJ, toNodeId: nSw, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 2000 },
          { id: 'E_J_LIGHT', floorId: FLOOR_GF, fromNodeId: nJ, toNodeId: nLight, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 2500 },
          { id: 'E_DALI_A', floorId: FLOOR_GF, fromNodeId: nDb, toNodeId: nDaliA, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 10000 },
          { id: 'E_DALI_B', floorId: FLOOR_GF, fromNodeId: nDb, toNodeId: nDaliB, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 10000 },
        ],
      },
      claims: [
        spurLightingRun,
        makeDaliDevice(1620, nDb, 'PSU', 'SEG-A', null),
        makeDaliDevice(1621, nDaliA, 'DRIVER', 'SEG-A', 5),
        makeDaliRun(1622, nDb, nDaliA, 'SEG-A'),
        makeDaliDevice(1630, nDb, 'PSU', 'SEG-B', null),
        makeDaliDevice(1631, nDaliB, 'DRIVER', 'SEG-B', 7),
        makeDaliDevice(1632, nDaliB, 'DRIVER', 'SEG-B', 7), // Duplicate manual_address = 7!
        makeDaliRun(1633, nDb, nDaliB, 'SEG-B'),
      ],
    });

    expect(
      spurAndDaliRes.alerts.some((a) => a.alert_key === 'ROUTE_NOT_FOUND'),
    ).toBe(false);
    const spurRoute = spurAndDaliRes.outputs.routes.find(
      (r) => r.runId === spurLightingRun.run_id,
    )!;
    expect(spurRoute.edgeIds).toEqual(['E_DB_J', 'E_J_SW', 'E_J_SW', 'E_J_LIGHT']);

    const segA = spurAndDaliRes.outputs.bus_segments.find((s) => s.segmentKey === 'SEG-A')!;
    expect(segA.pass).toBe(true);
    // lEngMm(10000 + 1500 + 500 = 12000, 10500 bps) = 12600 mm (not raw 10000 mm, and not polluted by SEG-B!)
    expect(segA.maxLengthMm).toBe(12600);

    const segB = spurAndDaliRes.outputs.bus_segments.find((s) => s.segmentKey === 'SEG-B')!;
    expect(segB.pass).toBe(false);

    // 3. KNX empty cable stub does not cause false KNX_DEVICE_DISTANCE_EXCEEDED
    const knxStubRes = validateKnxSegment({
      segment_key: 'KNX-STUB-OK',
      vertices: [{ id: 'vPsu' }, { id: 'vDev1' }, { id: 'vDev2' }, { id: 'vEmptyStub' }],
      edges: [
        { id: 'e1', from_vertex_id: 'vPsu', to_vertex_id: 'vDev1', length_mm: 200000 },
        { id: 'e2', from_vertex_id: 'vPsu', to_vertex_id: 'vDev2', length_mm: 350000 },
        { id: 'eStub', from_vertex_id: 'vPsu', to_vertex_id: 'vEmptyStub', length_mm: 380000 },
      ],
      devices: [
        { id: 'psu', vertex_id: 'vPsu', role: 'PSU', bus_current_ma: 0, psu_rating_ma: 640 },
        { id: 'd1', vertex_id: 'vDev1', role: 'DEVICE', bus_current_ma: 10 },
        { id: 'd2', vertex_id: 'vDev2', role: 'DEVICE', bus_current_ma: 10 },
      ],
    });
    expect(knxStubRes.pass).toBe(true);
    expect(knxStubRes.metrics.max_device_to_device_mm).toBe(550000);

    // 4. stripCompiledQuoteForEngineering strips commercial alerts
    const okOnlySpur = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          { id: 'E_DB_J', floorId: FLOOR_GF, fromNodeId: nDb, toNodeId: nJ, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 3000 },
          { id: 'E_J_SW', floorId: FLOOR_GF, fromNodeId: nJ, toNodeId: nSw, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 2000 },
          { id: 'E_J_LIGHT', floorId: FLOOR_GF, fromNodeId: nJ, toNodeId: nLight, layer: 'CEILING_BLUE', diameterMm: 20, lengthMm: 2500 },
        ],
      },
      claims: [spurLightingRun],
    });
    const underpricedCompiled = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult: okOnlySpur,
      catalog,
      rules,
      includeEstimationFee: false,
      priceAndNormOverrides: [
        {
          overrideTargetKey: 'LINE:LABOR_CABLE_PULL_CIRCUIT',
          overrideUnitPriceCents: 100n,
          reason: 'Commercial underprice',
        },
      ],
      directorDiscount: {
        amountCents: 1000n,
        reason: 'short',
        actorRole: 'ESTIMATOR',
      },
    });
    const engProjected = stripCompiledQuoteForEngineering(underpricedCompiled);
    expect(findZeroCentsViolations(engProjected)).toEqual([]);
    expect(
      engProjected.alerts.some(
        (a) =>
          a.alert_key === 'NEGATIVE_LINE_CONTRIBUTION' ||
          a.alert_key.startsWith('COMMERCIAL_ADJUSTMENT_') ||
          a.alert_key.startsWith('ESTIMATION_FEE_'),
      ),
    ).toBe(false);
  });

  it('RT-S1-031b: eliminates fallback headroomBps=2500, DEFAULT_SOLVER_THRESHOLDS, DC strip fabrication, org-dos-cgm, and 40/40/20 hardcoded milestones', () => {
    // 1. evaluateDcLedZoneWithExplain requires explicit headroom_bps
    expect(() =>
      evaluateDcLedZoneWithExplain({
        project_id: PROJECT_ID,
        solve_id: UUID(1700),
        rules_version_id: RULES_V_ID,
        subject_id: UUID(1701),
        subject_label: 'Missing headroom test',
        strip_length_mm: 3000,
        watts_per_meter_x10: 144,
        voltage_dc: 24,
        l_eng_mm: 5000,
      } as unknown as EngineRoot.EvaluateDcLedZoneInput),
    ).toThrow(/RULES_PARAMETER_MISSING|headroom_bps/);

    // 2. DEFAULT_SOLVER_THRESHOLDS must be removed from @dos-cgm/engine
    expect('DEFAULT_SOLVER_THRESHOLDS' in EngineRoot).toBe(false);

    // 3. DC run without ledStripZones uses run.dc.current_ma / feed_points (never fabricates 3000mm * 14.4W/m = 1800mA!)
    const nDrv = UUID(1702);
    const nStrip = UUID(1703);
    const dcRunDoubleFeed: CableRunClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'LED_DRIVERS',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(1704),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'LED_DRIVERS',
      owner_entity_id: UUID(1704),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(1704),
      from_node_id: nDrv,
      to_node_id: nStrip,
      via_node_ids: [],
      category: 'LED_DC_LOW_VOLT',
      cable_class: 'SELV_ELV',
      conductors: [
        { role: 'LED_DC_FEED', tag_code: 'LED-01+T1', csa_x10: 15, db_way_id: null },
        { role: 'LED_DC_FEED', tag_code: 'LED-01-T1', csa_x10: 15, db_way_id: null },
      ],
      end_kinds: { from: 'LED_CABINET', to: 'FIXTURE' },
      load_kind: 'DC_LED',
      topology: 'DC_FEED',
      design_current_ma: 0,
      protective_rating_a: 0,
      ref_method_hint: null,
      layer_hint: 'CEILING_BLUE',
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: {
        strip_zone_id: UUID(1705),
        voltage_dc: 24,
        current_ma: 2000, // With feed_points=2 -> 1000 mA per feed! At 13000mm raw (13650mm eng): 1000mA fits 1.5mm2 (375mV <= 720mV), whereas fabricated 1800mA or unsplit 2000mA (750mV > 720mV) would upsize to 2.5mm2!
        feed_index: 0,
        feed_points: 2,
      },
    };

    const dcSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_DC_12M',
            floorId: FLOOR_GF,
            fromNodeId: nDrv,
            toNodeId: nStrip,
            layer: 'CEILING_BLUE',
            diameterMm: 20,
            lengthMm: 12100,
          },
        ],
      },
      claims: [dcRunDoubleFeed],
    });
    expect(dcSolve.status).toBe('OK');
    expect(dcSolve.outputs.routes[0]?.effectiveCsaX10).toBe(15);

    // 4. Mandatory organizationId + dynamic rules.billing_milestones_bps = [3000, 5000, 2000]
    expect(() =>
      compileQuoteBomAndSnapshots({
        projectId: PROJECT_ID,
        quoteVersionId: QUOTE_V_ID,
        customerId: CUSTOMER_ID,
        solveResult: dcSolve,
        catalog,
        rules,
      } as unknown as EngineRoot.CompileQuoteBomInput),
    ).toThrow(/ORGANIZATION_ID_REQUIRED/);

    const customMilestoneRules = createRedTeamRules({
      billing_milestones_bps: [3000, 5000, 2000],
    });
    const customCompiled = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult: dcSolve,
      catalog,
      rules: customMilestoneRules,
    });
    expect(customCompiled.canFreezeAndApprove).toBe(true);
    expect(customCompiled.ctr03Billing!.milestones.map((m) => m.bps)).toEqual([3000, 5000, 2000]);
  });

  it('RT-S1-032a & RT-S1-035c: enforces AST deterministic gate, 112-col SQL static gate, +1 fastener, split DC +V/-V coils, manual reason >= 3, ESTIMATION_FEE_SKU class, and 01 §11.4 computeClaimId', () => {
    // 1. computeClaimId matches 01 §11.4 canonical_json({ k, n, o, p, t }) without floorId
    const expectedCanonical = canonicalJson({
      k: 'BOX_VOLUME_CLAIM',
      n: 0,
      o: UUID(1800),
      p: PROJECT_ID,
      t: 'LIGHTING_SWITCHES',
    });
    expect(
      computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'LIGHTING_SWITCHES',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: UUID(1800),
        ordinal: 0,
      }),
    ).toBe(`CLM-${encodeSha256CrockfordBase32_26(expectedCanonical)}`);

    // 2. +1 fastener per continuous run & split DC +V / -V coil buckets (45m +V + 45m -V -> 2 x 100m coils, not 1!)
    const nDrv = UUID(1801);
    const nStrip = UUID(1802);
    const dcRun45m: CableRunClaim = {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'LED_DRIVERS',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(1803),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'LED_DRIVERS',
      owner_entity_id: UUID(1803),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(1803),
      from_node_id: nDrv,
      to_node_id: nStrip,
      via_node_ids: [],
      category: 'LED_DC_LOW_VOLT',
      cable_class: 'SELV_ELV',
      conductors: [
        { role: 'LED_DC_FEED', tag_code: 'LED-18+', csa_x10: 40, db_way_id: null },
        { role: 'LED_DC_FEED', tag_code: 'LED-18-', csa_x10: 40, db_way_id: null },
      ],
      end_kinds: { from: 'LED_CABINET', to: 'FIXTURE' },
      load_kind: 'DC_LED',
      topology: 'DC_FEED',
      design_current_ma: 0,
      protective_rating_a: 0,
      ref_method_hint: null,
      layer_hint: 'CEILING_BLUE',
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: {
        strip_zone_id: UUID(1804),
        voltage_dc: 48,
        current_ma: 500,
        feed_index: 0,
        feed_points: 1,
      },
    };

    const dcCoilSolve = solveProjectGraph({
      projectId: PROJECT_ID,
      rulesVersionId: RULES_V_ID,
      rules,
      floors: FLOORS_2,
      catalog: catalog.catalog_items,
      carriers: {
        conduits: [
          {
            id: 'C_40M',
            floorId: FLOOR_GF,
            fromNodeId: nDrv,
            toNodeId: nStrip,
            layer: 'CEILING_BLUE',
            diameterMm: 20,
            lengthMm: 40000, // 40000 / 800 = 50 -> + 1 fencepost = 51 clips! And lBomCableMm(40900, 11200) = 45808 mm per core -> 1 coil red + 1 coil black = 2 coils!
          },
        ],
      },
      claims: [dcRun45m],
    });

    const clipsBom = dcCoilSolve.outputs.bom.find((b) => b.sku_code === 'CONDUIT_CLIP_SADDLE_PCS');
    expect(clipsBom?.qty).toBe(51);
    const dcWireBom = dcCoilSolve.outputs.bom.find((b) => b.sku_code === 'WIRE_6491X_40_COIL100');
    expect(dcWireBom?.qty).toBe(2);

    // 3. manualLines missing reason >= 3 or ESTIMATION_FEE_SKU with non-ENGINEERING_SERVICE costClass are blocked
    const badManual = compileQuoteBomAndSnapshots({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V_ID,
      customerId: CUSTOMER_ID,
      solveResult: dcCoilSolve,
      catalog,
      rules,
      manualLines: [
        {
          manualKey: 'MAN-NO-REASON',
          skuCode: 'MAN_CUSTOM_BOX',
          description: 'Manual line without reason',
          costClass: 'MATERIAL_SUPPLY',
          stage: 'STAGE_1_BOXES',
          qty: 1,
          unitPriceCents: 1000n,
          unitMaterialPurchaseCents: 500n,
        },
        {
          manualKey: 'MAN-BAD-FEE',
          skuCode: 'ESTIMATION_FEE_SKU',
          description: 'Misclassified fee',
          costClass: 'FIELD_LABOR',
          stage: 'STAGE_6_TESTING_EAC',
          qty: 1,
          unitPriceCents: 35000n,
          unitNormMinutesTenths: 600,
          reason: 'Attempted to route fee into FIELD_LABOR',
        } as unknown as EngineRoot.ManualQuoteLineInput,
      ],
    });
    expect(badManual.canFreezeAndApprove).toBe(false);
    expect(badManual.alerts.some((a) => a.subject_id === 'MAN-NO-REASON' && a.blocking)).toBe(true);
    expect(badManual.alerts.some((a) => a.subject_id === 'MAN-BAD-FEE' && a.blocking)).toBe(true);

    // 4. verify-sql-static.mjs finds all 112 bigint *_cents columns and 122 RLS policies
    const sqlStaticOut = execFileSync(
      process.execPath,
      [join(REPO_ROOT, 'scripts', 'verify-sql-static.mjs')],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    expect(sqlStaticOut).toContain('112 bigint *_cents columns');
    expect(sqlStaticOut).toContain('122 RLS policies');

    // 5. AST verify-deterministic.mjs catches template-comment bypass `${`/*`}` + parseFloat + Number(x_cents) in .tsx
    const tmpAstDir = mkdtempSync(join(tmpdir(), 'dos-cgm-ast-'));
    try {
      const appSrcDir = join(tmpAstDir, 'apps', 'web', 'src');
      mkdirSync(appSrcDir, { recursive: true });
      writeFileSync(
        join(appSrcDir, 'Evil.tsx'),
        [
          'const trick = `${`/*`}`;',
          'export const leak = ' + 'parse' + 'Float("12.34");',
          'const endTrick = `*/`;',
          'export function bad(price_cents: bigint): number { return Number(price_cents); }',
        ].join('\n'),
        'utf8',
      );

      let astCaught = false;
      try {
        execFileSync(
          process.execPath,
          [join(REPO_ROOT, 'scripts', 'verify-deterministic.mjs'), tmpAstDir],
          { cwd: REPO_ROOT, encoding: 'utf8', stdio: 'pipe' },
        );
      } catch {
        astCaught = true;
      }
      expect(astCaught).toBe(true);
    } finally {
      rmSync(tmpAstDir, { recursive: true, force: true });
    }
  });
});
