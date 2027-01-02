// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-07], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-08]
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BillingSnapshotEnvelopeSchema,
  BudgetAllocationSnapshotEnvelopeSchema,
  TaskProjectionSnapshotEnvelopeSchema,
  findZeroCentsViolations,
  parseRulesParameters,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import {
  BOX_COMPONENT_VOLUMES_MM3,
  buildProjectBudgetFromSnapshot,
  compileQuoteBomAndSnapshots,
  computeClaimId,
  evaluateRoughinBasketBenchmark,
  loadCyprusSeedCatalogFromFile,
  solveProjectGraph,
  stripCompiledQuoteForEngineering,
  sumPocketVector,
  type BoxVolumeClaim,
  type BusDeviceClaim,
  type CableRunClaim,
  type DbCircuitClaim,
  type EnclosureDinClaim,
  type OpeningClaim,
  type PlacedPointAssemblyInput,
  type ResourceClaim,
  type SolveInput,
} from '@dos-cgm/engine';

const SEED_JSON_PATH = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '..',
  'data',
  'cyprus-seed-catalog.v1.json',
);

const UUID = (n: number): string =>
  `01941f00-0000-7000-8000-${String(n).padStart(12, '0')}`;

const PROJECT_ID = UUID(500);
const QUOTE_V1_ID = UUID(501);
const CUSTOMER_ID = UUID(502);
const RULES_V1_ID = UUID(503);
const FLOOR_GF = UUID(510);
const FLOOR_1F = UUID(511);

const NODE_DB_GF = UUID(520);
const NODE_TRAY_GF_START = UUID(521);
const NODE_TRAY_GF_END = UUID(522);
const NODE_KITCHEN_SOCKETS = UUID(523);
const NODE_LIVING_SHELLY_SW = UUID(524);
const NODE_DINING_PENDANT = UUID(525);
const NODE_HRV_UNIT = UUID(526);
const NODE_RISER_GF = UUID(527);
const NODE_RISER_1F = UUID(528);
const NODE_MASTER_SOCKETS_1F = UUID(529);
const NODE_MASTER_SHUTTER_1F = UUID(530);
const NODE_LED_DRV_1F = UUID(531);
const NODE_ABANDONED_POINT_GF = UUID(532);
const NODE_EXTRA_STUDY_1F = UUID(533);

const DB_VILLA_MAIN = UUID(540);
const WAY_GF_SOCKETS = UUID(541);
const WAY_GF_LIGHTS = UUID(542);
const WAY_GF_HRV = UUID(543);
const WAY_1F_SOCKETS = UUID(544);
const WAY_1F_SHUTTER = UUID(545);
const WAY_1F_LED = UUID(546);
const WAY_GF_ABANDONED = UUID(547);
const RISER_LV_GF_1F = UUID(560);
const RISER_ELV_GF_1F = UUID(561);

