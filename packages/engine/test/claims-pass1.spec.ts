// @invariant [INV-01], [INV-03], [INV-04], [INV-07]
// @contract [CTR-01]
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canonicalJson } from '@dos-cgm/snapshots';
import {
  CLAIM_ID_REGEX,
  ResourceClaimSchema,
  computeClaimHash,
  computeClaimId,
  validateAndSortClaimsPass1,
  type BoxVolumeClaim,
  type BusDeviceClaim,
  type CableRunClaim,
  type DbCircuitClaim,
  type EnclosureDinClaim,
  type OpeningClaim,
  type ResourceClaim,
} from '@dos-cgm/engine';

const PROJECT_ID = '018f1000-0000-7000-8000-000000000001';
const FLOOR_B1 = '018f1000-0000-7000-8000-0000000000b1';
const FLOOR_GF = '018f1000-0000-7000-8000-000000000000';
const FLOOR_1F = '018f1000-0000-7000-8000-00000000001f';

const OWNER_A = '018f1000-0000-7000-8000-0000000000aa';
const OWNER_B = '018f1000-0000-7000-8000-0000000000bb';
const DB_ID = '018f1000-0000-7000-8000-0000000000db';
const WAY_ID = '018f1000-0000-7000-8000-0000000000c1';
const NODE_FROM = '018f1000-0000-7000-8000-0000000000f1';
const NODE_TO = '018f1000-0000-7000-8000-0000000000f2';

const FLOOR_INDEX_MAP = new Map<string, number>([
  [FLOOR_B1, -1],
  [FLOOR_GF, 0],
  [FLOOR_1F, 1],
]);

