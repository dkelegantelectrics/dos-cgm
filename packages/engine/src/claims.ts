// @invariant [INV-01], [INV-03], [INV-04], [INV-07]
// @contract [CTR-01]
import { z } from 'zod';
import {
  CancellationStatusSchema,
  canonicalJson,
  computeSnapshotPayloadHash,
  findZeroCentsViolations,
} from '@dos-cgm/snapshots';
import {
  assertSafeInt,
  encodeSha256CrockfordBase32_26,
  type CsaX10,
  type WireRole,
} from './cy_bs7671.js';

export const CLAIM_ID_REGEX = /^CLM-[0-9A-HJKMNP-TV-Z]{26}$/;

export const CLAIM_TAB_KEYS = [
  'FLOORS_SCALE',
  'INTER_FLOOR_RISERS',
  'OPENINGS_BWIC',
  'CABLE_TRAYS_TRUNKING',
  'DB_BOARDS_ETEK_EAC',
  'LIGHTING_SWITCHES',
  'LED_DRIVERS',
  'STAIRCASE_LIGHTING',
  'BLINDS_SHUTTERS',
  'SOCKETS_DEDICATED_POWER',
  'HVAC_BOILERS_UFH',
  'SMART_RELAYS_SHELLY',
  'DALI_BUS',
  'KNX_BUS',
  'HYBRID_LOCAL_ENCLOSURE',
  'IT_WIFI',
  'CCTV_ACCESS',
  'COAX_TV',
] as const;

export const ClaimTabKeySchema = z.enum(CLAIM_TAB_KEYS);
export const DomainTabKeySchema = ClaimTabKeySchema;
export type ClaimTabKey = z.infer<typeof ClaimTabKeySchema>;
export type DomainTabKey = ClaimTabKey;

export const RESOURCE_CLAIM_KINDS = [
  'BOX_VOLUME_CLAIM',
  'DB_CIRCUIT_CLAIM',
  'CABLE_RUN_CLAIM',
  'OPENING_CLAIM',
  'BUS_DEVICE_CLAIM',
  'ENCLOSURE_DIN_CLAIM',
] as const;

export const ResourceClaimKindSchema = z.enum(RESOURCE_CLAIM_KINDS);
export type ResourceClaimKind = z.infer<typeof ResourceClaimKindSchema>;

export const CLAIM_KIND_RANK: Readonly<Record<ResourceClaimKind, number>> = Object.freeze({
  BOX_VOLUME_CLAIM: 10,
  OPENING_CLAIM: 20,
  BUS_DEVICE_CLAIM: 30,
  ENCLOSURE_DIN_CLAIM: 40,
  DB_CIRCUIT_CLAIM: 50,
  CABLE_RUN_CLAIM: 60,
});

const TAB_RANK_MAP: ReadonlyMap<DomainTabKey, number> = new Map(
  CLAIM_TAB_KEYS.map((tab, index) => [tab, index]),
);

export function getTabRank(tab: DomainTabKey): number {
  const rank = TAB_RANK_MAP.get(tab);
  if (rank === undefined) {
    throw new RangeError(`UNKNOWN_DOMAIN_TAB:${String(tab)}`);
  }
  return rank;
}

export const CABLE_CLASSES = ['LV_POWER', 'SELV_ELV'] as const;
export const CableClassSchema = z.enum(CABLE_CLASSES);
export type CableClass = z.infer<typeof CableClassSchema>;

export const CONDUIT_CATEGORIES = [
  'POWER_230V',
  'LED_DC_LOW_VOLT',
  'ELV_DATA',
  'SELV_KNX',
  'DALI_BUS',
  'AC_PANEL_DEDICATED',
  'UFH_SENSOR',
] as const;
export const ConduitCategorySchema = z.enum(CONDUIT_CATEGORIES);
export type ConduitCategory = z.infer<typeof ConduitCategorySchema>;

export function expectedCableClassForCategory(category: ConduitCategory): CableClass {
  return category === 'POWER_230V' ? 'LV_POWER' : 'SELV_ELV';
}