function createVillaRules(): RulesParameters {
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

function build2StoreyVillaSolveInput(
  rules: RulesParameters,
  catalog: ReturnType<typeof loadCyprusSeedCatalogFromFile>,
  includeStudyExtension = false,
): {
  readonly solveInput: SolveInput;
  readonly placedAssemblies: readonly PlacedPointAssemblyInput[];
} {
  const claims: ResourceClaim[] = [
    // 1. GF Kitchen radial sockets (20A, 2.5 mm2) via main perforated tray
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(601),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(601),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(601),
      from_node_id: NODE_DB_GF,
      to_node_id: NODE_KITCHEN_SOCKETS,
      via_node_ids: [],
      category: 'POWER_230V',
      cable_class: 'LV_POWER',
      conductors: [
        { role: 'PERM_LIVE', tag_code: 'L-GF-S1', csa_x10: 25, db_way_id: WAY_GF_SOCKETS },
        { role: 'NEUTRAL', tag_code: 'N-GF-S1', csa_x10: 25, db_way_id: WAY_GF_SOCKETS },
        { role: 'CPC_EARTH', tag_code: 'E-GF-S1', csa_x10: 25, db_way_id: WAY_GF_SOCKETS },
      ],
      end_kinds: { from: 'DB', to: 'BOX' },
      load_kind: 'POWER',
      topology: 'RADIAL',
      design_current_ma: 15000,
      protective_rating_a: 20,
      ref_method_hint: 'B',
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: null,
    } satisfies CableRunClaim,

    // 2. GF Living room lighting switch post -> client-supplied dining pendant
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'LIGHTING_SWITCHES',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(602),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'LIGHTING_SWITCHES',
      owner_entity_id: UUID(602),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(602),
      from_node_id: NODE_DB_GF,
      to_node_id: NODE_DINING_PENDANT,
      via_node_ids: [NODE_LIVING_SHELLY_SW],
      category: 'POWER_230V',
      cable_class: 'LV_POWER',
      conductors: [
        { role: 'PERM_LIVE', tag_code: 'L-GF-L1', csa_x10: 15, db_way_id: WAY_GF_LIGHTS },
        { role: 'SWITCHED_LIVE', tag_code: 'SL-GF-L1', csa_x10: 15, db_way_id: WAY_GF_LIGHTS },
        { role: 'PUSH_SIGNAL', tag_code: 'PB-GF-L1', csa_x10: 15, db_way_id: WAY_GF_LIGHTS },
        { role: 'NEUTRAL', tag_code: 'N-GF-L1', csa_x10: 15, db_way_id: WAY_GF_LIGHTS },
        { role: 'CPC_EARTH', tag_code: 'E-GF-L1', csa_x10: 15, db_way_id: WAY_GF_LIGHTS },
      ],
      end_kinds: { from: 'DB', to: 'FIXTURE' },
      load_kind: 'LIGHTING',
      topology: 'RADIAL',
      design_current_ma: 4000,
      protective_rating_a: 10,
      ref_method_hint: 'B',
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: null,
    } satisfies CableRunClaim,

    // 3. Embedded Shelly Plus 1PM in GF living switch post -> requires +10 mm EXT_RING_10MM
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SMART_RELAYS_SHELLY',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: NODE_LIVING_SHELLY_SW,
        ordinal: 0,
      }),
      claim_kind: 'BOX_VOLUME_CLAIM',
      tab: 'SMART_RELAYS_SHELLY',
      owner_entity_id: NODE_LIVING_SHELLY_SW,
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      box_id: NODE_LIVING_SHELLY_SW,
      gangs: 1,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms: [{ mechanism_key: 'PUSH_NO', volume_mm3: BOX_COMPONENT_VOLUMES_MM3.PUSH_MECHANISM }],
      devices: [],
      conductors: [{ csa_x10: 15, count: 5 }],
      transit_wago_count: 2,
      embedded_smart_module: 'SHELLY_PLUS_1PM',
      has_dimmer_mechanism: false,
      entries_required: 2,
      wall_type: 'MASONRY',
      z_top_mm: 1100,
    } satisfies BoxVolumeClaim,

    // 4. 1F Master bedroom sockets via inter-floor riser
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_1F,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(603),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(603),
      floor_id: FLOOR_1F,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(603),
      from_node_id: NODE_DB_GF,
      to_node_id: NODE_MASTER_SOCKETS_1F,
      via_node_ids: [],
      category: 'POWER_230V',
      cable_class: 'LV_POWER',
      conductors: [
        { role: 'PERM_LIVE', tag_code: 'L-1F-S1', csa_x10: 25, db_way_id: WAY_1F_SOCKETS },
        { role: 'NEUTRAL', tag_code: 'N-1F-S1', csa_x10: 25, db_way_id: WAY_1F_SOCKETS },
        { role: 'CPC_EARTH', tag_code: 'E-1F-S1', csa_x10: 25, db_way_id: WAY_1F_SOCKETS },
      ],
      end_kinds: { from: 'DB', to: 'BOX' },
      load_kind: 'POWER',
      topology: 'RADIAL',
      design_current_ma: 14000,
      protective_rating_a: 20,
      ref_method_hint: 'B',
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: RISER_LV_GF_1F,
      fan_group_id: null,
      dc: null,
    } satisfies CableRunClaim,

    // 5. DALI control bus sharing GF perforated tray with LV_POWER -> auto TRAY_DIVIDER_60_3M + SELV riser to 1F LED Driver
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_1F,
        tab: 'DALI_BUS',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(604),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'DALI_BUS',
      owner_entity_id: UUID(604),
      floor_id: FLOOR_1F,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(604),
      from_node_id: NODE_DB_GF,
      to_node_id: NODE_LED_DRV_1F,
      via_node_ids: [],
      category: 'DALI_BUS',
      cable_class: 'SELV_ELV',
      conductors: [{ role: 'BUS_PAIR', tag_code: 'DALI-L1', csa_x10: 15, db_way_id: null }],
      end_kinds: { from: 'DB', to: 'LED_CABINET' },
      load_kind: 'BUS',
      topology: 'BUS_LINE',
      design_current_ma: 0,
      protective_rating_a: 0,
      ref_method_hint: null,
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: RISER_ELV_GF_1F,
      fan_group_id: null,
      dc: null,
    } satisfies CableRunClaim,

    // 6. ABANDONED_IN_PLACE circuit on PULLED GF conduit -> RETAINED_DEAD_ISOLATED (must NOT leak into [CTR-01] conduit_pull_refs!)
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(605),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(605),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ABANDONED_IN_PLACE',
      run_id: UUID(605),
      from_node_id: NODE_DB_GF,
      to_node_id: NODE_ABANDONED_POINT_GF,
      via_node_ids: [],
      category: 'POWER_230V',
      cable_class: 'LV_POWER',
      conductors: [
        { role: 'PERM_LIVE', tag_code: 'DEAD-L99', csa_x10: 25, db_way_id: WAY_GF_ABANDONED },
        { role: 'NEUTRAL', tag_code: 'DEAD-N99', csa_x10: 25, db_way_id: WAY_GF_ABANDONED },
        { role: 'CPC_EARTH', tag_code: 'DEAD-E99', csa_x10: 25, db_way_id: WAY_GF_ABANDONED },
      ],
      end_kinds: { from: 'DB', to: 'BOX' },
      load_kind: 'POWER',
      topology: 'RADIAL',
      design_current_ma: 10000,
      protective_rating_a: 16,
      ref_method_hint: 'B',
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: null,
    } satisfies CableRunClaim,

    // 7. Two openings: 1x BUILDER_BWIC 160 mm for Wall HRV (0n drilling BOM cost, projected to [CTR-01].builder_work_items)
    //    and 1x DK_INHOUSE 25 mm masonry passage (billed in BOM!)
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: UUID(610),
        ordinal: 0,
      }),
      claim_kind: 'OPENING_CLAIM',
      tab: 'OPENINGS_BWIC',
      owner_entity_id: UUID(610),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      opening_id: UUID(610),
      kind: 'WALL_HRV',
      diameter_mm: 160,
      z_center_mm: 2350,
      executed_by: 'BUILDER_BWIC',
      host_material: 'MASONRY_BRICK',
      linked_node_id: NODE_HRV_UNIT,
    } satisfies OpeningClaim,
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: UUID(611),
        ordinal: 0,
      }),
      claim_kind: 'OPENING_CLAIM',
      tab: 'OPENINGS_BWIC',
      owner_entity_id: UUID(611),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      opening_id: UUID(611),
      kind: 'CONDUIT_PASSAGE',
      diameter_mm: 25,
      z_center_mm: 2600,
      executed_by: 'DK_INHOUSE',
      host_material: 'REINFORCED_CONCRETE',
      linked_node_id: null,
    } satisfies OpeningClaim,

    // 8. DB Circuit claims (3P_TPN load balancing + auto FCU_3A_SW isolator for Wall HRV)
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(620),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(620),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(620),
      donor_kind: 'DB_WAY',
      db_id: DB_VILLA_MAIN,
      db_way_id: WAY_GF_SOCKETS,
      donor_node_id: null,
      watts: 3200,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'SOCKET',
      local_isolator: null,
    } satisfies DbCircuitClaim,
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_1F,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(621),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(621),
      floor_id: FLOOR_1F,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(621),
      donor_kind: 'DB_WAY',
      db_id: DB_VILLA_MAIN,
      db_way_id: WAY_1F_SOCKETS,
      donor_node_id: null,
      watts: 3000,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'SOCKET',
      local_isolator: null,
    } satisfies DbCircuitClaim,
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'HVAC_BOILERS_UFH',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(622),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'HVAC_BOILERS_UFH',
      owner_entity_id: UUID(622),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(622),
      donor_kind: 'DB_WAY',
      db_id: DB_VILLA_MAIN,
      db_way_id: WAY_GF_HRV,
      donor_node_id: null,
      watts: 85,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'DEDICATED',
      local_isolator: {
        appliance_node_id: NODE_HRV_UNIT,
        appliance_kind: 'WALL_RECUPERATOR',
        ib_ma: 400,
        power_source: 'DEDICATED_DB_WAY',
        existing_isolator_node_id: null,
        exemption: 'NONE',
      },
    } satisfies DbCircuitClaim,
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'LIGHTING_SWITCHES',
        claimKind: 'DB_CIRCUIT_CLAIM',
        ownerEntityId: UUID(623),
        ordinal: 0,
      }),
      claim_kind: 'DB_CIRCUIT_CLAIM',
      tab: 'LIGHTING_SWITCHES',
      owner_entity_id: UUID(623),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      load_id: UUID(623),
      donor_kind: 'DB_WAY',
      db_id: DB_VILLA_MAIN,
      db_way_id: WAY_GF_LIGHTS,
      donor_node_id: null,
      watts: 900,
      diversity_bps: 10000,
      phase_hint: null,
      phase_locked: false,
      load_kind: 'LIGHTING',
      local_isolator: null,
    } satisfies DbCircuitClaim,

    // 9. DIN-mounted Shelly Plus 2PM + DALI PSU in main DB + DALI bus devices
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'BLINDS_SHUTTERS',
        claimKind: 'ENCLOSURE_DIN_CLAIM',
        ownerEntityId: UUID(630),
        ordinal: 0,
      }),
      claim_kind: 'ENCLOSURE_DIN_CLAIM',
      tab: 'BLINDS_SHUTTERS',
      owner_entity_id: UUID(630),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      enclosure_node_id: NODE_DB_GF,
      device_key: 'SHELLY_PLUS_2PM',
      din_modules_tenths: 10,
      dissipation_mw: 1400,
      voltage_band: 'BAND_II_LV',
    } satisfies EnclosureDinClaim,
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'DALI_BUS',
        claimKind: 'BUS_DEVICE_CLAIM',
        ownerEntityId: UUID(631),
        ordinal: 0,
      }),
      claim_kind: 'BUS_DEVICE_CLAIM',
      tab: 'DALI_BUS',
      owner_entity_id: UUID(631),
      floor_id: FLOOR_GF,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      device_id: UUID(631),
      bus_kind: 'DALI',
      node_id: NODE_DB_GF,
      device_role: 'PSU',
      segment_key: 'VILLA-DALI-1',
      bus_current_ma: 0,
      manual_address: null,
      psu_rating_ma: 250,
    } satisfies BusDeviceClaim,
    {
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_1F,
        tab: 'DALI_BUS',
        claimKind: 'BUS_DEVICE_CLAIM',
        ownerEntityId: UUID(632),
        ordinal: 0,
      }),
      claim_kind: 'BUS_DEVICE_CLAIM',
      tab: 'DALI_BUS',
      owner_entity_id: UUID(632),
      floor_id: FLOOR_1F,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      device_id: UUID(632),
      bus_kind: 'DALI',
      node_id: NODE_LED_DRV_1F,
      device_role: 'DRIVER',
      segment_key: 'VILLA-DALI-1',
      bus_current_ma: 2,
      manual_address: 1,
      psu_rating_ma: null,
    } satisfies BusDeviceClaim,
  ];

  const placedAssemblies: PlacedPointAssemblyInput[] = [
    {
      placementId: 'PL-GF-SOCKETS',
      assemblyCode: 'PA_SOCKET_BS1363_2G',
      qty: 6,
      floorId: FLOOR_GF,
    },
    {
      placementId: 'PL-GF-LIVING-SW',
      assemblyCode: 'PA_SWITCH_1G_1W',
      qty: 3,
      floorId: FLOOR_GF,
    },
    {
      placementId: 'PL-GF-DINING-PENDANT',
      assemblyCode: 'PA_CLIENT_PENDANT_LIGHT',
      qty: 2,
      floorId: FLOOR_GF,
    },
    {
      placementId: 'PL-1F-MASTER-SOCKETS',
      assemblyCode: 'PA_SOCKET_BS1363_2G',
      qty: 4,
      floorId: FLOOR_1F,
    },
    {
      placementId: 'PL-1F-LED-DRV',
      assemblyCode: 'PA_LED_DRIVER_24V_100W_DALI',
      qty: 1,
      floorId: FLOOR_1F,
    },
  ];

  if (includeStudyExtension) {
    claims.push({
      schema_version: 1,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_1F,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: UUID(699),
        ordinal: 0,
      }),
      claim_kind: 'CABLE_RUN_CLAIM',
      tab: 'SOCKETS_DEDICATED_POWER',
      owner_entity_id: UUID(699),
      floor_id: FLOOR_1F,
      ordinal: 0,
      cancellation_status: 'ACTIVE',
      run_id: UUID(699),
      from_node_id: NODE_RISER_1F,
      to_node_id: NODE_EXTRA_STUDY_1F,
      via_node_ids: [],
      category: 'POWER_230V',
      cable_class: 'LV_POWER',
      conductors: [
        { role: 'PERM_LIVE', tag_code: 'L-1F-S2', csa_x10: 25, db_way_id: WAY_1F_SOCKETS },
        { role: 'NEUTRAL', tag_code: 'N-1F-S2', csa_x10: 25, db_way_id: WAY_1F_SOCKETS },
        { role: 'CPC_EARTH', tag_code: 'E-1F-S2', csa_x10: 25, db_way_id: WAY_1F_SOCKETS },
      ],
      end_kinds: { from: 'BOX', to: 'BOX' },
      load_kind: 'POWER',
      topology: 'RADIAL',
      design_current_ma: 8000,
      protective_rating_a: 20,
      ref_method_hint: 'B',
      layer_hint: null,
      external_tail_mm: 0,
      riser_id: null,
      fan_group_id: null,
      dc: null,
    } satisfies CableRunClaim);

    placedAssemblies.push({
      placementId: 'PL-1F-STUDY-SOCKETS',
      assemblyCode: 'PA_SOCKET_BS1363_2G',
      qty: 3,
      floorId: FLOOR_1F,
    });
  }

  const solveInput: SolveInput = {
    projectId: PROJECT_ID,
    rulesVersionId: RULES_V1_ID,
    rules,
    solverThresholds: { trayUnderutilizedBps: 0 },
    floors: [
      { id: FLOOR_GF, floorIndex: 0, name: 'GF', scalePxPerMeter: 100, ceilingHeightMm: 3200 },
      { id: FLOOR_1F, floorIndex: 1, name: '1F', scalePxPerMeter: 100, ceilingHeightMm: 3000 },
    ],
    planNodes: [
      { id: NODE_DB_GF, floorId: FLOOR_GF, kind: 'DB_ANCHOR' },
      { id: NODE_HRV_UNIT, floorId: FLOOR_GF, kind: 'WALL_RECUPERATOR' },
      { id: NODE_LIVING_SHELLY_SW, floorId: FLOOR_GF, kind: 'SWITCH_POST', zTopMm: 1100 },
      { id: NODE_MASTER_SHUTTER_1F, floorId: FLOOR_1F, kind: 'SHUTTER_MOTOR' },
    ],
    boards: [
      {
        id: DB_VILLA_MAIN,
        nodeId: NODE_DB_GF,
        floorId: FLOOR_GF,
        supplyType: '3P_TPN',
        dinModulesCapacity: 36,
        nicheConfirmed: true,
        ways: [
          { id: WAY_GF_SOCKETS, protectiveRatingA: 20 },
          { id: WAY_GF_LIGHTS, protectiveRatingA: 10 },
          { id: WAY_GF_HRV, protectiveRatingA: 6 },
          { id: WAY_1F_SOCKETS, protectiveRatingA: 20 },
          { id: WAY_1F_SHUTTER, protectiveRatingA: 10 },
          { id: WAY_1F_LED, protectiveRatingA: 10 },
          { id: WAY_GF_ABANDONED, protectiveRatingA: 16 },
        ],
      },
    ],
    catalog: catalog.catalog_items,
    containmentAssemblies: catalog.containment_assemblies,
    carriers: {
      trays: [
        {
          id: 'TRAY_GF_BACKBONE',
          floorId: FLOOR_GF,
          kind: 'CABLE_TRAY',
          containmentAssemblyCode: 'CA_TRAY_PERF_200X60',
          fromNodeId: NODE_TRAY_GF_START,
          toNodeId: NODE_TRAY_GF_END,
          lengthMm: 7500,
        },
      ],
      risers: [
        {
          id: RISER_LV_GF_1F,
          fromFloorId: FLOOR_GF,
          fromNodeId: NODE_RISER_GF,
          toFloorId: FLOOR_1F,
          toNodeId: NODE_RISER_1F,
          verticalLengthMm: 3500,
          cableClass: 'LV_POWER',
        },
        {
          id: RISER_ELV_GF_1F,
          fromFloorId: FLOOR_GF,
          fromNodeId: NODE_TRAY_GF_END,
          toFloorId: FLOOR_1F,
          toNodeId: NODE_LED_DRV_1F,
          verticalLengthMm: 3500,
          cableClass: 'SELV_ELV',
        },
      ],
      conduits: [
        {
          id: 'C_DB_TO_TRAY',
          floorId: FLOOR_GF,
          fromNodeId: NODE_DB_GF,
          toNodeId: NODE_TRAY_GF_START,
          layer: 'CEILING_BLUE',
          diameterMm: 25,
          lengthMm: 1500,
        },
        {
          id: 'C_DB_TO_TRAY_ELV',
          floorId: FLOOR_GF,
          fromNodeId: NODE_DB_GF,
          toNodeId: NODE_TRAY_GF_START,
          layer: 'CEILING_BLUE',
          diameterMm: 20,
          lengthMm: 1500,
        },
        {
          id: 'C_TRAY_TO_KITCHEN',
          floorId: FLOOR_GF,
          fromNodeId: NODE_TRAY_GF_END,
          toNodeId: NODE_KITCHEN_SOCKETS,
          layer: 'FLOOR_RED',
          diameterMm: 20,
          lengthMm: 4500,
        },
        {
          id: 'C_DB_TO_LIVING_SW',
          floorId: FLOOR_GF,
          fromNodeId: NODE_DB_GF,
          toNodeId: NODE_LIVING_SHELLY_SW,
          layer: 'FLOOR_RED',
          diameterMm: 20,
          lengthMm: 5000,
        },
        {
          id: 'C_LIVING_SW_TO_PENDANT',
          floorId: FLOOR_GF,
          fromNodeId: NODE_LIVING_SHELLY_SW,
          toNodeId: NODE_DINING_PENDANT,
          layer: 'CEILING_BLUE',
          diameterMm: 20,
          lengthMm: 3800,
        },
        {
          id: 'C_DB_TO_RISER_GF',
          floorId: FLOOR_GF,
          fromNodeId: NODE_DB_GF,
          toNodeId: NODE_RISER_GF,
          layer: 'CEILING_BLUE',
          diameterMm: 25,
          lengthMm: 2000,
        },
        {
          id: 'C_RISER_1F_TO_MASTER',
          floorId: FLOOR_1F,
          fromNodeId: NODE_RISER_1F,
          toNodeId: NODE_MASTER_SOCKETS_1F,
          layer: 'FLOOR_RED',
          diameterMm: 20,
          lengthMm: 6200,
        },
        {
          id: 'C_RISER_1F_TO_STUDY',
          floorId: FLOOR_1F,
          fromNodeId: NODE_RISER_1F,
          toNodeId: NODE_EXTRA_STUDY_1F,
          layer: 'FLOOR_RED',
          diameterMm: 20,
          lengthMm: 4800,
        },
        {
          id: 'C_ABANDONED_PULLED_GF',
          floorId: FLOOR_GF,
          fromNodeId: NODE_DB_GF,
          toNodeId: NODE_ABANDONED_POINT_GF,
          layer: 'FLOOR_RED',
          diameterMm: 20,
          lengthMm: 4000,
          pullStatus: 'PULLED',
        },
      ],
    },
    claims,
  };

  return { solveInput, placedAssemblies };
}