function buildSampleClaimsSet(): ResourceClaim[] {
  const boxClaim: BoxVolumeClaim = {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'LIGHTING_SWITCHES',
      claimKind: 'BOX_VOLUME_CLAIM',
      ownerEntityId: OWNER_A,
      ordinal: 0,
    }),
    claim_kind: 'BOX_VOLUME_CLAIM',
    tab: 'LIGHTING_SWITCHES',
    owner_entity_id: OWNER_A,
    floor_id: FLOOR_GF,
    ordinal: 0,
    cancellation_status: 'ACTIVE',
    box_id: OWNER_A,
    gangs: 2,
    base_shell_mm: 38,
    modular_insert_mm: 10,
    mechanisms: [{ mechanism_key: '2W', volume_mm3: 25000 }],
    devices: [],
    conductors: [{ csa_x10: 15, count: 5 }],
    transit_wago_count: 1,
    embedded_smart_module: 'SHELLY_PLUS_1PM',
    has_dimmer_mechanism: false,
    entries_required: 2,
    wall_type: 'MASONRY',
    z_top_mm: 1100,
  };

  const boxBasementClaim: BoxVolumeClaim = {
    ...boxClaim,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_B1,
      tab: 'SOCKETS_DEDICATED_POWER',
      claimKind: 'BOX_VOLUME_CLAIM',
      ownerEntityId: OWNER_B,
      ordinal: 0,
    }),
    tab: 'SOCKETS_DEDICATED_POWER',
    owner_entity_id: OWNER_B,
    floor_id: FLOOR_B1,
    box_id: OWNER_B,
  };

  const openingClaim: OpeningClaim = {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'OPENINGS_BWIC',
      claimKind: 'OPENING_CLAIM',
      ownerEntityId: OWNER_A,
      ordinal: 0,
    }),
    claim_kind: 'OPENING_CLAIM',
    tab: 'OPENINGS_BWIC',
    owner_entity_id: OWNER_A,
    floor_id: FLOOR_GF,
    ordinal: 0,
    cancellation_status: 'ACTIVE',
    opening_id: OWNER_A,
    kind: 'CONDUIT_PASSAGE',
    diameter_mm: 32,
    z_center_mm: 2600,
    executed_by: 'DK_INHOUSE',
    host_material: 'REINFORCED_CONCRETE',
    linked_node_id: null,
  };

  const busClaim: BusDeviceClaim = {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_1F,
      tab: 'DALI_BUS',
      claimKind: 'BUS_DEVICE_CLAIM',
      ownerEntityId: OWNER_A,
      ordinal: 0,
    }),
    claim_kind: 'BUS_DEVICE_CLAIM',
    tab: 'DALI_BUS',
    owner_entity_id: OWNER_A,
    floor_id: FLOOR_1F,
    ordinal: 0,
    cancellation_status: 'ACTIVE',
    device_id: OWNER_A,
    bus_kind: 'DALI',
    node_id: NODE_TO,
    device_role: 'DRIVER',
    segment_key: 'DALI-1F-A',
    bus_current_ma: 2,
    manual_address: 12,
    psu_rating_ma: null,
  };

  const dinClaim: EnclosureDinClaim = {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'DB_BOARDS_ETEK_EAC',
      claimKind: 'ENCLOSURE_DIN_CLAIM',
      ownerEntityId: DB_ID,
      ordinal: 0,
    }),
    claim_kind: 'ENCLOSURE_DIN_CLAIM',
    tab: 'DB_BOARDS_ETEK_EAC',
    owner_entity_id: DB_ID,
    floor_id: FLOOR_GF,
    ordinal: 0,
    cancellation_status: 'ACTIVE',
    enclosure_node_id: DB_ID,
    device_key: 'RCBO_1P_B20_30MA_A',
    din_modules_tenths: 10,
    dissipation_mw: 2200,
    voltage_band: 'BAND_II_LV',
  };

  const dbCircuitClaim: DbCircuitClaim = {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'HVAC_BOILERS_UFH',
      claimKind: 'DB_CIRCUIT_CLAIM',
      ownerEntityId: OWNER_B,
      ordinal: 0,
    }),
    claim_kind: 'DB_CIRCUIT_CLAIM',
    tab: 'HVAC_BOILERS_UFH',
    owner_entity_id: OWNER_B,
    floor_id: FLOOR_GF,
    ordinal: 0,
    cancellation_status: 'ACTIVE',
    load_id: OWNER_B,
    donor_kind: 'DB_WAY',
    db_id: DB_ID,
    db_way_id: WAY_ID,
    donor_node_id: null,
    watts: 3000,
    diversity_bps: 10000,
    phase_hint: 'L1',
    phase_locked: false,
    load_kind: 'DEDICATED',
    local_isolator: {
      appliance_node_id: NODE_TO,
      appliance_kind: 'BOILER',
      ib_ma: 13044,
      power_source: 'DEDICATED_DB_WAY',
      existing_isolator_node_id: null,
      exemption: 'NONE',
    },
  };

  const cableRunClaim: CableRunClaim = {
    schema_version: 1,
    claim_id: computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'SOCKETS_DEDICATED_POWER',
      claimKind: 'CABLE_RUN_CLAIM',
      ownerEntityId: OWNER_A,
      ordinal: 1,
    }),
    claim_kind: 'CABLE_RUN_CLAIM',
    tab: 'SOCKETS_DEDICATED_POWER',
    owner_entity_id: OWNER_A,
    floor_id: FLOOR_GF,
    ordinal: 1,
    cancellation_status: 'ACTIVE',
    run_id: OWNER_A,
    from_node_id: NODE_FROM,
    to_node_id: NODE_TO,
    via_node_ids: [],
    category: 'POWER_230V',
    cable_class: 'LV_POWER',
    conductors: [
      { role: 'PERM_LIVE', tag_code: 'L-04', csa_x10: 25, db_way_id: WAY_ID },
      { role: 'NEUTRAL', tag_code: 'N-04', csa_x10: 25, db_way_id: WAY_ID },
      { role: 'CPC_EARTH', tag_code: 'E', csa_x10: 25, db_way_id: WAY_ID },
    ],
    end_kinds: { from: 'DB', to: 'BOX' },
    load_kind: 'POWER',
    topology: 'RADIAL',
    design_current_ma: 20000,
    protective_rating_a: 20,
    ref_method_hint: 'C',
    layer_hint: 'FLOOR_RED',
    external_tail_mm: 0,
    riser_id: null,
    fan_group_id: null,
    dc: null,
  };

  return [
    cableRunClaim,
    dbCircuitClaim,
    dinClaim,
    busClaim,
    openingClaim,
    boxClaim,
    boxBasementClaim,
  ];
}