export const WIRE_ROLES = [
  'PERM_LIVE',
  'NEUTRAL',
  'CPC_EARTH',
  'SWITCHED_LIVE',
  'STRAPPER_2W',
  'PUSH_SIGNAL',
  'MOTOR_DIR',
  'LED_DC_FEED',
  'BUS_PAIR',
] as const satisfies ReadonlyArray<WireRole>;

export const WireRoleSchema = z.enum(WIRE_ROLES);

export const CsaX10Schema: z.ZodType<CsaX10> = z.union([
  z.literal(10),
  z.literal(15),
  z.literal(25),
  z.literal(40),
  z.literal(60),
  z.literal(100),
  z.literal(160),
  z.literal(250),
  z.literal(350),
]);

const UuidSchema = z.string().uuid();
const SafeIntClaimSchema = z.number().int().safe();
const MmSchema = SafeIntClaimSchema.nonnegative();
const MaSchema = SafeIntClaimSchema.nonnegative();
const BpsClaimSchema = SafeIntClaimSchema.min(0).max(100000);

const ClaimBaseSchema = z.object({
  schema_version: z.literal(1),
  claim_id: z.string().regex(CLAIM_ID_REGEX),
  tab: DomainTabKeySchema,
  owner_entity_id: UuidSchema,
  floor_id: UuidSchema,
  ordinal: SafeIntClaimSchema.min(0),
  cancellation_status: CancellationStatusSchema.default('ACTIVE'),
});

// 1. BoxVolumeClaim (01 §11.3)
export const BoxVolumeClaimSchema = ClaimBaseSchema.extend({
  claim_kind: z.literal('BOX_VOLUME_CLAIM'),
  box_id: UuidSchema,
  gangs: SafeIntClaimSchema.min(1).max(6),
  base_shell_mm: z.literal(38),
  modular_insert_mm: z.literal(10),
  mechanisms: z.array(
    z.object({
      mechanism_key: z.string().trim().min(1),
      volume_mm3: SafeIntClaimSchema.positive(),
    }),
  ),
  devices: z.array(
    z.object({
      device_key: z.string().trim().min(1),
      volume_mm3: SafeIntClaimSchema.positive(),
    }),
  ),
  conductors: z.array(
    z.object({
      csa_x10: CsaX10Schema,
      count: SafeIntClaimSchema.positive(),
    }),
  ),
  transit_wago_count: SafeIntClaimSchema.min(0),
  embedded_smart_module: z
    .enum(['SHELLY_PLUS_2PM', 'SHELLY_PLUS_1PM', 'SHELLY_DIMMER_2'])
    .optional(),
  has_dimmer_mechanism: z.boolean(),
  entries_required: SafeIntClaimSchema.min(0),
  wall_type: z.enum(['MASONRY', 'DRYWALL']),
  z_top_mm: MmSchema,
});
export type BoxVolumeClaim = z.infer<typeof BoxVolumeClaimSchema>;

// 2. DbCircuitClaim (01 §11.3)
export const LocalIsolatorClaimSpecSchema = z.object({
  appliance_node_id: UuidSchema,
  appliance_kind: z.enum([
    'FIXED_APPLIANCE',
    'WALL_RECUPERATOR',
    'SHUTTER_MOTOR',
    'AC_INDOOR',
    'LED_PSU_PERMANENT',
    'KITCHEN_HOOD',
    'WC_EXTRACTOR_FAN',
    'BOILER',
    'COOKER',
  ]),
  ib_ma: MaSchema,
  power_source: z.enum(['DEDICATED_DB_WAY', 'LIGHT_LINE', 'SOCKET_GROUP']),
  existing_isolator_node_id: UuidSchema.nullable(),
  exemption: z.enum(['NONE', 'WC_FAN_PERM_LIVE_GANG']).default('NONE'),
});

export const DbCircuitClaimSchema = ClaimBaseSchema.extend({
  claim_kind: z.literal('DB_CIRCUIT_CLAIM'),
  load_id: UuidSchema,
  donor_kind: z.enum(['DB_WAY', 'NODE_DONOR']),
  db_id: UuidSchema,
  db_way_id: UuidSchema.nullable(),
  donor_node_id: UuidSchema.nullable(),
  watts: SafeIntClaimSchema.nonnegative(),
  diversity_bps: BpsClaimSchema.default(10000),
  phase_hint: z.enum(['L1', 'L2', 'L3', '3P']).nullable(),
  phase_locked: z.boolean().default(false),
  load_kind: z.enum(['LIGHTING', 'SOCKET', 'DEDICATED', 'MOTOR', 'LED_PSU', 'ELV_HUB']),
  local_isolator: LocalIsolatorClaimSpecSchema.nullable().default(null),
});
export type DbCircuitClaim = z.infer<typeof DbCircuitClaimSchema>;