describe('Domain 6 compileBom, Block A Overrides & [CTR-01..03] Snapshot Emitters ([INV-01], [INV-03], [INV-04], [INV-08])', () => {
  const catalog = loadCyprusSeedCatalogFromFile(SEED_JSON_PATH);
  const rules = createVillaRules();

  it('executes 2-Storey Cyprus Villa (GF + 1F) end-to-end: Pass 1 -> Pass 2 -> compileBom -> [CTR-01..03] -> Node 3 0+7 Pockets with 0n cent drift', () => {
    const { solveInput, placedAssemblies } = build2StoreyVillaSolveInput(rules, catalog);
    const solveResult = solveProjectGraph(solveInput);
    expect(solveResult.alerts.filter((a) => a.blocking)).toEqual([]);
    expect(solveResult.status).toBe('WARN');

    const compiled = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult,
      catalog,
      rules,
      placedAssemblies,
      extraCatalogItems: [
        { skuCode: 'DB_SHELL_TPN_12W', qty: 1, floorId: FLOOR_GF },
        { skuCode: 'RCBO_1P_B20_30MA_A', qty: 6, floorId: FLOOR_GF },
        { skuCode: 'DALI_PSU_250MA_DIN', qty: 1, floorId: FLOOR_GF },
        { skuCode: 'TEST_LABELS_EAC_SET', qty: 1 },
        { skuCode: 'LABOR_DEAD_LIVE_TEST_CIRCUIT', qty: 6 },
        { skuCode: 'ENG_ETEK_EAC_DOSSIER_SIGN', qty: 1 },
      ],
      directorDiscount: {
        amountCents: 12500n,
        reason: 'Repeat Limassol villa developer commercial package discount',
        actorRole: 'DIRECTOR',
      },
    });

    expect(compiled.canFreezeAndApprove).toBe(true);
    expect(compiled.alerts.filter((a) => a.blocking)).toEqual([]);
    expect(compiled.totals.totalModularGangs).toBe(13); // 6 + 4 twin sockets + 3 switches = 13
    expect(compiled.totals.graphExpectedRoughinCents).toBeGreaterThan(0n);
    expect(compiled.totals.estimationFeeCents).toBe(35000n);

    // 1. Validate [CTR-01], [CTR-02], [CTR-03] envelopes
    expect(compiled.ctr01Envelope).not.toBeNull();
    expect(compiled.ctr02Envelope).not.toBeNull();
    expect(compiled.ctr03Envelope).not.toBeNull();
    expect(() => TaskProjectionSnapshotEnvelopeSchema.parse(compiled.ctr01Envelope)).not.toThrow();
    expect(() =>
      BudgetAllocationSnapshotEnvelopeSchema.parse(compiled.ctr02Envelope),
    ).not.toThrow();
    expect(() => BillingSnapshotEnvelopeSchema.parse(compiled.ctr03Envelope)).not.toThrow();

    // 2. [CTR-02] -> Node 3 buildProjectBudgetFromSnapshot exact 0n cent conservation
    const budget = buildProjectBudgetFromSnapshot(compiled.ctr02BudgetAllocation!, rules);
    expect(budget.blocksQuoteFreeze).toBe(false);
    expect(budget.netRevenueCents).toBe(compiled.totals.totalCents);
    expect(sumPocketVector(budget.pockets)).toBe(compiled.totals.totalCents);
    expect(budget.discountCents).toBe(12500n);

    // 3. [CTR-02].graph_expected_roughin_cents plugs cleanly into Node 4 rough-in basket benchmark
    const roughinCheck = evaluateRoughinBasketBenchmark({
      projectId: PROJECT_ID,
      actualSparkreceiptRoughinCents: compiled.totals.graphExpectedRoughinCents,
      graphExpectedRoughinCents: compiled.totals.graphExpectedRoughinCents,
      rules,
    });
    expect(roughinCheck.roughinBasketRatioBps).toBe(10000);
    expect(roughinCheck.isDriftAlert).toBe(false);

    // 4. [CTR-01] & stripCompiledQuoteForEngineering contain strictly 0 *_cents fields ([INV-04])
    expect(findZeroCentsViolations(compiled.ctr01TaskProjection)).toEqual([]);
    expect(findZeroCentsViolations(compiled.ctr01Envelope)).toEqual([]);
    const engView = stripCompiledQuoteForEngineering(compiled);
    expect(findZeroCentsViolations(engView)).toEqual([]);
    expect(engView.totalModularGangs).toBe(13);

    // 5. [CTR-01] STAGE_3_CABLING conduit_pull_refs exclude ABANDONED_IN_PLACE (DEAD-L99/N99/E99) wires!
    const cablingTasks = compiled.ctr01TaskProjection!.tasks.filter(
      (t) => t.stage === 'STAGE_3_CABLING',
    );
    expect(cablingTasks.length).toBeGreaterThan(0);
    for (const ct of cablingTasks) {
      expect(ct.conduit_pull_refs.length).toBeGreaterThan(0);
      expect(ct.conduit_pull_refs.some((ref) => ref.includes('DEAD-'))).toBe(false);
    }

    // 6. BUILDER_BWIC opening is in builder_work_items with 0n drilling cost; DK_INHOUSE opening is billed
    expect(compiled.ctr01TaskProjection!.builder_work_items).toEqual([
      {
        opening_id: UUID(610),
        diameter_mm: 160,
        z_center_m: 2350,
        status: 'PENDING_BUILDER_HOLE_READY',
      },
    ]);
    const drillLaborLine = compiled.lines.find(
      (l) => l.skuCode === 'LABOR_DRILL_DK_INHOUSE_LE32',
    );
    expect(drillLaborLine?.qty).toBe(1);

    // 7. [CTR-03] 40/40/20 milestones + estimation_fee_line sum strictly to totalCents
    const [ms1, ms2, ms3] = compiled.totals.milestoneAmountsCents;
    const feeAmt = compiled.ctr03Billing!.estimation_fee_line!.amount_cents;
    expect(ms1 + ms2 + ms3 + feeAmt).toBe(compiled.totals.totalCents);

    let invoiceLinesNet = 0n;
    for (const il of compiled.ctr03Billing!.invoice_lines) {
      invoiceLinesNet += il.unit_price_cents * BigInt(il.qty);
    }
    expect(invoiceLinesNet + feeAmt).toBe(compiled.totals.totalCents);
  });

  it('preserves Block A Project Overrides (ESTIMATOR price/norm, DIRECTOR cost) and manual lines across all 3 cost_class values upon graph re-solve', () => {
    const baseVilla = build2StoreyVillaSolveInput(rules, catalog, false);
    const solve1 = solveProjectGraph(baseVilla.solveInput);

    const priceAndNormOverrides = [
      {
        overrideTargetKey: 'LINE:PA_SOCKET_BS1363_2G__LABOR__STAGE_1_BOXES',
        overrideUnitPriceCents: 4100n,
        overrideNormMinutesTenths: 340,
        reason: 'Hard limestone wall chasing on villa perimeter',
        overriddenBy: 'EMP-ESTIMATOR-1',
      },
      {
        overrideTargetKey: 'LINE:MECH_SOCKET_BS1363_2G',
        overrideUnitPriceCents: 1890n,
        reason: 'Brushed bronze faceplate finish selection',
        overriddenBy: 'EMP-ESTIMATOR-1',
      },
    ];
    const costOverrides = [
      {
        overrideTargetKey: 'LINE:MECH_SOCKET_BS1363_2G',
        overrideMaterialPurchaseCents: 1180n,
        reason: 'Confirmed supplier bronze finish net trade cost',
        overriddenBy: 'EMP-DIRECTOR-1',
      },
    ];
    const manualLines = [
      {
        manualKey: 'MAN-MAT-BRASS-GLANDS',
        skuCode: 'MAN_BRASS_GLAND_SET',
        description: 'Custom marine-grade brass cable glands for pool plant room',
        costClass: 'MATERIAL_SUPPLY' as const,
        stage: 'STAGE_2_CONTAINMENT' as const,
        qty: 4,
        unitPriceCents: 1500n,
        unitMaterialPurchaseCents: 900n,
        reason: 'Bespoke marine-grade brass glands requested for salt-air pool room',
      },
      {
        manualKey: 'MAN-LAB-ATRIUM-SCAFFOLD',
        skuCode: 'MAN_ATRIUM_PENDANT_RIG',
        description: 'High-ceiling 2-man atrium pendant alignment & rigging',
        costClass: 'FIELD_LABOR' as const,
        stage: 'STAGE_5_SECOND_FIX' as const,
        qty: 1,
        unitPriceCents: 14000n,
        unitNormMinutesTenths: 900,
        gangsCount: 0,
        reason: 'Double-height 6.2m atrium rigging from mobile scaffold tower',
      },
      {
        manualKey: 'MAN-ENG-BMS-MODBUS',
        skuCode: 'MAN_BMS_MODBUS_MAP',
        description: 'Custom VRV Modbus register map integration sheet',
        costClass: 'ENGINEERING_SERVICE' as const,
        stage: null,
        qty: 1,
        unitPriceCents: 22000n,
        reason: 'Custom Daikin VRV Modbus gateway register schedule requested by MEP',
      },
    ];

    const compiledBefore = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solve1,
      catalog,
      rules,
      placedAssemblies: baseVilla.placedAssemblies,
      priceAndNormOverrides,
      costOverrides,
      manualLines,
    });
    expect(compiledBefore.canFreezeAndApprove).toBe(true);
    const socketMatBefore = compiledBefore.lines.find(
      (l) => l.skuCode === 'MECH_SOCKET_BS1363_2G',
    )!;
    expect(socketMatBefore.qty).toBe(10); // 6 GF + 4 1F
    expect(socketMatBefore.isPriceOverridden).toBe(true);
    expect(socketMatBefore.isCostOverridden).toBe(true);
    expect(socketMatBefore.unitPriceCents).toBe(1890n);
    expect(socketMatBefore.unitMaterialPurchaseCents).toBe(1180n);

    // Add a new 1F Study circuit + 3 twin sockets on the floor plan and re-run Pass 2 + compileBom!
    const extendedVilla = build2StoreyVillaSolveInput(rules, catalog, true);
    const solve2 = solveProjectGraph(extendedVilla.solveInput);
    expect(solve2.outputHash).not.toBe(solve1.outputHash);

    const compiledAfter = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solve2,
      catalog,
      rules,
      placedAssemblies: extendedVilla.placedAssemblies,
      priceAndNormOverrides,
      costOverrides,
      manualLines,
    });

    expect(compiledAfter.canFreezeAndApprove).toBe(true);
    const socketMatAfter = compiledAfter.lines.find(
      (l) => l.skuCode === 'MECH_SOCKET_BS1363_2G',
    )!;
    expect(socketMatAfter.qty).toBe(13); // Auto-updated 10 -> 13!
    expect(socketMatAfter.isPriceOverridden).toBe(true);
    expect(socketMatAfter.isCostOverridden).toBe(true);
    expect(socketMatAfter.unitPriceCents).toBe(1890n);
    expect(socketMatAfter.lineTotalCents).toBe(1890n * 13n);
    expect(socketMatAfter.unitMaterialPurchaseCents).toBe(1180n);
    expect(socketMatAfter.lineMaterialPurchaseCents).toBe(1180n * 13n);

    const socketLabAfter = compiledAfter.lines.find(
      (l) => l.skuCode === 'PA_SOCKET_BS1363_2G__LABOR__STAGE_1_BOXES',
    )!;
    expect(socketLabAfter.qty).toBe(13);
    expect(socketLabAfter.isPriceOverridden).toBe(true);
    expect(socketLabAfter.isNormOverridden).toBe(true);
    expect(socketLabAfter.unitPriceCents).toBe(4100n);
    expect(socketLabAfter.unitNormMinutesTenths).toBe(340);
    expect(socketLabAfter.lineNormMinutesTenths).toBe(340 * 13);

    // All 3 manual lines across MATERIAL_SUPPLY, FIELD_LABOR, ENGINEERING_SERVICE survive untouched
    const survivingManuals = compiledAfter.lines.filter((l) => l.isManual);
    expect(survivingManuals).toHaveLength(3);
    expect(new Set(survivingManuals.map((m) => m.costClass))).toEqual(
      new Set(['MATERIAL_SUPPLY', 'FIELD_LABOR', 'ENGINEERING_SERVICE']),
    );
    expect(sumPocketVector(compiledAfter.projectBudget!.pockets)).toBe(
      compiledAfter.totals.totalCents,
    );
  });

  it('enforces quote blocking gates (ESTIMATION_FEE_MISSING, solver BLOCKED, NEGATIVE_LINE_CONTRIBUTION, fee discount prohibition) and CLIENT_SUPPLIED material zeroing', () => {
    const { solveInput, placedAssemblies } = build2StoreyVillaSolveInput(rules, catalog);
    const solveOk = solveProjectGraph(solveInput);

    // 1. Missing ESTIMATION_FEE_SKU blocks [CTR-01..03]
    const missingFee = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solveOk,
      catalog,
      rules,
      placedAssemblies,
      includeEstimationFee: false,
    });
    expect(missingFee.canFreezeAndApprove).toBe(false);
    expect(missingFee.alerts.some((a) => a.alert_key === 'ESTIMATION_FEE_MISSING')).toBe(true);
    expect(missingFee.ctr01TaskProjection).toBeNull();
    expect(missingFee.ctr02BudgetAllocation).toBeNull();
    expect(missingFee.ctr03Billing).toBeNull();

    // 2. Solver BLOCKED blocks [CTR-01..03]
    const solveBlocked = solveProjectGraph({
      ...solveInput,
      carriers: { conduits: [] }, // Breaks routing -> ROUTE_NOT_FOUND -> BLOCKED
    });
    expect(solveBlocked.status).toBe('BLOCKED');
    const blockedCompile = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solveBlocked,
      catalog,
      rules,
    });
    expect(blockedCompile.canFreezeAndApprove).toBe(false);
    expect(blockedCompile.alerts.some((a) => a.alert_key === 'QUOTE_FREEZE_BLOCKED')).toBe(true);
    expect(blockedCompile.ctr02BudgetAllocation).toBeNull();

    // 3. Uncovered NEGATIVE_LINE_CONTRIBUTION blocks freeze; explicit DIRECTOR override unblocks
    const underpriced = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solveOk,
      catalog,
      rules,
      placedAssemblies,
      priceAndNormOverrides: [
        {
          overrideTargetKey: 'LINE:LABOR_CABLE_PULL_CIRCUIT',
          overrideUnitPriceCents: 200n, // Below mandatory P1..P5 labor pockets!
          reason: 'Accidental underpricing test',
        },
      ],
    });
    expect(underpriced.canFreezeAndApprove).toBe(false);
    expect(
      underpriced.alerts.some(
        (a) => a.alert_key === 'NEGATIVE_LINE_CONTRIBUTION' && a.severity === 'HARD_BLOCK',
      ),
    ).toBe(true);
    expect(underpriced.ctr02BudgetAllocation).toBeNull();

    const directorApprovedLossLeader = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solveOk,
      catalog,
      rules,
      placedAssemblies,
      priceAndNormOverrides: [
        {
          overrideTargetKey: 'LINE:LABOR_CABLE_PULL_CIRCUIT',
          overrideUnitPriceCents: 200n,
          reason: 'Approved strategic promo line',
        },
      ],
      negativeContributionOverrides: {
        'LINE:LABOR_CABLE_PULL_CIRCUIT': {
          approvedByDirector: true,
          reason: 'Director approved promotional pulling tariff covered by total project margin',
        },
      },
    });
    expect(directorApprovedLossLeader.canFreezeAndApprove).toBe(true);
    expect(directorApprovedLossLeader.ctr02BudgetAllocation).not.toBeNull();

    // 4. Attempting to deduct ESTIMATION_FEE_SKU via discount is strictly blocked
    const illegalFeeDiscount = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solveOk,
      catalog,
      rules,
      placedAssemblies,
      directorDiscount: {
        amountCents: 5000n,
        reason: 'Attempt to waive estimation fee on signing',
        actorRole: 'DIRECTOR',
        deductEstimationFee: true,
        targetSkuCode: 'ESTIMATION_FEE_SKU',
      },
    });
    expect(illegalFeeDiscount.canFreezeAndApprove).toBe(false);
    expect(
      illegalFeeDiscount.alerts.some((a) => a.alert_key === 'ESTIMATION_FEE_DEDUCTION_FORBIDDEN'),
    ).toBe(true);
    expect(
      illegalFeeDiscount.alerts.some((a) => a.alert_key === 'ADJUSTMENT_ON_FEE_FORBIDDEN'),
    ).toBe(true);

    // 5. CLIENT_SUPPLIED zeroes material price & P0 while keeping full installation FIELD_LABOR norm
    const clientSuppliedSockets = compileQuoteBomAndSnapshots({
      organizationId: UUID(999),
      projectId: PROJECT_ID,
      quoteVersionId: QUOTE_V1_ID,
      customerId: CUSTOMER_ID,
      solveResult: solveOk,
      catalog,
      rules,
      placedAssemblies,
      clientSuppliedSkus: ['MECH_SOCKET_BS1363_2G'],
    });
    expect(clientSuppliedSockets.canFreezeAndApprove).toBe(true);
    const csMatLine = clientSuppliedSockets.lines.find(
      (l) => l.skuCode === 'MECH_SOCKET_BS1363_2G',
    )!;
    expect(csMatLine.clientSupplied).toBe(true);
    expect(csMatLine.unitPriceCents).toBe(0n);
    expect(csMatLine.lineTotalCents).toBe(0n);
    expect(csMatLine.lineMaterialPurchaseCents).toBe(0n);
    expect(csMatLine.warrantyClauseKey).not.toBeNull();
    expect(clientSuppliedSockets.warrantyDemarcationClauses.length).toBeGreaterThanOrEqual(1);

    const csMatPocket = clientSuppliedSockets.linePocketAllocations.find(
      (a) => a.lineId === csMatLine.lineId,
    )!;
    expect(csMatPocket.pockets.P0_MATERIALS).toBe(0n);

    const socketSecondFixLabor = clientSuppliedSockets.lines.find(
      (l) => l.skuCode === 'PA_SOCKET_BS1363_2G__LABOR__STAGE_5_SECOND_FIX',
    )!;
    expect(socketSecondFixLabor.lineNormMinutesTenths).toBe(150 * 10);
    expect(socketSecondFixLabor.lineTotalCents).toBeGreaterThan(0n);
  });
});