describe('Pass 1 ResourceClaim Shared Graph Bus ([INV-07])', () => {
  it('validates all 6 ResourceClaim schemas and deterministic Crockford Base32 claim_id & SHA-256 claim_hash', () => {
    const claims = buildSampleClaimsSet();
    expect(claims).toHaveLength(7);

    for (const c of claims) {
      expect(c.claim_id).toMatch(CLAIM_ID_REGEX);
      expect(c.claim_id.slice(4)).not.toMatch(/[ILOU]/);
      const parsed = ResourceClaimSchema.parse(c);
      expect(parsed).toEqual(c);
      expect(computeClaimHash(parsed)).toMatch(/^[0-9a-f]{64}$/);
    }

    // Re-computing with identical seed yields identical claim_id; changing ordinal changes claim_id
    const id1 = computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'LIGHTING_SWITCHES',
      claimKind: 'BOX_VOLUME_CLAIM',
      ownerEntityId: OWNER_A,
      ordinal: 0,
    });
    const id2 = computeClaimId({
      projectId: PROJECT_ID,
      floorId: FLOOR_GF,
      tab: 'LIGHTING_SWITCHES',
      claimKind: 'BOX_VOLUME_CLAIM',
      ownerEntityId: OWNER_A,
      ordinal: 1,
    });
    expect(id1).toBe(
      computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'LIGHTING_SWITCHES',
        claimKind: 'BOX_VOLUME_CLAIM',
        ownerEntityId: OWNER_A,
        ordinal: 0,
      }),
    );
    expect(id1).not.toBe(id2);
  });

  it('sorts Pass 1 claims into canonical total order and produces byte-identical list & claimsHash under any input permutation', () => {
    const sample = buildSampleClaimsSet();
    const baseline = validateAndSortClaimsPass1(sample, FLOOR_INDEX_MAP);

    expect(baseline.status).toBe('OK');
    expect(baseline.hasBlockingAlerts).toBe(false);
    expect(baseline.alerts).toEqual([]);
    expect(baseline.claimsHash).toMatch(/^[0-9a-f]{64}$/);

    // Order must follow claim_kind_rank (BOX=10 [-1 before 0], OPENING=20, BUS=30, DIN=40, DB_CIRCUIT=50, CABLE_RUN=60)
    expect(baseline.claims.map((c) => `${c.claim_kind}:${c.floor_id}`)).toEqual([
      `BOX_VOLUME_CLAIM:${FLOOR_B1}`,
      `BOX_VOLUME_CLAIM:${FLOOR_GF}`,
      `OPENING_CLAIM:${FLOOR_GF}`,
      `BUS_DEVICE_CLAIM:${FLOOR_1F}`,
      `ENCLOSURE_DIN_CLAIM:${FLOOR_GF}`,
      `DB_CIRCUIT_CLAIM:${FLOOR_GF}`,
      `CABLE_RUN_CLAIM:${FLOOR_GF}`,
    ]);

    const baselineCanonical = canonicalJson(baseline.claims);

    fc.assert(
      fc.property(fc.shuffledSubarray(sample, { minLength: sample.length, maxLength: sample.length }), (permuted) => {
        const res = validateAndSortClaimsPass1(permuted, FLOOR_INDEX_MAP);
        expect(res.claimsHash).toBe(baseline.claimsHash);
        expect(canonicalJson(res.claims)).toBe(baselineCanonical);
      }),
      { numRuns: 50 },
    );
  });

  it('emits structured blocking alerts for OPENING_DK_INHOUSE_OVER_32, OPENING_INHOUSE_WALL_NOT_MASONRY, CLAIM_DUPLICATE_ID & schema errors without throwing', () => {
    const sample = buildSampleClaimsSet();
    const validOpening = sample.find((c): c is OpeningClaim => c.claim_kind === 'OPENING_CLAIM')!;
    const validCableRun = sample.find((c): c is CableRunClaim => c.claim_kind === 'CABLE_RUN_CLAIM')!;

    // BUILDER_BWIC with 160 mm diameter in DRYWALL is allowed
    const builderLargeOpening: OpeningClaim = {
      ...validOpening,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: OWNER_B,
        ordinal: 0,
      }),
      owner_entity_id: OWNER_B,
      diameter_mm: 160,
      executed_by: 'BUILDER_BWIC',
      host_material: 'DRYWALL',
    };
    expect(validateAndSortClaimsPass1([builderLargeOpening], FLOOR_INDEX_MAP).status).toBe('OK');

    // 1) DK_INHOUSE with diameter_mm = 40 -> OPENING_DK_INHOUSE_OVER_32
    const over32Opening = {
      ...validOpening,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: OWNER_B,
        ordinal: 1,
      }),
      diameter_mm: 40,
      executed_by: 'DK_INHOUSE',
      host_material: 'MASONRY_BRICK',
    };

    // 2) DK_INHOUSE in DRYWALL -> OPENING_INHOUSE_WALL_NOT_MASONRY
    const drywallInhouseOpening = {
      ...validOpening,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'OPENINGS_BWIC',
        claimKind: 'OPENING_CLAIM',
        ownerEntityId: OWNER_B,
        ordinal: 2,
      }),
      diameter_mm: 25,
      executed_by: 'DK_INHOUSE',
      host_material: 'DRYWALL',
    };

    // 3) Duplicate claim_id -> CLAIM_DUPLICATE_ID
    const duplicateOpening = { ...validOpening };

    // 4) CableRunClaim with NEUTRAL missing db_way_id & mismatched category/cable_class -> CLAIM_SCHEMA_INVALID
    const invalidCableRun = {
      ...validCableRun,
      claim_id: computeClaimId({
        projectId: PROJECT_ID,
        floorId: FLOOR_GF,
        tab: 'SOCKETS_DEDICATED_POWER',
        claimKind: 'CABLE_RUN_CLAIM',
        ownerEntityId: OWNER_B,
        ordinal: 9,
      }),
      category: 'POWER_230V',
      cable_class: 'SELV_ELV',
      conductors: [{ role: 'NEUTRAL', tag_code: 'N-BORROWED', csa_x10: 25, db_way_id: null }],
    };

    // 5) Rogue *_cents field on Pass 1 bus -> CLAIM_SCHEMA_INVALID ([INV-04])
    const rogueCentsClaim = {
      ...validOpening,
      sneaky_price_cents: 5000,
    };

    const res = validateAndSortClaimsPass1(
      [
        validOpening,
        over32Opening,
        drywallInhouseOpening,
        duplicateOpening,
        invalidCableRun,
        rogueCentsClaim,
      ],
      FLOOR_INDEX_MAP,
    );

    expect(res.status).toBe('BLOCKED');
    expect(res.hasBlockingAlerts).toBe(true);

    const alertKeys = res.alerts.map((a) => a.alert_key);
    expect(alertKeys).toContain('OPENING_DK_INHOUSE_OVER_32');
    expect(alertKeys).toContain('OPENING_INHOUSE_WALL_NOT_MASONRY');
    expect(alertKeys).toContain('CLAIM_DUPLICATE_ID');
    expect(alertKeys).toContain('CLAIM_SCHEMA_INVALID');
    expect(res.claims).toHaveLength(1);
    expect(res.claims[0]?.claim_id).toBe(validOpening.claim_id);
  });
});