// 3. CableRunClaim (01 §11.3 + category->cable_class & NEUTRAL->db_way_id invariants)
export const CableRunConductorSpecSchema = z.object({
  role: WireRoleSchema,
  tag_code: z.string().trim().min(1),
  csa_x10: CsaX10Schema,
  db_way_id: UuidSchema.nullable(),
});

export const CableRunClaimSchema = ClaimBaseSchema.extend({
  claim_kind: z.literal('CABLE_RUN_CLAIM'),
  run_id: UuidSchema,
  from_node_id: UuidSchema,
  to_node_id: UuidSchema,
  via_node_ids: z.array(UuidSchema).default([]),
  category: ConduitCategorySchema,
  cable_class: CableClassSchema,
  conductors: z.array(CableRunConductorSpecSchema).min(1),
  end_kinds: z.object({
    from: z.enum(['DB', 'LED_CABINET', 'BOX', 'FIXTURE', 'EXTERNAL']),
    to: z.enum(['DB', 'LED_CABINET', 'BOX', 'FIXTURE', 'EXTERNAL']),
  }),
  load_kind: z.enum(['LIGHTING', 'POWER', 'DC_LED', 'SELV', 'BUS']),
  topology: z.enum(['RADIAL', 'RING_FINAL', 'DC_FEED', 'BUS_LINE']),
  design_current_ma: MaSchema,
  protective_rating_a: SafeIntClaimSchema.nonnegative(),
  ref_method_hint: z.enum(['B', 'C', 'E']).nullable(),
  layer_hint: z.enum(['FLOOR_RED', 'CEILING_BLUE']).nullable(),
  external_tail_mm: MmSchema.default(0),
  riser_id: UuidSchema.nullable(),
  fan_group_id: UuidSchema.nullable(),
  pull_status: z.enum(['PLANNED', 'PULLED', 'VERIFIED']).optional(),
  locked_route_edge_ids: z.array(z.string().trim().min(1)).optional(),
  bus_segment_key: z.string().trim().min(1).nullable().optional(),
  dc: z
    .object({
      strip_zone_id: UuidSchema,
      voltage_dc: z.union([z.literal(12), z.literal(24), z.literal(48)]),
      current_ma: MaSchema,
      feed_index: SafeIntClaimSchema.min(0),
      feed_points: SafeIntClaimSchema.min(1),
    })
    .nullable(),
}).superRefine((c, ctx) => {
  const expectedClass = expectedCableClassForCategory(c.category);
  if (c.cable_class !== expectedClass) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['cable_class'],
      message: 'CABLE_CLASS_CATEGORY_MISMATCH',
    });
  }
  c.conductors.forEach((cond, idx) => {
    if (cond.role === 'NEUTRAL' && cond.db_way_id === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['conductors', idx, 'db_way_id'],
        message: 'NEUTRAL_CONDUCTOR_REQUIRES_DB_WAY_ID',
      });
    }
  });
});
export type CableRunClaim = z.infer<typeof CableRunClaimSchema>;

// 4. OpeningClaim (01 §11.3 — DK_INHOUSE <= 32mm & masonry/concrete only)
export const OpeningClaimSchema = ClaimBaseSchema.extend({
  claim_kind: z.literal('OPENING_CLAIM'),
  opening_id: UuidSchema,
  kind: z.enum([
    'WALL_HRV',
    'EXTRACTOR_FAN',
    'RISER_SLEEVE',
    'CONDUIT_PASSAGE',
    'TRAY_PASSAGE',
    'EXTERIOR_SERVICE_SLEEVE',
  ]),
  diameter_mm: SafeIntClaimSchema.positive(),
  z_center_mm: MmSchema,
  executed_by: z.enum(['BUILDER_BWIC', 'DK_INHOUSE']),
  host_material: z.enum(['REINFORCED_CONCRETE', 'MASONRY_BRICK', 'DRYWALL']),
  linked_node_id: UuidSchema.nullable(),
}).superRefine((c, ctx) => {
  if (c.executed_by !== 'DK_INHOUSE') {
    return;
  }
  if (c.diameter_mm > 32) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['diameter_mm'],
      message: 'OPENING_DK_INHOUSE_OVER_32',
    });
  }
  if (c.host_material !== 'REINFORCED_CONCRETE' && c.host_material !== 'MASONRY_BRICK') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['host_material'],
      message: 'OPENING_INHOUSE_WALL_NOT_MASONRY',
    });
  }
});
export type OpeningClaim = z.infer<typeof OpeningClaimSchema>;

// 5. EnclosureDinClaim (01 §11.3)
export const EnclosureDinClaimSchema = ClaimBaseSchema.extend({
  claim_kind: z.literal('ENCLOSURE_DIN_CLAIM'),
  enclosure_node_id: UuidSchema,
  device_key: z.string().trim().min(1),
  din_modules_tenths: SafeIntClaimSchema.positive(),
  dissipation_mw: SafeIntClaimSchema.nonnegative(),
  voltage_band: z.enum(['BAND_I_ELV', 'BAND_II_LV']),
});
export type EnclosureDinClaim = z.infer<typeof EnclosureDinClaimSchema>;

// 6. BusDeviceClaim (01 §11.3)
export const BusDeviceClaimSchema = ClaimBaseSchema.extend({
  claim_kind: z.literal('BUS_DEVICE_CLAIM'),
  device_id: UuidSchema,
  bus_kind: z.enum(['DALI', 'KNX']),
  node_id: UuidSchema,
  device_role: z.enum(['PSU', 'DEVICE', 'GATEWAY', 'DRIVER', 'ACTUATOR']),
  segment_key: z.string().trim().min(1),
  bus_current_ma: MaSchema,
  manual_address: SafeIntClaimSchema.min(0).max(63).nullable(),
  psu_rating_ma: MaSchema.nullable(),
});
export type BusDeviceClaim = z.infer<typeof BusDeviceClaimSchema>;

export const ResourceClaimSchema = z.union([
  BoxVolumeClaimSchema,
  DbCircuitClaimSchema,
  CableRunClaimSchema,
  OpeningClaimSchema,
  BusDeviceClaimSchema,
  EnclosureDinClaimSchema,
]);
export type ResourceClaim = z.infer<typeof ResourceClaimSchema>;

export interface ClaimIdSeed {
  readonly projectId: string;
  readonly floorId?: string | undefined;
  readonly tab: DomainTabKey;
  readonly claimKind: ResourceClaimKind;
  readonly ownerEntityId: string;
  readonly ordinal: number;
}

/**
 * Computes deterministic `CLM-<26 Crockford Base32 chars>` from first 130 bits of SHA-256 (01 §11.4).
 */
// @invariant [INV-01], [INV-03], [INV-07]
export function computeClaimId(seed: ClaimIdSeed): string {
  assertSafeInt(seed.ordinal, 'computeClaimId.ordinal');
  if (seed.ordinal < 0) {
    throw new RangeError(`NEGATIVE_CLAIM_ORDINAL:${String(seed.ordinal)}`);
  }
  const canonical = canonicalJson({
    k: seed.claimKind,
    n: seed.ordinal,
    o: seed.ownerEntityId,
    p: seed.projectId,
    t: seed.tab,
  });
  return `CLM-${encodeSha256CrockfordBase32_26(canonical)}`;
}

// @invariant [INV-03], [INV-07]
export function computeClaimHash(claim: ResourceClaim): string {
  return computeSnapshotPayloadHash(claim);
}

export type Pass1AlertKey =
  | 'CLAIM_SCHEMA_INVALID'
  | 'CLAIM_DUPLICATE_ID'
  | 'OPENING_DK_INHOUSE_OVER_32'
  | 'OPENING_INHOUSE_WALL_NOT_MASONRY';

export interface Pass1ClaimAlert {
  readonly alert_key: Pass1AlertKey;
  readonly severity: 'ERROR';
  readonly blocking: true;
  readonly claim_id: string | null;
  readonly detail: string;
}

export interface Pass1ClaimsValidationResult {
  readonly claims: readonly ResourceClaim[];
  readonly claimsHash: string;
  readonly alerts: readonly Pass1ClaimAlert[];
  readonly hasBlockingAlerts: boolean;
  readonly status: 'OK' | 'BLOCKED';
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const SCHEMA_BY_KIND: Readonly<Record<ResourceClaimKind, z.ZodType<ResourceClaim, z.ZodTypeDef, unknown>>> = {
  BOX_VOLUME_CLAIM: BoxVolumeClaimSchema,
  DB_CIRCUIT_CLAIM: DbCircuitClaimSchema,
  CABLE_RUN_CLAIM: CableRunClaimSchema,
  OPENING_CLAIM: OpeningClaimSchema,
  BUS_DEVICE_CLAIM: BusDeviceClaimSchema,
  ENCLOSURE_DIN_CLAIM: EnclosureDinClaimSchema,
};

function extractRawClaimId(raw: unknown): string | null {
  if (typeof raw === 'object' && raw !== null && 'claim_id' in raw) {
    const id = (raw as Record<string, unknown>)['claim_id'];
    if (typeof id === 'string' && id.length > 0) {
      return id;
    }
  }
  return null;
}

/**
 * Validates raw Pass 1 claims without throwing uncontrolled exceptions, emits structured blocking
 * alerts, sorts valid claims into canonical total order `(claim_kind_rank, floor_index, tab_rank,
 * owner_entity_id, ordinal, claim_id)` and computes deterministic `claimsHash` (01 §11.3–11.4, [INV-07]).
 */
// @invariant [INV-01], [INV-03], [INV-04], [INV-07]
export function validateAndSortClaimsPass1(
  rawInputs: readonly unknown[],
  floorIndexById: ReadonlyMap<string, number>,
): Pass1ClaimsValidationResult {
  const alerts: Pass1ClaimAlert[] = [];

  interface ValidCandidate {
    readonly claim: ResourceClaim;
    readonly claimHash: string;
    readonly kindRank: number;
    readonly floorIndex: number;
    readonly tabRank: number;
  }

  const candidates: ValidCandidate[] = [];

  for (const raw of rawInputs) {
    const rawClaimId = extractRawClaimId(raw);

    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      alerts.push({
        alert_key: 'CLAIM_SCHEMA_INVALID',
        severity: 'ERROR',
        blocking: true,
        claim_id: rawClaimId,
        detail: 'Claim payload must be a plain object',
      });
      continue;
    }

    const zeroCentsViolations = findZeroCentsViolations(raw);
    if (zeroCentsViolations.length > 0) {
      alerts.push({
        alert_key: 'CLAIM_SCHEMA_INVALID',
        severity: 'ERROR',
        blocking: true,
        claim_id: rawClaimId,
        detail: `ZERO_CENTS_VIOLATION in Pass 1 claim: ${zeroCentsViolations.join(', ')}`,
      });
      continue;
    }

    const rawKind = (raw as Record<string, unknown>)['claim_kind'];
    const kindParsed = ResourceClaimKindSchema.safeParse(rawKind);
    if (!kindParsed.success) {
      alerts.push({
        alert_key: 'CLAIM_SCHEMA_INVALID',
        severity: 'ERROR',
        blocking: true,
        claim_id: rawClaimId,
        detail: `Invalid or missing claim_kind '${String(rawKind)}'`,
      });
      continue;
    }

    const schema = SCHEMA_BY_KIND[kindParsed.data];
    const parsed = schema.safeParse(raw);

    if (!parsed.success) {
      let emittedSpecificOpeningAlert = false;
      const otherIssues: string[] = [];

      for (const issue of parsed.error.issues) {
        if (issue.message === 'OPENING_DK_INHOUSE_OVER_32') {
          emittedSpecificOpeningAlert = true;
          alerts.push({
            alert_key: 'OPENING_DK_INHOUSE_OVER_32',
            severity: 'ERROR',
            blocking: true,
            claim_id: rawClaimId,
            detail: 'DK_INHOUSE drilling is strictly limited to diameter_mm <= 32',
          });
        } else if (issue.message === 'OPENING_INHOUSE_WALL_NOT_MASONRY') {
          emittedSpecificOpeningAlert = true;
          alerts.push({
            alert_key: 'OPENING_INHOUSE_WALL_NOT_MASONRY',
            severity: 'ERROR',
            blocking: true,
            claim_id: rawClaimId,
            detail: 'DK_INHOUSE drilling requires REINFORCED_CONCRETE or MASONRY_BRICK host_material',
          });
        } else {
          const pathStr = issue.path.map(String).join('.');
          otherIssues.push(pathStr.length > 0 ? `${pathStr}: ${issue.message}` : issue.message);
        }
      }

      if (!emittedSpecificOpeningAlert || otherIssues.length > 0) {
        alerts.push({
          alert_key: 'CLAIM_SCHEMA_INVALID',
          severity: 'ERROR',
          blocking: true,
          claim_id: rawClaimId,
          detail: otherIssues.join('; '),
        });
      }
      continue;
    }

    const claim = parsed.data;
    const floorIndex = floorIndexById.get(claim.floor_id);
    if (floorIndex === undefined || !Number.isSafeInteger(floorIndex)) {
      alerts.push({
        alert_key: 'CLAIM_SCHEMA_INVALID',
        severity: 'ERROR',
        blocking: true,
        claim_id: claim.claim_id,
        detail: `Unknown or non-integer floor_index for floor_id '${claim.floor_id}'`,
      });
      continue;
    }

    candidates.push({
      claim,
      claimHash: computeClaimHash(claim),
      kindRank: CLAIM_KIND_RANK[claim.claim_kind],
      floorIndex,
      tabRank: getTabRank(claim.tab),
    });
  }

  // Sort candidates deterministically before duplicate detection so output is 100% permutation-invariant
  candidates.sort((a, b) => {
    if (a.kindRank !== b.kindRank) return a.kindRank - b.kindRank;
    if (a.floorIndex !== b.floorIndex) return a.floorIndex - b.floorIndex;
    if (a.tabRank !== b.tabRank) return a.tabRank - b.tabRank;
    const ownerCmp = compareLex(a.claim.owner_entity_id, b.claim.owner_entity_id);
    if (ownerCmp !== 0) return ownerCmp;
    if (a.claim.ordinal !== b.claim.ordinal) return a.claim.ordinal - b.claim.ordinal;
    const idCmp = compareLex(a.claim.claim_id, b.claim.claim_id);
    if (idCmp !== 0) return idCmp;
    return compareLex(a.claimHash, b.claimHash);
  });

  const seenIds = new Set<string>();
  const duplicateAlertedIds = new Set<string>();
  const sortedClaims: ResourceClaim[] = [];

  for (const cand of candidates) {
    if (seenIds.has(cand.claim.claim_id)) {
      if (!duplicateAlertedIds.has(cand.claim.claim_id)) {
        duplicateAlertedIds.add(cand.claim.claim_id);
        alerts.push({
          alert_key: 'CLAIM_DUPLICATE_ID',
          severity: 'ERROR',
          blocking: true,
          claim_id: cand.claim.claim_id,
          detail: `Duplicate claim_id '${cand.claim.claim_id}' in Pass 1 bus`,
        });
      }
      continue;
    }
    seenIds.add(cand.claim.claim_id);
    sortedClaims.push(cand.claim);
  }

  alerts.sort((a, b) => {
    const keyCmp = compareLex(a.alert_key, b.alert_key);
    if (keyCmp !== 0) return keyCmp;
    const idCmp = compareLex(a.claim_id ?? '', b.claim_id ?? '');
    if (idCmp !== 0) return idCmp;
    return compareLex(a.detail, b.detail);
  });

  const claimsHash = computeSnapshotPayloadHash(sortedClaims);
  const hasBlockingAlerts = alerts.length > 0;

  return {
    claims: sortedClaims,
    claimsHash,
    alerts,
    hasBlockingAlerts,
    status: hasBlockingAlerts ? 'BLOCKED' : 'OK',
  };
}
