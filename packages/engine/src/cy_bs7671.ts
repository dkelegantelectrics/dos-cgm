// @invariant [INV-01], [INV-03], [INV-04], [INV-06]
// @contract [CTR-01], [CTR-08]
import { createHash } from 'node:crypto';
import {
  canonicalJson,
  computeSnapshotPayloadHash,
  findZeroCentsViolations,
  type RulesParameters,
} from '@dos-cgm/snapshots';

export const MODULE_VERSION = '1.0.0' as const;
export const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' as const;

export type CsaX10 = 10 | 15 | 25 | 40 | 60 | 100 | 160 | 250 | 350;
export type DcCsaX10 = 15 | 25 | 40;
export type DaliCsaX10 = 10 | 15;
export type RefMethod = 'B' | 'C' | 'E';
export type Bps10k = number;

export type BsColor =
  | 'BROWN'
  | 'BLACK_SLEEVED_BROWN'
  | 'GREY_SLEEVED_BROWN'
  | 'BLUE'
  | 'GREEN_YELLOW'
  | 'DC_RED_BLACK';

export type WireRole =
  | 'PERM_LIVE'
  | 'NEUTRAL'
  | 'CPC_EARTH'
  | 'SWITCHED_LIVE'
  | 'STRAPPER_2W'
  | 'PUSH_SIGNAL'
  | 'MOTOR_DIR'
  | 'LED_DC_FEED'
  | 'BUS_PAIR';

export type ConduitLayer = 'FLOOR_RED' | 'CEILING_BLUE';
export type ConduitMaterial = 'FLEX_CORRUGATED' | 'RIGID_PVC';
export type ConduitDiameterMm = 16 | 20 | 25 | 32;
export type EmbeddedSmartModule = 'SHELLY_PLUS_2PM' | 'SHELLY_PLUS_1PM' | 'SHELLY_DIMMER_2';
export type IsolatorType = 'FCU_3A_SW' | 'FCU_13A_SW' | 'DP_20A' | 'DP_32A' | 'DP_45A';

/**
 * Guards every engineering quantity against float / NaN / unsafe integer drift ([INV-01]).
 */
// @invariant [INV-01]
export function assertSafeInt(n: number, label?: string): number {
  if (typeof n !== 'number' || !Number.isFinite(n) || !Number.isSafeInteger(n)) {
    const suffix = label !== undefined && label.length > 0 ? ` (${label})` : '';
    throw new RangeError(`NON_INTEGER_ENGINEERING_VALUE${suffix}: '${String(n)}'`);
  }
  return n;
}

/**
 * Pure BigInt-backed integer floor division for `a >= 0, b > 0` without floating-point division ([INV-01]).
 */
// @invariant [INV-01]
export function divFloorInt(a: number, b: number): number {
  assertSafeInt(a, 'divFloorInt.a');
  assertSafeInt(b, 'divFloorInt.b');
  if (b <= 0) {
    throw new RangeError(`DIV_BY_NON_POSITIVE:${String(b)}`);
  }
  if (a < 0) {
    throw new RangeError(`NEGATIVE_DIVIDEND:${String(a)}`);
  }
  return Number(BigInt(a) / BigInt(b));
}

/**
 * Pure BigInt-backed integer ceiling division for `a >= 0, b > 0` without floating-point division ([INV-01]).
 */
// @invariant [INV-01]
export function divCeilInt(a: number, b: number): number {
  assertSafeInt(a, 'divCeilInt.a');
  assertSafeInt(b, 'divCeilInt.b');
  if (b <= 0) {
    throw new RangeError(`DIV_BY_NON_POSITIVE:${String(b)}`);
  }
  if (a < 0) {
    throw new RangeError(`NEGATIVE_DIVIDEND:${String(a)}`);
  }
  return Number((BigInt(a) + BigInt(b) - 1n) / BigInt(b));
}

export const divFloor = divFloorInt;
export const divCeil = divCeilInt;

// @invariant [INV-01]
export function divCeilBig(a: bigint, b: bigint): bigint {
  if (b <= 0n) {
    throw new RangeError(`DIV_BY_NON_POSITIVE:${b.toString()}`);
  }
  if (a < 0n) {
    throw new RangeError(`NEGATIVE_DIVIDEND:${a.toString()}`);
  }
  return (a + b - 1n) / b;
}

/**
 * Encodes the first 130 bits (`26 x 5` bits) of a SHA-256 digest in Crockford Base32 (`26` chars).
 */
// @invariant [INV-01], [INV-03]
export function encodeSha256CrockfordBase32_26(canonicalText: string): string {
  const digest = createHash('sha256').update(canonicalText, 'utf8').digest();
  let acc = 0n;
  for (let i = 0; i < 17; i += 1) {
    acc = (acc << 8n) | BigInt(digest[i]!);
  }
  // 17 bytes = 136 bits -> top 130 bits
  const top130 = acc >> 6n;
  let out = '';
  for (let i = 0; i < 26; i += 1) {
    const shift = BigInt((25 - i) * 5);
    const idx = Number((top130 >> shift) & 31n);
    out += CROCKFORD_BASE32_ALPHABET[idx]!;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 12.1 Conductor Colours (CSS custom property tokens only — zero raw hex)
// ---------------------------------------------------------------------------

export interface ConductorColourRow {
  readonly table_id: 'CONDUCTOR_COLOURS';
  readonly table_row: WireRole;
  readonly role: WireRole;
  readonly color: BsColor;
  readonly tagPrefix: string;
  readonly token: string;
  readonly note: string;
}

export const CONDUCTOR_COLOURS: ReadonlyArray<ConductorColourRow> = Object.freeze([
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'PERM_LIVE',
    role: 'PERM_LIVE',
    color: 'BROWN',
    tagPrefix: 'L',
    token: '--wire-brown',
    note: 'Permanent phase; WC fan isolation switch key uses LP-FAN',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'SWITCHED_LIVE',
    role: 'SWITCHED_LIVE',
    color: 'BROWN',
    tagPrefix: 'SL',
    token: '--wire-brown',
    note: 'Switched phase feeding luminaire or LED PSU primary',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'STRAPPER_2W',
    role: 'STRAPPER_2W',
    color: 'BLACK_SLEEVED_BROWN',
    tagPrefix: '2W',
    token: '--wire-black',
    note: 'Two-way / intermediate strappers sleeved brown at terminations',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'PUSH_SIGNAL',
    role: 'PUSH_SIGNAL',
    color: 'GREY_SLEEVED_BROWN',
    tagPrefix: 'PB',
    token: '--wire-grey',
    note: 'Momentary push-button signal return sleeved brown',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'MOTOR_DIR',
    role: 'MOTOR_DIR',
    color: 'BLACK_SLEEVED_BROWN',
    tagPrefix: 'UP',
    token: '--wire-black',
    note: 'Shutter / blind directional cores UP / DN',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'NEUTRAL',
    role: 'NEUTRAL',
    color: 'BLUE',
    tagPrefix: 'N',
    token: '--wire-blue',
    note: 'Neutral strictly isolated to its own RCBO db_way_id',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'CPC_EARTH',
    role: 'CPC_EARTH',
    color: 'GREEN_YELLOW',
    tagPrefix: 'E',
    token: '--wire-green-yellow',
    note: 'Circuit protective conductor including metallic enclosures',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'LED_DC_FEED',
    role: 'LED_DC_FEED',
    color: 'DC_RED_BLACK',
    tagPrefix: 'LED',
    token: '--wire-dc',
    note: 'Low-voltage LED DC tails (+ / - / T1 / T2)',
  },
  {
    table_id: 'CONDUCTOR_COLOURS',
    table_row: 'BUS_PAIR',
    role: 'BUS_PAIR',
    color: 'GREY_SLEEVED_BROWN',
    tagPrefix: 'BUS',
    token: '--wire-bus',
    note: 'DALI / KNX TP twisted bus pair',
  },
]);

export function bsColorForRole(role: WireRole): BsColor {
  const row = CONDUCTOR_COLOURS.find((r) => r.role === role);
  if (row === undefined) {
    throw new RangeError(`UNKNOWN_WIRE_ROLE:${String(role)}`);
  }
  return row.color;
}

// ---------------------------------------------------------------------------
// 12.2 Default CSA Ladder & Protective Device Ratings
// ---------------------------------------------------------------------------

export const DEFAULT_CSA_X10 = Object.freeze({
  LIGHTING: 10,
  SOCKET_RADIAL: 25,
  RING_FINAL: 25,
  DEDICATED_MIN: 40,
  DC_LED_MIN: 15,
} as const satisfies Record<string, CsaX10>);

export const CSA_LADDER: ReadonlyArray<CsaX10> = Object.freeze([
  10, 15, 25, 40, 60, 100, 160, 250, 350,
]);

export const DC_CSA_LADDER: ReadonlyArray<CsaX10> = Object.freeze([15, 25, 40]);

export const PROTECTIVE_RATINGS_A = Object.freeze([6, 10, 16, 20, 32, 40, 45, 63] as const);

// ---------------------------------------------------------------------------
// 12.3 & 12.4 Voltage Drop Limits, AC Specific Drop & Cu Resistivity
// ---------------------------------------------------------------------------

export const NOMINAL_U0_MV = 230000 as const;

export const VD_LIMIT_BPS = Object.freeze({
  LIGHTING: 300,
  POWER: 500,
  DC_TARGET: 300,
  DC_HARD: 400,
} as const);

export const RHO_CU_70C_UOHM_MM2_PER_M = 20630 as const;
export const RHO_CU_DALI_UOHM_MM2_PER_M = 17500 as const;

export interface VoltageDropRow {
  readonly table_id: 'VD_AC_PER_AM';
  readonly table_row: string;
  readonly csa_x10: CsaX10;
  readonly uV_per_A_m: number;
}

export const VD_AC_PER_AM: ReadonlyArray<VoltageDropRow> = Object.freeze([
  { table_id: 'VD_AC_PER_AM', table_row: '1.0', csa_x10: 10, uV_per_A_m: 44000 },
  { table_id: 'VD_AC_PER_AM', table_row: '1.5', csa_x10: 15, uV_per_A_m: 29000 },
  { table_id: 'VD_AC_PER_AM', table_row: '2.5', csa_x10: 25, uV_per_A_m: 18000 },
  { table_id: 'VD_AC_PER_AM', table_row: '4.0', csa_x10: 40, uV_per_A_m: 11000 },
  { table_id: 'VD_AC_PER_AM', table_row: '6.0', csa_x10: 60, uV_per_A_m: 7300 },
  { table_id: 'VD_AC_PER_AM', table_row: '10.0', csa_x10: 100, uV_per_A_m: 4400 },
  { table_id: 'VD_AC_PER_AM', table_row: '16.0', csa_x10: 160, uV_per_A_m: 2800 },
  { table_id: 'VD_AC_PER_AM', table_row: '25.0', csa_x10: 250, uV_per_A_m: 1750 },
  { table_id: 'VD_AC_PER_AM', table_row: '35.0', csa_x10: 350, uV_per_A_m: 1250 },
]);

export function limitMv(nominalMv: number, bps: number): number {
  assertSafeInt(nominalMv, 'limitMv.nominalMv');
  assertSafeInt(bps, 'limitMv.bps');
  if (nominalMv < 0 || bps < 0) {
    throw new RangeError('LIMIT_MV_NEGATIVE_INPUT');
  }
  return Number((BigInt(nominalMv) * BigInt(bps)) / 10000n);
}

export function voltageDropBps(dropMv: number, nominalMv: number): number {
  assertSafeInt(dropMv, 'voltageDropBps.dropMv');
  assertSafeInt(nominalMv, 'voltageDropBps.nominalMv');
  if (nominalMv <= 0 || dropMv < 0) {
    throw new RangeError('VOLTAGE_DROP_BPS_INVALID_INPUT');
  }
  return Number((BigInt(dropMv) * 10000n) / BigInt(nominalMv));
}

export function vdRowForCsa(csa: CsaX10): VoltageDropRow {
  const row = VD_AC_PER_AM.find((r) => r.csa_x10 === csa);
  if (row === undefined) {
    throw new RangeError(`UNSUPPORTED_CSA_X10:${String(csa)}`);
  }
  return row;
}

export function dropAcMv(csa: CsaX10, iMa: number, lMm: number): number {
  assertSafeInt(iMa, 'dropAcMv.iMa');
  assertSafeInt(lMm, 'dropAcMv.lMm');
  if (iMa < 0 || lMm < 0) {
    throw new RangeError('DROP_AC_NEGATIVE_INPUT');
  }
  const k = vdRowForCsa(csa).uV_per_A_m;
  return Number(divCeilBig(BigInt(k) * BigInt(iMa) * BigInt(lMm), 1_000_000_000n));
}

export function dropRingMv(csa: CsaX10, ibMa: number, ringLenMm: number): number {
  assertSafeInt(ibMa, 'dropRingMv.ibMa');
  assertSafeInt(ringLenMm, 'dropRingMv.ringLenMm');
  return dropAcMv(csa, divFloorInt(ibMa, 2), divFloorInt(ringLenMm, 2));
}

export function dropDcMv(csa: CsaX10, iMa: number, lMm: number): number {
  assertSafeInt(csa, 'dropDcMv.csa');
  assertSafeInt(iMa, 'dropDcMv.iMa');
  assertSafeInt(lMm, 'dropDcMv.lMm');
  if (iMa < 0 || lMm < 0) {
    throw new RangeError('DROP_DC_NEGATIVE_INPUT');
  }
  const num = 2n * BigInt(lMm) * BigInt(iMa) * BigInt(RHO_CU_70C_UOHM_MM2_PER_M) * 10n;
  return Number(divCeilBig(num, 1_000_000_000n * BigInt(csa)));
}

export interface DcCsaPickResult {
  readonly csa: CsaX10;
  readonly dropMv: number;
  readonly dropBps: number;
  readonly band: 'TARGET' | 'HARD_ONLY';
}

export function pickDcCsa(vOutMv: number, iMa: number, lMm: number): DcCsaPickResult | null {
  assertSafeInt(vOutMv, 'pickDcCsa.vOutMv');
  assertSafeInt(iMa, 'pickDcCsa.iMa');
  assertSafeInt(lMm, 'pickDcCsa.lMm');
  if (vOutMv <= 0) {
    throw new RangeError(`INVALID_DC_VOLTAGE_MV:${String(vOutMv)}`);
  }
  const target = limitMv(vOutMv, VD_LIMIT_BPS.DC_TARGET);
  const hard = limitMv(vOutMv, VD_LIMIT_BPS.DC_HARD);
  let hardOnly: DcCsaPickResult | null = null;

  for (const csa of DC_CSA_LADDER) {
    const dropMv = dropDcMv(csa, iMa, lMm);
    const dropBps = voltageDropBps(dropMv, vOutMv);
    if (dropMv <= target) {
      return { csa, dropMv, dropBps, band: 'TARGET' };
    }
    if (dropMv <= hard) {
      hardOnly = { csa, dropMv, dropBps, band: 'HARD_ONLY' };
    }
  }
  return hardOnly;
}

// ---------------------------------------------------------------------------
// 12.5 & 12.6 Current-Carrying Capacity (It), Ca, Cg & Iz Verification
// ---------------------------------------------------------------------------

export interface CccRow {
  readonly table_id: 'CCC_PVC70_CU_2L';
  readonly table_row: string;
  readonly csa_x10: CsaX10;
  readonly base_ma: Readonly<Record<RefMethod, number>>;
}

export const CCC_PVC70_CU_2L: ReadonlyArray<CccRow> = Object.freeze([
  { table_id: 'CCC_PVC70_CU_2L', table_row: '1.0', csa_x10: 10, base_ma: { B: 13500, C: 15500, E: 17000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '1.5', csa_x10: 15, base_ma: { B: 17500, C: 20000, E: 22000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '2.5', csa_x10: 25, base_ma: { B: 24000, C: 27000, E: 30000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '4.0', csa_x10: 40, base_ma: { B: 32000, C: 37000, E: 40000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '6.0', csa_x10: 60, base_ma: { B: 41000, C: 47000, E: 51000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '10.0', csa_x10: 100, base_ma: { B: 57000, C: 65000, E: 70000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '16.0', csa_x10: 160, base_ma: { B: 76000, C: 87000, E: 94000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '25.0', csa_x10: 250, base_ma: { B: 101000, C: 114000, E: 119000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '35.0', csa_x10: 350, base_ma: { B: 125000, C: 141000, E: 148000 } },
]);

export interface CaRow {
  readonly table_id: 'CA_PVC70';
  readonly table_row: string;
  readonly ambient_c: number;
  readonly ca_bps: Bps10k;
}

export const CA_PVC70: ReadonlyArray<CaRow> = Object.freeze([
  { table_id: 'CA_PVC70', table_row: '30', ambient_c: 30, ca_bps: 10000 },
  { table_id: 'CA_PVC70', table_row: '35', ambient_c: 35, ca_bps: 9400 },
  { table_id: 'CA_PVC70', table_row: '40', ambient_c: 40, ca_bps: 8700 },
  { table_id: 'CA_PVC70', table_row: '45', ambient_c: 45, ca_bps: 7900 },
  { table_id: 'CA_PVC70', table_row: '50', ambient_c: 50, ca_bps: 7100 },
  { table_id: 'CA_PVC70', table_row: '55', ambient_c: 55, ca_bps: 6100 },
  { table_id: 'CA_PVC70', table_row: '60', ambient_c: 60, ca_bps: 5000 },
]);

export const CYPRUS_AMBIENT_C = Object.freeze({
  FLOOR_RED: 35,
  CEILING_BLUE: 40,
  ROOF_VOID: 50,
} as const);

export type CyprusThermalZone = keyof typeof CYPRUS_AMBIENT_C;

export function caRowForAmbientC(ambientC: number): CaRow | null {
  assertSafeInt(ambientC, 'caRowForAmbientC.ambientC');
  if (ambientC <= 30) {
    return CA_PVC70[0]!;
  }
  const row = CA_PVC70.find((r) => ambientC <= r.ambient_c);
  return row ?? null;
}

export function caForAmbientC(ambientC: number): Bps10k | null {
  const row = caRowForAmbientC(ambientC);
  return row !== null ? row.ca_bps : null;
}

export function caForLayer(zone: CyprusThermalZone): Bps10k {
  const ambientC = CYPRUS_AMBIENT_C[zone];
  const ca = caForAmbientC(ambientC);
  if (ca === null) {
    throw new RangeError(`CA_OUT_OF_TABLE:${String(ambientC)}`);
  }
  return ca;
}

export type CgCarrierKind = 'ENCLOSED' | 'TRAY_TOUCHING';

export interface CgRow {
  readonly table_id: 'CG_ENCLOSED' | 'CG_TRAY_TOUCHING';
  readonly table_row: string;
  readonly n_max: number;
  readonly cg_bps: Bps10k;
}

export const CG_ENCLOSED: ReadonlyArray<CgRow> = Object.freeze([
  { table_id: 'CG_ENCLOSED', table_row: '1', n_max: 1, cg_bps: 10000 },
  { table_id: 'CG_ENCLOSED', table_row: '2', n_max: 2, cg_bps: 8000 },
  { table_id: 'CG_ENCLOSED', table_row: '3', n_max: 3, cg_bps: 7000 },
  { table_id: 'CG_ENCLOSED', table_row: '4', n_max: 4, cg_bps: 6500 },
  { table_id: 'CG_ENCLOSED', table_row: '5', n_max: 5, cg_bps: 6000 },
  { table_id: 'CG_ENCLOSED', table_row: '6', n_max: 6, cg_bps: 5700 },
  { table_id: 'CG_ENCLOSED', table_row: '7', n_max: 7, cg_bps: 5400 },
  { table_id: 'CG_ENCLOSED', table_row: '8', n_max: 8, cg_bps: 5200 },
  { table_id: 'CG_ENCLOSED', table_row: '9', n_max: 9, cg_bps: 5000 },
  { table_id: 'CG_ENCLOSED', table_row: '10', n_max: 10, cg_bps: 4800 },
  { table_id: 'CG_ENCLOSED', table_row: '12', n_max: 12, cg_bps: 4500 },
  { table_id: 'CG_ENCLOSED', table_row: '14', n_max: 14, cg_bps: 4300 },
  { table_id: 'CG_ENCLOSED', table_row: '16', n_max: 16, cg_bps: 4100 },
  { table_id: 'CG_ENCLOSED', table_row: '18', n_max: 18, cg_bps: 3900 },
  { table_id: 'CG_ENCLOSED', table_row: '20', n_max: 20, cg_bps: 3800 },
]);

export const CG_TRAY_TOUCHING: ReadonlyArray<CgRow> = Object.freeze([
  { table_id: 'CG_TRAY_TOUCHING', table_row: '1', n_max: 1, cg_bps: 10000 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '2', n_max: 2, cg_bps: 8800 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '3', n_max: 3, cg_bps: 8200 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '4', n_max: 4, cg_bps: 7700 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '5', n_max: 5, cg_bps: 7500 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '6', n_max: 6, cg_bps: 7300 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '7', n_max: 7, cg_bps: 7300 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '8', n_max: 8, cg_bps: 7200 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '9', n_max: 9, cg_bps: 7200 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '10', n_max: 10, cg_bps: 7000 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '12', n_max: 12, cg_bps: 7000 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '14', n_max: 14, cg_bps: 7000 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '16', n_max: 16, cg_bps: 7000 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '18', n_max: 18, cg_bps: 7000 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '20', n_max: 20, cg_bps: 7000 },
]);

export function cgRowFor(kind: CgCarrierKind, n: number): CgRow | null {
  assertSafeInt(n, 'cgRowFor.n');
  const rows = kind === 'ENCLOSED' ? CG_ENCLOSED : CG_TRAY_TOUCHING;
  if (n <= 0) {
    return rows[0]!;
  }
  const row = rows.find((r) => n <= r.n_max);
  return row ?? null;
}

export function cgFor(kind: CgCarrierKind, n: number): Bps10k | null {
  assertSafeInt(n, 'cgFor.n');
  if (n <= 0) {
    return 10000;
  }
  const row = cgRowFor(kind, n);
  return row !== null ? row.cg_bps : null;
}

export const RING_MIN_IZ_BPS = 6700 as const;

export function cccRowForCsa(csaX10: CsaX10): CccRow {
  const row = CCC_PVC70_CU_2L.find((r) => r.csa_x10 === csaX10);
  if (row === undefined) {
    throw new RangeError(`UNSUPPORTED_CSA_X10:${String(csaX10)}`);
  }
  return row;
}

export function computeIzMa(
  csaX10: CsaX10,
  refMethod: RefMethod,
  caBps: Bps10k,
  cgBps: Bps10k,
): number {
  assertSafeInt(caBps, 'computeIzMa.caBps');
  assertSafeInt(cgBps, 'computeIzMa.cgBps');
  if (caBps <= 0 || cgBps <= 0) {
    throw new RangeError('DERATING_BPS_MUST_BE_POSITIVE');
  }
  const itMa = cccRowForCsa(csaX10).base_ma[refMethod];
  return Number((BigInt(itMa) * BigInt(caBps) * BigInt(cgBps)) / 100_000_000n);
}

export const izMa = computeIzMa;

export function izRequiredMa(ratingA: number, topology: 'RADIAL' | 'RING_FINAL'): number {
  assertSafeInt(ratingA, 'izRequiredMa.ratingA');
  if (ratingA < 0) {
    throw new RangeError(`NEGATIVE_PROTECTIVE_RATING:${String(ratingA)}`);
  }
  if (topology === 'RING_FINAL') {
    return divFloorInt(ratingA * 1000 * RING_MIN_IZ_BPS, 10000);
  }
  return ratingA * 1000;
}

export interface CheckIzInput {
  readonly csaX10: CsaX10;
  readonly refMethod: RefMethod;
  readonly caBps: Bps10k;
  readonly cgBps: Bps10k;
  readonly ratingA: number;
  readonly topology?: 'RADIAL' | 'RING_FINAL' | undefined;
  readonly designCurrentMa?: number | undefined;
}

export interface CheckIzResult {
  readonly itMa: number;
  readonly izMa: number;
  readonly requiredIzMa: number;
  readonly topology: 'RADIAL' | 'RING_FINAL';
  readonly ringFinalEligible: boolean;
  readonly designCurrentWithinRating: boolean;
  readonly pass: boolean;
}

export function checkIz(input: CheckIzInput): CheckIzResult {
  const topology = input.topology ?? 'RADIAL';
  assertSafeInt(input.ratingA, 'checkIz.ratingA');
  if (input.designCurrentMa !== undefined) {
    assertSafeInt(input.designCurrentMa, 'checkIz.designCurrentMa');
  }

  const itMa = cccRowForCsa(input.csaX10).base_ma[input.refMethod];
  const computedIzMa = computeIzMa(input.csaX10, input.refMethod, input.caBps, input.cgBps);
  const ringFinalEligible =
    topology !== 'RING_FINAL' || (input.csaX10 >= 25 && input.ratingA > 0 && input.ratingA <= 32);
  const required = ringFinalEligible
    ? izRequiredMa(input.ratingA, topology)
    : input.ratingA * 1000;
  const designCurrentWithinRating =
    input.designCurrentMa === undefined || input.designCurrentMa <= input.ratingA * 1000;
  const pass = ringFinalEligible && designCurrentWithinRating && computedIzMa >= required;

  return {
    itMa,
    izMa: computedIzMa,
    requiredIzMa: required,
    topology,
    ringFinalEligible,
    designCurrentWithinRating,
    pass,
  };
}

// ---------------------------------------------------------------------------
// 12.7 Conduit, Wire & Box Geometry (38 + 10 = 48 mm)
// ---------------------------------------------------------------------------

export function areaE4Mm2(dCmm: number): number {
  assertSafeInt(dCmm, 'areaE4Mm2.dCmm');
  if (dCmm < 0) {
    throw new RangeError(`NEGATIVE_DIAMETER_CMM:${String(dCmm)}`);
  }
  return Number((BigInt(dCmm) * BigInt(dCmm) * 7854n) / 10000n);
}

export function fillBps(sumAreaE4: number, innerCmm: number): number {
  assertSafeInt(sumAreaE4, 'fillBps.sumAreaE4');
  const innerArea = areaE4Mm2(innerCmm);
  if (innerArea <= 0) {
    throw new RangeError('CONDUIT_INNER_AREA_ZERO');
  }
  return Number((BigInt(sumAreaE4) * 10000n) / BigInt(innerArea));
}

export interface WireGeomRow {
  readonly table_id: 'WIRE_GEOM';
  readonly table_row: string;
  readonly csa_x10: CsaX10;
  readonly outer_cmm: number;
  readonly area_e4mm2: number;
  readonly cable_factor: number;
  readonly conductor_volume_mm3: number;
}

export const WIRE_GEOM: ReadonlyArray<WireGeomRow> = Object.freeze([
  {
    table_id: 'WIRE_GEOM',
    table_row: '1.0',
    csa_x10: 10,
    outer_cmm: 280,
    area_e4mm2: areaE4Mm2(280),
    cable_factor: 16,
    conductor_volume_mm3: 18000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '1.5',
    csa_x10: 15,
    outer_cmm: 300,
    area_e4mm2: areaE4Mm2(300),
    cable_factor: 22,
    conductor_volume_mm3: 22000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '2.5',
    csa_x10: 25,
    outer_cmm: 390,
    area_e4mm2: areaE4Mm2(390),
    cable_factor: 30,
    conductor_volume_mm3: 30000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '4.0',
    csa_x10: 40,
    outer_cmm: 450,
    area_e4mm2: areaE4Mm2(450),
    cable_factor: 43,
    conductor_volume_mm3: 42000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '6.0',
    csa_x10: 60,
    outer_cmm: 520,
    area_e4mm2: areaE4Mm2(520),
    cable_factor: 58,
    conductor_volume_mm3: 56000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '10.0',
    csa_x10: 100,
    outer_cmm: 670,
    area_e4mm2: areaE4Mm2(670),
    cable_factor: 105,
    conductor_volume_mm3: 90000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '16.0',
    csa_x10: 160,
    outer_cmm: 790,
    area_e4mm2: areaE4Mm2(790),
    cable_factor: 145,
    conductor_volume_mm3: 140000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '25.0',
    csa_x10: 250,
    outer_cmm: 970,
    area_e4mm2: areaE4Mm2(970),
    cable_factor: 217,
    conductor_volume_mm3: 210000,
  },
  {
    table_id: 'WIRE_GEOM',
    table_row: '35.0',
    csa_x10: 350,
    outer_cmm: 1090,
    area_e4mm2: areaE4Mm2(1090),
    cable_factor: 280,
    conductor_volume_mm3: 280000,
  },
]);

export const CABLE_GEOM_PVC_SINGLE = WIRE_GEOM;

export interface ConduitGeomRow {
  readonly table_id: 'CONDUIT_GEOM';
  readonly table_row: string;
  readonly diameter_mm: ConduitDiameterMm;
  readonly inner_cmm: Readonly<Record<ConduitMaterial, number>>;
  readonly inner_area_e4mm2: Readonly<Record<ConduitMaterial, number>>;
  readonly conduit_factor_straight: number;
  readonly conduit_factor: number;
}

export const CONDUIT_GEOM: ReadonlyArray<ConduitGeomRow> = Object.freeze([
  {
    table_id: 'CONDUIT_GEOM',
    table_row: 'D16',
    diameter_mm: 16,
    inner_cmm: { FLEX_CORRUGATED: 1070, RIGID_PVC: 1360 },
    inner_area_e4mm2: { FLEX_CORRUGATED: areaE4Mm2(1070), RIGID_PVC: areaE4Mm2(1360) },
    conduit_factor_straight: 290,
    conduit_factor: 290,
  },
  {
    table_id: 'CONDUIT_GEOM',
    table_row: 'D20',
    diameter_mm: 20,
    inner_cmm: { FLEX_CORRUGATED: 1420, RIGID_PVC: 1740 },
    inner_area_e4mm2: { FLEX_CORRUGATED: areaE4Mm2(1420), RIGID_PVC: areaE4Mm2(1740) },
    conduit_factor_straight: 460,
    conduit_factor: 460,
  },
  {
    table_id: 'CONDUIT_GEOM',
    table_row: 'D25',
    diameter_mm: 25,
    inner_cmm: { FLEX_CORRUGATED: 1860, RIGID_PVC: 2260 },
    inner_area_e4mm2: { FLEX_CORRUGATED: areaE4Mm2(1860), RIGID_PVC: areaE4Mm2(2260) },
    conduit_factor_straight: 800,
    conduit_factor: 800,
  },
  {
    table_id: 'CONDUIT_GEOM',
    table_row: 'D32',
    diameter_mm: 32,
    inner_cmm: { FLEX_CORRUGATED: 2440, RIGID_PVC: 2940 },
    inner_area_e4mm2: { FLEX_CORRUGATED: areaE4Mm2(2440), RIGID_PVC: areaE4Mm2(2940) },
    conduit_factor_straight: 1400,
    conduit_factor: 1400,
  },
]);

export const BENDS_FACTOR_BPS: Readonly<Record<0 | 1 | 2, Bps10k>> = Object.freeze({
  0: 10000,
  1: 8500,
  2: 7000,
});

export const FILL_LIMIT_BPS = Object.freeze({
  DEFAULT: 4000,
  STRAIGHT_SHORT: 4500,
  TRAY_TRUNKING: 4500,
} as const);

export const STRAIGHT_SHORT_MAX_MM = 3000 as const;
export const LONG_RUN_MM = 10000 as const;
export const MAX_BENDS_90_WITHOUT_PULL_BOX = 2 as const;

export function wireGeomForCsa(csaX10: CsaX10): WireGeomRow {
  const row = WIRE_GEOM.find((r) => r.csa_x10 === csaX10);
  if (row === undefined) {
    throw new RangeError(`UNSUPPORTED_CSA_X10:${String(csaX10)}`);
  }
  return row;
}

export function conduitGeomForDiameter(diameterMm: ConduitDiameterMm): ConduitGeomRow {
  const row = CONDUIT_GEOM.find((r) => r.diameter_mm === diameterMm);
  if (row === undefined) {
    throw new RangeError(`UNSUPPORTED_CONDUIT_DIAMETER:${String(diameterMm)}`);
  }
  return row;
}

export function conduitFillLimitBps(lengthMm: number, bends90Count: number): Bps10k {
  assertSafeInt(lengthMm, 'conduitFillLimitBps.lengthMm');
  assertSafeInt(bends90Count, 'conduitFillLimitBps.bends90Count');
  if (bends90Count === 0 && lengthMm <= STRAIGHT_SHORT_MAX_MM) {
    return FILL_LIMIT_BPS.STRAIGHT_SHORT;
  }
  return FILL_LIMIT_BPS.DEFAULT;
}

export function computeConduitFillBps(
  wires: ReadonlyArray<{ readonly csa_x10: CsaX10; readonly count?: number | undefined }>,
  diameterMm: ConduitDiameterMm,
  material: ConduitMaterial,
): number {
  const conduit = conduitGeomForDiameter(diameterMm);
  const innerArea = conduit.inner_area_e4mm2[material];
  let sumArea = 0n;
  for (const w of wires) {
    const count = w.count ?? 1;
    assertSafeInt(count, 'computeConduitFillBps.count');
    if (count < 0) {
      throw new RangeError('NEGATIVE_WIRE_COUNT');
    }
    const wg = wireGeomForCsa(w.csa_x10);
    sumArea += BigInt(wg.area_e4mm2) * BigInt(count);
  }
  return Number((sumArea * 10000n) / BigInt(innerArea));
}

export const BOX_GEOM = Object.freeze({
  INNER_AREA_MM2_PER_GANG: 4900,
  BASE_SHELL_MM: 38,
  MODULAR_INSERT_MM: 10,
  BASE_EFFECTIVE_DEPTH_MM: 48,
  RING_MM: 10,
  MAX_RINGS: 2,
  SMART_MODULE_MIN_RINGS: 1,
  ENTRY_PITCH_MM: 22,
  ENTRY_EDGE_MARGIN_MM: 10,
  DEFAULT_D16_COLLECTOR_ENTRY_AREA_MM2: 400,
} as const);

export const BOX_COMPONENT_VOLUMES_MM3 = Object.freeze({
  CONDUCTOR_10: 18000,
  CONDUCTOR_15: 22000,
  CONDUCTOR_25: 30000,
  CONDUCTOR_40: 42000,
  CONDUCTOR_60: 56000,
  WAGO_221_3W: 14000,
  WAGO_221_5W: 20000,
  MODULAR_MECHANISM: 25000,
  PUSH_MECHANISM: 25000,
  DIMMER_MECHANISM: 40000,
  SHELLY_PLUS_1PM: 55000,
  SHELLY_PLUS_2PM: 70000,
  SHELLY_DIMMER_2: 70000,
} as const);

export function effectiveDepthMm(rings: 0 | 1 | 2): 48 | 58 | 68 {
  if (rings === 0) return 48;
  if (rings === 1) return 58;
  return 68;
}

export function boxCapacityMm3(gangs: number, rings: 0 | 1 | 2): number {
  assertSafeInt(gangs, 'boxCapacityMm3.gangs');
  if (gangs < 1 || gangs > 6) {
    throw new RangeError(`INVALID_GANG_COUNT:${String(gangs)}`);
  }
  return gangs * BOX_GEOM.INNER_AREA_MM2_PER_GANG * effectiveDepthMm(rings);
}

export function collectorEntriesCapacity(
  sidesMm: readonly [number, number, number, number],
  stairCollectorFillHeadroomBps = 0,
): number {
  assertSafeInt(stairCollectorFillHeadroomBps, 'collectorEntriesCapacity.headroomBps');
  if (stairCollectorFillHeadroomBps < 0) {
    throw new RangeError('NEGATIVE_HEADROOM_BPS');
  }
  let rawEntries = 0;
  for (const side of sidesMm) {
    assertSafeInt(side, 'collectorEntriesCapacity.side');
    const usable = side - 2 * BOX_GEOM.ENTRY_EDGE_MARGIN_MM;
    if (usable > 0) {
      rawEntries += divFloorInt(usable, BOX_GEOM.ENTRY_PITCH_MM);
    }
  }
  if (stairCollectorFillHeadroomBps === 0) {
    return rawEntries;
  }
  return Number((BigInt(rawEntries) * 10000n) / BigInt(10000 + stairCollectorFillHeadroomBps));
}

export function computeStairCollectorRequiredAreaMm2(
  stepCount: number,
  stairCollectorFillHeadroomBps: number,
  entryAreaMm2: number = BOX_GEOM.DEFAULT_D16_COLLECTOR_ENTRY_AREA_MM2,
): number {
  assertSafeInt(stepCount, 'computeStairCollectorRequiredAreaMm2.stepCount');
  assertSafeInt(stairCollectorFillHeadroomBps, 'computeStairCollectorRequiredAreaMm2.headroomBps');
  assertSafeInt(entryAreaMm2, 'computeStairCollectorRequiredAreaMm2.entryAreaMm2');
  if (stepCount < 0 || stairCollectorFillHeadroomBps < 0 || entryAreaMm2 <= 0) {
    throw new RangeError('INVALID_STAIR_COLLECTOR_INPUT');
  }
  return Number(
    divCeilBig(
      BigInt(stepCount) * BigInt(entryAreaMm2) * BigInt(10000 + stairCollectorFillHeadroomBps),
      10000n,
    ),
  );
}

// ---------------------------------------------------------------------------
// Bus, LED, Isolator & Cyprus TT Earthing Constants (12.7 & 12.9)
// ---------------------------------------------------------------------------

export const BUS_LIMITS = Object.freeze({
  DALI: Object.freeze({
    MAX_DEVICES: 64,
    WARN_DEVICES: 56,
    MAX_CURRENT_MA: 250,
    MAX_DROP_MV: 2000,
    MAX_DROP_UV: 2_000_000,
    DEFAULT_LEG_MAX_MM: 10000,
    DEFAULT_TREE_DEPTH_MAX: 2,
    SHARED_LV_SPUR_MAX_MM: 5000,
    MAX_LEN_MM_BY_CSA: Object.freeze({ 10: 200000, 15: 300000 } as const),
  }),
  KNX: Object.freeze({
    MAX_DEVICES: 64,
    WARN_DEVICES: 56,
    PSU_TO_DEVICE_MM: 350000,
    DEVICE_TO_DEVICE_MM: 700000,
    SEGMENT_TOTAL_MM: 1000000,
  }),
} as const);

export const LED_FEED_LIMIT_MM = Object.freeze({
  12: 3000,
  24: 5000,
  48: 10000,
} as const);

export const LED_DRIVER_RATINGS_W = Object.freeze([35, 60, 100, 150, 200, 240, 320] as const);

export const ISOLATOR_SELECTION = Object.freeze({
  FCU_3A_MAX_W: 690,
  FCU_13A_MAX_W: 2990,
  FCU_3A_MAX_MA: 3000,
  FCU_13A_MAX_MA: 13000,
  DP_20A_MAX_MA: 20000,
  DP_32A_MAX_MA: 32000,
  DP_45A_MAX_MA: 45000,
} as const);

export const SPARE_WAYS_BPS = 2000 as const;

export const TT_RA_MAX_MILLIOHM: Readonly<Record<100 | 300 | 500, number>> = Object.freeze({
  100: 500000,
  300: 166666,
  500: 100000,
});

export function ttMaxRaMilliohm(idnMa: number): number {
  assertSafeInt(idnMa, 'ttMaxRaMilliohm.idnMa');
  if (idnMa <= 0) {
    throw new RangeError(`INVALID_RCD_IDN_MA:${String(idnMa)}`);
  }
  return divFloorInt(50_000_000, idnMa);
}

const CY_BS7671_CANONICAL_TABLES = Object.freeze({
  CONDUCTOR_COLOURS,
  DEFAULT_CSA_X10,
  CSA_LADDER,
  DC_CSA_LADDER,
  PROTECTIVE_RATINGS_A,
  NOMINAL_U0_MV,
  VD_LIMIT_BPS,
  RHO_CU_70C_UOHM_MM2_PER_M,
  RHO_CU_DALI_UOHM_MM2_PER_M,
  VD_AC_PER_AM,
  CCC_PVC70_CU_2L,
  CA_PVC70,
  CYPRUS_AMBIENT_C,
  CG_ENCLOSED,
  CG_TRAY_TOUCHING,
  RING_MIN_IZ_BPS,
  WIRE_GEOM,
  CONDUIT_GEOM,
  BENDS_FACTOR_BPS,
  FILL_LIMIT_BPS,
  STRAIGHT_SHORT_MAX_MM,
  LONG_RUN_MM,
  MAX_BENDS_90_WITHOUT_PULL_BOX,
  BOX_GEOM,
  BOX_COMPONENT_VOLUMES_MM3,
  BUS_LIMITS,
  LED_FEED_LIMIT_MM,
  LED_DRIVER_RATINGS_W,
  ISOLATOR_SELECTION,
  SPARE_WAYS_BPS,
  TT_RA_MAX_MILLIOHM,
});

// @invariant [INV-03]
export const CY_BS7671_MODULE_HASH: string = computeSnapshotPayloadHash({
  module_version: MODULE_VERSION,
  tables: CY_BS7671_CANONICAL_TABLES,
});

// ---------------------------------------------------------------------------
// 12.8 Tails, Waste Factors & Length Formulas (RulesParameters-driven)
// ---------------------------------------------------------------------------

export interface LengthFormulaConfig {
  readonly tailDbMm: number;
  readonly tailLedCabinetMm: number;
  readonly tailBoxMm: number;
  readonly tailFixtureMm: number;
  readonly engineeringLengthFactorBps: bigint;
  readonly bomCableWasteFactorBps: bigint;
  readonly bomConduitWasteFactorBps: bigint;
  readonly coilLengthMm: number;
}

/**
 * Isolated reference seed for unit examples in `01 §12.12`.
 * Production solver paths must pass `RulesParameters` / `lengthConfigFromRules(rules)` ([CTR-08]).
 */
export const LENGTH_FORMULA_SEED: LengthFormulaConfig = Object.freeze({
  tailDbMm: 1500,
  tailLedCabinetMm: 500,
  tailBoxMm: 300,
  tailFixtureMm: 400,
  engineeringLengthFactorBps: 10500n,
  bomCableWasteFactorBps: 11200n,
  bomConduitWasteFactorBps: 11000n,
  coilLengthMm: 100000,
});

// @contract [CTR-08]
export function lengthConfigFromRules(rules: RulesParameters): LengthFormulaConfig {
  assertSafeInt(rules.tail_lengths_mm.db_mm, 'tail_lengths_mm.db_mm');
  assertSafeInt(rules.tail_lengths_mm.led_cabinet_mm, 'tail_lengths_mm.led_cabinet_mm');
  assertSafeInt(rules.tail_lengths_mm.box_mm, 'tail_lengths_mm.box_mm');
  assertSafeInt(rules.tail_lengths_mm.fixture_mm, 'tail_lengths_mm.fixture_mm');
  assertSafeInt(
    rules.waste_factors_bps.engineering_length_factor_bps,
    'waste_factors_bps.engineering_length_factor_bps',
  );
  assertSafeInt(
    rules.waste_factors_bps.bom_cable_waste_factor_bps,
    'waste_factors_bps.bom_cable_waste_factor_bps',
  );
  assertSafeInt(
    rules.waste_factors_bps.bom_conduit_waste_factor_bps,
    'waste_factors_bps.bom_conduit_waste_factor_bps',
  );
  assertSafeInt(rules.waste_factors_bps.coil_length_mm, 'waste_factors_bps.coil_length_mm');

  return {
    tailDbMm: rules.tail_lengths_mm.db_mm,
    tailLedCabinetMm: rules.tail_lengths_mm.led_cabinet_mm,
    tailBoxMm: rules.tail_lengths_mm.box_mm,
    tailFixtureMm: rules.tail_lengths_mm.fixture_mm,
    engineeringLengthFactorBps: BigInt(rules.waste_factors_bps.engineering_length_factor_bps),
    bomCableWasteFactorBps: BigInt(rules.waste_factors_bps.bom_cable_waste_factor_bps),
    bomConduitWasteFactorBps: BigInt(rules.waste_factors_bps.bom_conduit_waste_factor_bps),
    coilLengthMm: rules.waste_factors_bps.coil_length_mm,
  };
}

function resolveLengthConfig(cfg: LengthFormulaConfig | RulesParameters): LengthFormulaConfig {
  if ('tail_lengths_mm' in cfg) {
    return lengthConfigFromRules(cfg);
  }
  return cfg;
}

export type CableEndKind = 'DB' | 'LED_CABINET' | 'BOX' | 'FIXTURE' | 'EXTERNAL';

export function tailLengthForEndMm(
  endKind: CableEndKind,
  cfg: LengthFormulaConfig | RulesParameters,
): number {
  const f = resolveLengthConfig(cfg);
  switch (endKind) {
    case 'DB':
      return f.tailDbMm;
    case 'LED_CABINET':
      return f.tailLedCabinetMm;
    case 'BOX':
      return f.tailBoxMm;
    case 'FIXTURE':
      return f.tailFixtureMm;
    case 'EXTERNAL':
      return 0;
  }
}

export function lEngMm(lRawMm: number, cfg: LengthFormulaConfig | RulesParameters): number {
  assertSafeInt(lRawMm, 'lEngMm.lRawMm');
  if (lRawMm < 0) {
    throw new RangeError(`NEGATIVE_LENGTH_MM:${String(lRawMm)}`);
  }
  const f = resolveLengthConfig(cfg);
  return Number(divCeilBig(BigInt(lRawMm) * f.engineeringLengthFactorBps, 10000n));
}

export function lBomCableMm(lRawMm: number, cfg: LengthFormulaConfig | RulesParameters): number {
  assertSafeInt(lRawMm, 'lBomCableMm.lRawMm');
  if (lRawMm < 0) {
    throw new RangeError(`NEGATIVE_LENGTH_MM:${String(lRawMm)}`);
  }
  const f = resolveLengthConfig(cfg);
  return Number(divCeilBig(BigInt(lRawMm) * f.bomCableWasteFactorBps, 10000n));
}

export function lBomConduitMm(lMm: number, cfg: LengthFormulaConfig | RulesParameters): number {
  assertSafeInt(lMm, 'lBomConduitMm.lMm');
  if (lMm < 0) {
    throw new RangeError(`NEGATIVE_LENGTH_MM:${String(lMm)}`);
  }
  const f = resolveLengthConfig(cfg);
  return Number(divCeilBig(BigInt(lMm) * f.bomConduitWasteFactorBps, 10000n));
}

export function coils(totalMm: number, cfg: LengthFormulaConfig | RulesParameters): number {
  assertSafeInt(totalMm, 'coils.totalMm');
  if (totalMm < 0) {
    throw new RangeError(`NEGATIVE_LENGTH_MM:${String(totalMm)}`);
  }
  const f = resolveLengthConfig(cfg);
  return divCeilInt(totalMm, f.coilLengthMm);
}

// ---------------------------------------------------------------------------
// S11 Box Volume & EXT_RING_10MM Calculation (01 §3.1, §11.5 S11, §12.7)
// ---------------------------------------------------------------------------

export interface BoxVolumeClaimInput {
  readonly box_id: string;
  readonly gangs: number;
  readonly base_shell_mm?: 38 | undefined;
  readonly modular_insert_mm?: 10 | undefined;
  readonly mechanisms: ReadonlyArray<{
    readonly mechanism_key: string;
    readonly volume_mm3: number;
  }>;
  readonly devices: ReadonlyArray<{
    readonly device_key: string;
    readonly volume_mm3: number;
  }>;
  readonly conductors: ReadonlyArray<{
    readonly csa_x10: CsaX10;
    readonly count: number;
  }>;
  readonly transit_wago_count: number;
  readonly embedded_smart_module?: EmbeddedSmartModule | undefined;
  readonly has_dimmer_mechanism: boolean;
  readonly entries_required?: number | undefined;
  readonly wall_type: 'MASONRY' | 'DRYWALL';
  readonly z_top_mm?: number | undefined;
}

export interface BoxVolumeResolution {
  readonly box_id: string;
  readonly required_volume_mm3: number;
  readonly capacity_volume_mm3: number;
  readonly rings: 0 | 1 | 2 | null;
  readonly effective_depth_mm: 48 | 58 | 68 | null;
  readonly exceeded: boolean;
  readonly blocking: boolean;
  readonly field_resolution: 'ON_SITE' | null;
  readonly alerts: readonly string[];
}

export function computeBoxVolumeAndRings(
  claim: BoxVolumeClaimInput,
  wagoKind: 'WAGO_221_3W' | 'WAGO_221_5W' = 'WAGO_221_3W',
): BoxVolumeResolution {
  assertSafeInt(claim.gangs, 'computeBoxVolumeAndRings.gangs');
  assertSafeInt(claim.transit_wago_count, 'computeBoxVolumeAndRings.transit_wago_count');
  if (claim.gangs < 1 || claim.gangs > 6) {
    throw new RangeError(`INVALID_GANG_COUNT:${String(claim.gangs)}`);
  }
  if (claim.transit_wago_count < 0) {
    throw new RangeError(`NEGATIVE_TRANSIT_WAGO_COUNT:${String(claim.transit_wago_count)}`);
  }

  let required = 0;
  for (const m of claim.mechanisms) {
    assertSafeInt(m.volume_mm3, 'mechanism.volume_mm3');
    if (m.volume_mm3 < 0) {
      throw new RangeError('NEGATIVE_MECHANISM_VOLUME');
    }
    required += m.volume_mm3;
  }

  let smartModuleAlreadyInDevices = false;
  for (const d of claim.devices) {
    assertSafeInt(d.volume_mm3, 'device.volume_mm3');
    if (d.volume_mm3 < 0) {
      throw new RangeError('NEGATIVE_DEVICE_VOLUME');
    }
    if (claim.embedded_smart_module !== undefined && d.device_key === claim.embedded_smart_module) {
      smartModuleAlreadyInDevices = true;
    }
    required += d.volume_mm3;
  }

  if (claim.embedded_smart_module !== undefined && !smartModuleAlreadyInDevices) {
    required += BOX_COMPONENT_VOLUMES_MM3[claim.embedded_smart_module];
  }

  for (const c of claim.conductors) {
    assertSafeInt(c.count, 'conductor.count');
    if (c.count < 0) {
      throw new RangeError('NEGATIVE_CONDUCTOR_COUNT');
    }
    required += c.count * wireGeomForCsa(c.csa_x10).conductor_volume_mm3;
  }

  required += claim.transit_wago_count * BOX_COMPONENT_VOLUMES_MM3[wagoKind];

  const minRings: 0 | 1 =
    claim.embedded_smart_module !== undefined || claim.has_dimmer_mechanism
      ? BOX_GEOM.SMART_MODULE_MIN_RINGS
      : 0;

  const candidateRings: ReadonlyArray<0 | 1 | 2> = minRings === 1 ? [1, 2] : [0, 1, 2];
  let chosenRings: 0 | 1 | 2 | null = null;
  for (const r of candidateRings) {
    if (boxCapacityMm3(claim.gangs, r) >= required) {
      chosenRings = r;
      break;
    }
  }

  const fieldResolution: 'ON_SITE' | null = claim.wall_type === 'DRYWALL' ? 'ON_SITE' : null;
  const alerts: string[] = [];

  if (chosenRings === null) {
    alerts.push('BOX_VOLUME_EXCEEDED');
    if (fieldResolution === 'ON_SITE') {
      alerts.push('THIN_PARTITION_ON_SITE_DECISION');
    }
    return {
      box_id: claim.box_id,
      required_volume_mm3: required,
      capacity_volume_mm3: boxCapacityMm3(claim.gangs, 2),
      rings: null,
      effective_depth_mm: null,
      exceeded: true,
      blocking: true,
      field_resolution: fieldResolution,
      alerts,
    };
  }

  if (chosenRings > 0) {
    alerts.push('BOX_RING_ADDED');
  }
  if (fieldResolution === 'ON_SITE') {
    alerts.push('THIN_PARTITION_ON_SITE_DECISION');
  }

  return {
    box_id: claim.box_id,
    required_volume_mm3: required,
    capacity_volume_mm3: boxCapacityMm3(claim.gangs, chosenRings),
    rings: chosenRings,
    effective_depth_mm: effectiveDepthMm(chosenRings),
    exceeded: false,
    blocking: false,
    field_resolution: fieldResolution,
    alerts,
  };
}

// ---------------------------------------------------------------------------
// S13 Mandatory Local Isolation Selection (01 §6.2.1, §11.5 S13)
// ---------------------------------------------------------------------------

export interface LocalIsolatorClaimSlice {
  readonly watts: number;
  readonly local_isolator: {
    readonly appliance_node_id: string;
    readonly appliance_kind: string;
    readonly ib_ma: number;
    readonly power_source: 'DEDICATED_DB_WAY' | 'LIGHT_LINE' | 'SOCKET_GROUP';
    readonly existing_isolator_node_id: string | null;
    readonly exemption?: 'NONE' | 'WC_FAN_PERM_LIVE_GANG' | undefined;
  } | null;
}

export interface LocalIsolatorSelectionResult {
  readonly action:
    | 'NOT_APPLICABLE'
    | 'AUTO_ADDED'
    | 'EXISTING_NODE'
    | 'EXEMPT_PERM_LIVE_GANG'
    | 'MISSING_PERM_LIVE_GANG'
    | 'ENGINEER_REQUIRED';
  readonly isolator_type: IsolatorType | null;
  readonly isolatorSku: string | null;
  readonly blocking: boolean;
  readonly alerts: readonly string[];
}

function defaultSkuForIsolatorType(type: IsolatorType): string {
  switch (type) {
    case 'FCU_3A_SW':
      return 'ISOLATOR_FCU_3A_SW';
    case 'FCU_13A_SW':
      return 'ISOLATOR_FCU_13A_SW';
    case 'DP_20A':
      return 'ISOLATOR_DP_20A_NEON';
    case 'DP_32A':
      return 'ISOLATOR_DP_32A_NEON';
    case 'DP_45A':
      return 'ISOLATOR_DP_45A_NEON';
  }
}

function classifyIsolatorByWattsAndIb(watts: number, ibMa: number): IsolatorType | null {
  assertSafeInt(watts, 'selectLocalIsolator.watts');
  assertSafeInt(ibMa, 'selectLocalIsolator.ib_ma');
  if (watts < 0 || ibMa < 0) {
    throw new RangeError('NEGATIVE_ISOLATOR_LOAD');
  }
  const effectiveIbMa = Math.max(ibMa, divCeilInt(watts * 1000, 230));
  if (watts <= ISOLATOR_SELECTION.FCU_3A_MAX_W && effectiveIbMa <= ISOLATOR_SELECTION.FCU_3A_MAX_MA) {
    return 'FCU_3A_SW';
  }
  if (watts <= ISOLATOR_SELECTION.FCU_13A_MAX_W && effectiveIbMa <= ISOLATOR_SELECTION.FCU_13A_MAX_MA) {
    return 'FCU_13A_SW';
  }
  if (effectiveIbMa <= ISOLATOR_SELECTION.DP_20A_MAX_MA) {
    return 'DP_20A';
  }
  if (effectiveIbMa <= ISOLATOR_SELECTION.DP_32A_MAX_MA) {
    return 'DP_32A';
  }
  if (effectiveIbMa <= ISOLATOR_SELECTION.DP_45A_MAX_MA) {
    return 'DP_45A';
  }
  return null;
}

export function selectLocalIsolator(
  claim: LocalIsolatorClaimSlice,
  hasPermLiveSwitchGang = false,
): LocalIsolatorSelectionResult {
  if (claim.local_isolator === null) {
    return {
      action: 'NOT_APPLICABLE',
      isolator_type: null,
      isolatorSku: null,
      blocking: false,
      alerts: [],
    };
  }

  const iso = claim.local_isolator;
  const exemption = iso.exemption ?? 'NONE';

  if (exemption === 'WC_FAN_PERM_LIVE_GANG') {
    if (hasPermLiveSwitchGang) {
      return {
        action: 'EXEMPT_PERM_LIVE_GANG',
        isolator_type: null,
        isolatorSku: null,
        blocking: false,
        alerts: [],
      };
    }
    return {
      action: 'MISSING_PERM_LIVE_GANG',
      isolator_type: null,
      isolatorSku: null,
      blocking: true,
      alerts: ['LOCAL_ISOLATOR_MISSING'],
    };
  }

  const selectedType = classifyIsolatorByWattsAndIb(claim.watts, iso.ib_ma);
  if (selectedType === null) {
    return {
      action: 'ENGINEER_REQUIRED',
      isolator_type: null,
      isolatorSku: null,
      blocking: true,
      alerts: ['DEDICATED_ISOLATOR_ENGINEER_REQUIRED'],
    };
  }

  const selectedSku = defaultSkuForIsolatorType(selectedType);

  if (iso.existing_isolator_node_id !== null) {
    return {
      action: 'EXISTING_NODE',
      isolator_type: selectedType,
      isolatorSku: selectedSku,
      blocking: false,
      alerts: [],
    };
  }

  return {
    action: 'AUTO_ADDED',
    isolator_type: selectedType,
    isolatorSku: selectedSku,
    blocking: false,
    alerts: ['LOCAL_ISOLATOR_AUTO_ADDED'],
  };
}

// ---------------------------------------------------------------------------
// S15.1 & S15.2 Deterministic DALI and KNX Bus Segment Validators (01 §7.3.4, §7.4.3)
// ---------------------------------------------------------------------------

export interface BusValidationAlert {
  readonly code: string;
  readonly solver_alert_key: string;
  readonly severity: 'INFO' | 'WARN' | 'ERROR';
  readonly blocking: boolean;
  readonly detail: string;
}

export interface DaliSegmentVertex {
  readonly id: string;
  readonly room_id?: string | undefined;
}

export interface DaliSegmentEdge {
  readonly id: string;
  readonly from_vertex_id: string;
  readonly to_vertex_id: string;
  readonly length_mm: number;
  readonly csa_x10: DaliCsaX10;
  readonly shares_lv_conduit?: boolean | undefined;
  readonly insulation_rating_ok?: boolean | undefined;
}

export interface DaliSegmentDevice {
  readonly id: string;
  readonly vertex_id: string;
  readonly role: 'PSU' | 'DEVICE' | 'GATEWAY' | 'DRIVER' | 'ACTUATOR';
  readonly bus_current_ma: number;
  readonly addresses_used?: number | undefined;
  readonly manual_address?: number | null | undefined;
}

export interface DaliSegmentInput {
  readonly segment_key: string;
  readonly vertices: readonly DaliSegmentVertex[];
  readonly edges: readonly DaliSegmentEdge[];
  readonly devices: readonly DaliSegmentDevice[];
  readonly manual_address_reserve?: number | undefined;
  readonly dali_leg_max_mm?: number | undefined;
  readonly dali_tree_depth_max?: number | undefined;
}

export interface DaliValidationResult {
  readonly segment_key: string;
  readonly pass: boolean;
  readonly blocking: boolean;
  readonly topology: 'EMPTY' | 'LINE' | 'TREE_SHALLOW' | 'INVALID';
  readonly metrics: {
    readonly addresses_used: number;
    readonly bus_current_ma: number;
    readonly max_path_length_mm: number;
    readonly drop_uv: number;
    readonly drop_mv: number;
    readonly tree_depth: number;
  };
  readonly alerts: readonly BusValidationAlert[];
}

interface AdjNeighbor {
  readonly edgeId: string;
  readonly to: string;
  readonly lengthMm: number;
  readonly csaX10: number;
}

function compareStrLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function analyzeUndirectedGraph(
  vertexIds: readonly string[],
  edges: ReadonlyArray<{
    readonly id: string;
    readonly from_vertex_id: string;
    readonly to_vertex_id: string;
    readonly length_mm: number;
    readonly csa_x10?: number | undefined;
  }>,
): {
  readonly sortedVertices: readonly string[];
  readonly adj: ReadonlyMap<string, readonly AdjNeighbor[]>;
  readonly components: number;
  readonly hasCycle: boolean;
} {
  const vSet = new Set<string>(vertexIds);
  for (const e of edges) {
    assertSafeInt(e.length_mm, `edge(${e.id}).length_mm`);
    if (e.length_mm < 0) {
      throw new RangeError(`NEGATIVE_BUS_EDGE_LENGTH:${e.id}`);
    }
    vSet.add(e.from_vertex_id);
    vSet.add(e.to_vertex_id);
  }
  const sortedVertices = [...vSet].sort(compareStrLex);
  const rawAdj = new Map<string, AdjNeighbor[]>();
  for (const v of sortedVertices) {
    rawAdj.set(v, []);
  }

  let hasSelfLoop = false;
  for (const e of edges) {
    if (e.from_vertex_id === e.to_vertex_id) {
      hasSelfLoop = true;
    }
    const csa = e.csa_x10 ?? 10;
    rawAdj.get(e.from_vertex_id)!.push({
      edgeId: e.id,
      to: e.to_vertex_id,
      lengthMm: e.length_mm,
      csaX10: csa,
    });
    rawAdj.get(e.to_vertex_id)!.push({
      edgeId: e.id,
      to: e.from_vertex_id,
      lengthMm: e.length_mm,
      csaX10: csa,
    });
  }

  const adj = new Map<string, readonly AdjNeighbor[]>();
  for (const [v, list] of rawAdj.entries()) {
    list.sort((a, b) => compareStrLex(a.to, b.to) || compareStrLex(a.edgeId, b.edgeId));
    adj.set(v, list);
  }

  const visited = new Set<string>();
  let components = 0;
  let hasCycle = hasSelfLoop;

  for (const start of sortedVertices) {
    if (visited.has(start)) {
      continue;
    }
    components += 1;
    let componentVertices = 0;
    let componentDegreeSum = 0;
    const queue: string[] = [start];
    visited.add(start);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      componentVertices += 1;
      const neighbors = adj.get(curr) ?? [];
      componentDegreeSum += neighbors.length;
      for (const nb of neighbors) {
        if (!visited.has(nb.to)) {
          visited.add(nb.to);
          queue.push(nb.to);
        }
      }
    }

    const componentEdges = divFloorInt(componentDegreeSum, 2);
    if (componentEdges >= componentVertices) {
      hasCycle = true;
    }
  }

  return { sortedVertices, adj, components, hasCycle };
}

export function validateDaliSegment(input: DaliSegmentInput): DaliValidationResult {
  const manualReserve = input.manual_address_reserve ?? 0;
  const legMaxMm = input.dali_leg_max_mm ?? BUS_LIMITS.DALI.DEFAULT_LEG_MAX_MM;
  const treeDepthMax = input.dali_tree_depth_max ?? BUS_LIMITS.DALI.DEFAULT_TREE_DEPTH_MAX;
  assertSafeInt(manualReserve, 'validateDaliSegment.manual_address_reserve');
  assertSafeInt(legMaxMm, 'validateDaliSegment.dali_leg_max_mm');
  assertSafeInt(treeDepthMax, 'validateDaliSegment.dali_tree_depth_max');

  if (input.devices.length === 0 && input.edges.length === 0) {
    return {
      segment_key: input.segment_key,
      pass: true,
      blocking: false,
      topology: 'EMPTY',
      metrics: {
        addresses_used: 0,
        bus_current_ma: 0,
        max_path_length_mm: 0,
        drop_uv: 0,
        drop_mv: 0,
        tree_depth: 0,
      },
      alerts: [],
    };
  }

  const alerts: BusValidationAlert[] = [];
  const pushAlert = (
    code: string,
    solverAlertKey: string,
    severity: 'INFO' | 'WARN' | 'ERROR',
    blocking: boolean,
    detail: string,
  ): void => {
    if (!alerts.some((a) => a.code === code)) {
      alerts.push({ code, solver_alert_key: solverAlertKey, severity, blocking, detail });
    }
  };

  const roomByVertex = new Map<string, string | undefined>();
  for (const v of input.vertices) {
    roomByVertex.set(v.id, v.room_id);
  }

  const vertexSeed = [
    ...input.vertices.map((v) => v.id),
    ...input.devices.map((d) => d.vertex_id),
  ];
  const graph = analyzeUndirectedGraph(vertexSeed, input.edges);

  if (graph.components > 1) {
    pushAlert(
      'DALI_SEGMENT_DISCONNECTED',
      'DALI_TOPOLOGY_FORBIDDEN',
      'ERROR',
      true,
      `DALI segment '${input.segment_key}' has ${String(graph.components)} disconnected components`,
    );
  }

  const psus = input.devices.filter((d) => d.role === 'PSU');
  if (psus.length === 0) {
    pushAlert(
      'DALI_PSU_MISSING',
      'DALI_TOPOLOGY_FORBIDDEN',
      'ERROR',
      true,
      `DALI segment '${input.segment_key}' has no PSU`,
    );
  } else if (psus.length > 1) {
    pushAlert(
      'DALI_MULTIPLE_PSU',
      'DALI_TOPOLOGY_FORBIDDEN',
      'ERROR',
      true,
      `DALI segment '${input.segment_key}' has ${String(psus.length)} PSUs (strictly 1 allowed)`,
    );
  }

  if (graph.hasCycle) {
    pushAlert(
      'DALI_RING_TOPOLOGY_FORBIDDEN',
      'DALI_TOPOLOGY_FORBIDDEN',
      'ERROR',
      true,
      `DALI segment '${input.segment_key}' contains a closed loop / ring`,
    );
  }

  let addressesUsed = manualReserve;
  let busCurrentMa = 0;
  const seenManualAddresses = new Set<number>();
  for (const dev of input.devices) {
    assertSafeInt(dev.bus_current_ma, `daliDevice(${dev.id}).bus_current_ma`);
    if (dev.bus_current_ma < 0) {
      throw new RangeError(`NEGATIVE_BUS_CURRENT:${dev.id}`);
    }
    if (dev.manual_address !== undefined && dev.manual_address !== null) {
      assertSafeInt(dev.manual_address, `daliDevice(${dev.id}).manual_address`);
      if (dev.manual_address < 0 || dev.manual_address > 63) {
        pushAlert(
          'DALI_MANUAL_ADDRESS_OUT_OF_RANGE',
          'DALI_ADDRESS_LIMIT',
          'ERROR',
          true,
          `DALI device '${dev.id}' has out-of-range manual_address=${String(dev.manual_address)}`,
        );
      } else if (seenManualAddresses.has(dev.manual_address)) {
        pushAlert(
          'DALI_DUPLICATE_MANUAL_ADDRESS',
          'DALI_DUPLICATE_MANUAL_ADDRESS',
          'ERROR',
          true,
          `Duplicate manual_address=${String(dev.manual_address)} in DALI segment '${input.segment_key}'`,
        );
      } else {
        seenManualAddresses.add(dev.manual_address);
      }
    }
    const addr = dev.addresses_used ?? (dev.role === 'PSU' ? 0 : 1);
    assertSafeInt(addr, `daliDevice(${dev.id}).addresses_used`);
    addressesUsed += addr;
    if (dev.role !== 'PSU') {
      busCurrentMa += dev.bus_current_ma;
    }
  }

  if (addressesUsed > BUS_LIMITS.DALI.MAX_DEVICES) {
    pushAlert(
      'DALI_ADDRESS_LIMIT_EXCEEDED',
      'DALI_ADDRESS_LIMIT',
      'ERROR',
      true,
      `DALI addresses_used=${String(addressesUsed)} exceeds 64`,
    );
  } else if (addressesUsed >= BUS_LIMITS.DALI.WARN_DEVICES) {
    pushAlert(
      'DALI_ADDRESS_NEAR_LIMIT',
      'DALI_ADDRESS_NEAR_LIMIT',
      'WARN',
      false,
      `DALI addresses_used=${String(addressesUsed)} is near 64 limit`,
    );
  }

  if (busCurrentMa > BUS_LIMITS.DALI.MAX_CURRENT_MA) {
    pushAlert(
      'DALI_BUS_CURRENT_EXCEEDED',
      'DALI_CURRENT_LIMIT',
      'ERROR',
      true,
      `DALI bus_current_ma=${String(busCurrentMa)} exceeds 250 mA`,
    );
  }

  for (const edge of input.edges) {
    if (edge.csa_x10 !== 10 && edge.csa_x10 !== 15) {
      pushAlert(
        'DALI_CABLE_SECTION_UNSUPPORTED',
        'DALI_DROP_LIMIT',
        'ERROR',
        true,
        `DALI edge '${edge.id}' has unsupported csa_x10=${String(edge.csa_x10)}`,
      );
    }
    if (edge.shares_lv_conduit === true) {
      const ok =
        edge.length_mm <= BUS_LIMITS.DALI.SHARED_LV_SPUR_MAX_MM &&
        edge.insulation_rating_ok === true;
      if (!ok) {
        pushAlert(
          'DALI_SEGREGATION_VIOLATION',
          'DALI_TOPOLOGY_FORBIDDEN',
          'ERROR',
          true,
          `DALI edge '${edge.id}' violates 230V segregation rules`,
        );
      }
    }
  }

  let maxPathLengthMm = 0;
  let maxLoopResistanceUohm = 0n;
  let treeDepth = 0;
  let hasBranching = false;

  const rootVertex = psus[0]?.vertex_id ?? graph.sortedVertices[0];
  if (rootVertex !== undefined && !graph.hasCycle) {
    // Rooted tree traversal from PSU to evaluate tree depth, star legs, path length & resistance
    interface QueueState {
      readonly v: string;
      readonly parent: string | null;
      readonly pathLenMm: number;
      readonly pathResUohm: bigint;
      readonly minCsaOnPath: 10 | 15;
      readonly branchingsSoFar: number;
    }

    const q: QueueState[] = [
      {
        v: rootVertex,
        parent: null,
        pathLenMm: 0,
        pathResUohm: 0n,
        minCsaOnPath: 15,
        branchingsSoFar: 0,
      },
    ];

    while (q.length > 0) {
      const cur = q.shift()!;
      const neighbors = graph.adj.get(cur.v) ?? [];
      const deg = neighbors.length;
      const isBranch = deg >= 3;
      if (isBranch) {
        hasBranching = true;
      }
      const nextBranchings = cur.branchingsSoFar + (isBranch ? 1 : 0);

      const children = neighbors.filter((nb) => nb.to !== cur.parent);
      if (children.length === 0) {
        // Leaf
        if (cur.pathLenMm > maxPathLengthMm) {
          maxPathLengthMm = cur.pathLenMm;
        }
        if (cur.pathResUohm > maxLoopResistanceUohm) {
          maxLoopResistanceUohm = cur.pathResUohm;
        }
        if (cur.branchingsSoFar > treeDepth) {
          treeDepth = cur.branchingsSoFar;
        }
        const lenLimit = BUS_LIMITS.DALI.MAX_LEN_MM_BY_CSA[cur.minCsaOnPath];
        if (cur.pathLenMm > lenLimit) {
          pushAlert(
            'DALI_LENGTH_LIMIT_EXCEEDED',
            'DALI_DROP_LIMIT',
            'ERROR',
            true,
            `DALI path length ${String(cur.pathLenMm)} mm exceeds ${String(lenLimit)} mm`,
          );
        }
      }

      if (isBranch) {
        const branchRoom = roomByVertex.get(cur.v);
        for (const child of children) {
          // Follow leg if it leads directly to a leaf without further branching
          let legLen = child.lengthMm;
          let prev = cur.v;
          let node = child.to;
          let roomMismatch =
            branchRoom !== undefined &&
            roomByVertex.get(node) !== undefined &&
            roomByVertex.get(node) !== branchRoom;

          while (true) {
            const nodeNbs = graph.adj.get(node) ?? [];
            if (nodeNbs.length !== 2) {
              if (nodeNbs.length === 1 && (legLen > legMaxMm || roomMismatch)) {
                pushAlert(
                  'DALI_LONG_STAR_FORBIDDEN',
                  'DALI_TOPOLOGY_FORBIDDEN',
                  'ERROR',
                  true,
                  `DALI star leg from '${cur.v}' has length ${String(legLen)} mm (max ${String(legMaxMm)} mm, same room required)`,
                );
              }
              break;
            }
            const nextNb = nodeNbs.find((n) => n.to !== prev)!;
            legLen += nextNb.lengthMm;
            prev = node;
            node = nextNb.to;
            if (
              branchRoom !== undefined &&
              roomByVertex.get(node) !== undefined &&
              roomByVertex.get(node) !== branchRoom
            ) {
              roomMismatch = true;
            }
          }
        }
      }

      for (const child of children) {
        const edgeCsa: 10 | 15 = child.csaX10 === 10 ? 10 : 15;
        const edgeResUohm = divCeilBig(
          2n * BigInt(child.lengthMm) * BigInt(RHO_CU_DALI_UOHM_MM2_PER_M),
          100n * BigInt(edgeCsa),
        );
        q.push({
          v: child.to,
          parent: cur.v,
          pathLenMm: cur.pathLenMm + child.lengthMm,
          pathResUohm: cur.pathResUohm + edgeResUohm,
          minCsaOnPath: cur.minCsaOnPath === 10 || edgeCsa === 10 ? 10 : 15,
          branchingsSoFar: nextBranchings,
        });
      }
    }

    if (treeDepth > treeDepthMax) {
      pushAlert(
        'DALI_TREE_TOO_DEEP',
        'DALI_TOPOLOGY_FORBIDDEN',
        'ERROR',
        true,
        `DALI tree depth ${String(treeDepth)} exceeds maximum ${String(treeDepthMax)}`,
      );
    }
  } else {
    // Cyclic fallback: conservative sum across all edges
    for (const e of input.edges) {
      maxPathLengthMm += e.length_mm;
      const edgeCsa: 10 | 15 = e.csa_x10 === 10 ? 10 : 15;
      maxLoopResistanceUohm += divCeilBig(
        2n * BigInt(e.length_mm) * BigInt(RHO_CU_DALI_UOHM_MM2_PER_M),
        100n * BigInt(edgeCsa),
      );
    }
  }

  const dropUvBig = divCeilBig(BigInt(busCurrentMa) * maxLoopResistanceUohm, 1000n);
  const dropUv = Number(dropUvBig);
  const dropMv = Number(divCeilBig(dropUvBig, 1000n));

  if (dropUv > BUS_LIMITS.DALI.MAX_DROP_UV) {
    pushAlert(
      'DALI_VOLTAGE_DROP_EXCEEDED',
      'DALI_DROP_LIMIT',
      'ERROR',
      true,
      `DALI voltage drop ${String(dropMv)} mV exceeds 2000 mV`,
    );
  }

  const blocking = alerts.some((a) => a.blocking);
  const topology: DaliValidationResult['topology'] = blocking
    ? 'INVALID'
    : hasBranching
      ? 'TREE_SHALLOW'
      : 'LINE';

  return {
    segment_key: input.segment_key,
    pass: !blocking,
    blocking,
    topology,
    metrics: {
      addresses_used: addressesUsed,
      bus_current_ma: busCurrentMa,
      max_path_length_mm: maxPathLengthMm,
      drop_uv: dropUv,
      drop_mv: dropMv,
      tree_depth: treeDepth,
    },
    alerts,
  };
}

export interface KnxSegmentVertex {
  readonly id: string;
}

export interface KnxSegmentEdge {
  readonly id: string;
  readonly from_vertex_id: string;
  readonly to_vertex_id: string;
  readonly length_mm: number;
  readonly shares_lv_conduit?: boolean | undefined;
  readonly cable_type?: string | undefined;
}

export interface KnxSegmentDevice {
  readonly id: string;
  readonly vertex_id: string;
  readonly role: 'PSU' | 'DEVICE' | 'GATEWAY' | 'ACTUATOR';
  readonly bus_current_ma: number;
  readonly psu_rating_ma?: number | undefined;
}

export interface KnxSegmentInput {
  readonly segment_key: string;
  readonly vertices: readonly KnxSegmentVertex[];
  readonly edges: readonly KnxSegmentEdge[];
  readonly devices: readonly KnxSegmentDevice[];
}

export interface KnxValidationResult {
  readonly segment_key: string;
  readonly pass: boolean;
  readonly blocking: boolean;
  readonly metrics: {
    readonly device_count: number;
    readonly device_current_sum_ma: number;
    readonly psu_rating_ma: number;
    readonly max_psu_to_device_mm: number;
    readonly max_device_to_device_mm: number;
    readonly total_length_mm: number;
  };
  readonly alerts: readonly BusValidationAlert[];
}

function bfsDistancesOnTree(
  start: string,
  adj: ReadonlyMap<string, readonly AdjNeighbor[]>,
): Map<string, number> {
  const dist = new Map<string, number>();
  dist.set(start, 0);
  const queue: string[] = [start];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curDist = dist.get(cur)!;
    for (const nb of adj.get(cur) ?? []) {
      if (!dist.has(nb.to)) {
        dist.set(nb.to, curDist + nb.lengthMm);
        queue.push(nb.to);
      }
    }
  }
  return dist;
}

export function validateKnxSegment(input: KnxSegmentInput): KnxValidationResult {
  if (input.devices.length === 0 && input.edges.length === 0) {
    return {
      segment_key: input.segment_key,
      pass: true,
      blocking: false,
      metrics: {
        device_count: 0,
        device_current_sum_ma: 0,
        psu_rating_ma: 0,
        max_psu_to_device_mm: 0,
        max_device_to_device_mm: 0,
        total_length_mm: 0,
      },
      alerts: [],
    };
  }

  const alerts: BusValidationAlert[] = [];
  const pushAlert = (
    code: string,
    solverAlertKey: string,
    severity: 'INFO' | 'WARN' | 'ERROR',
    blocking: boolean,
    detail: string,
  ): void => {
    if (!alerts.some((a) => a.code === code)) {
      alerts.push({ code, solver_alert_key: solverAlertKey, severity, blocking, detail });
    }
  };

  const vertexSeed = [
    ...input.vertices.map((v) => v.id),
    ...input.devices.map((d) => d.vertex_id),
  ];
  const graph = analyzeUndirectedGraph(vertexSeed, input.edges);

  if (graph.components > 1) {
    pushAlert(
      'KNX_SEGMENT_DISCONNECTED',
      'KNX_RING_FORBIDDEN',
      'ERROR',
      true,
      `KNX segment '${input.segment_key}' has ${String(graph.components)} disconnected components`,
    );
  }

  const psus = input.devices.filter((d) => d.role === 'PSU');
  if (psus.length === 0) {
    pushAlert(
      'KNX_PSU_MISSING',
      'KNX_PSU_CURRENT',
      'ERROR',
      true,
      `KNX segment '${input.segment_key}' has no KNX PSU`,
    );
  } else if (psus.length > 1) {
    pushAlert(
      'KNX_MULTIPLE_PSU',
      'KNX_PSU_CURRENT',
      'ERROR',
      true,
      `KNX segment '${input.segment_key}' has ${String(psus.length)} KNX PSUs`,
    );
  }

  if (graph.hasCycle) {
    pushAlert(
      'KNX_RING_TOPOLOGY_FORBIDDEN',
      'KNX_RING_FORBIDDEN',
      'ERROR',
      true,
      `KNX segment '${input.segment_key}' contains a closed loop / ring`,
    );
  }

  const nonPsuDevices = input.devices.filter((d) => d.role !== 'PSU');
  const deviceCount = nonPsuDevices.length;
  if (deviceCount > BUS_LIMITS.KNX.MAX_DEVICES) {
    pushAlert(
      'KNX_DEVICE_LIMIT_EXCEEDED',
      'KNX_DEVICE_LIMIT',
      'ERROR',
      true,
      `KNX device_count=${String(deviceCount)} exceeds 64`,
    );
  } else if (deviceCount >= BUS_LIMITS.KNX.WARN_DEVICES) {
    pushAlert(
      'KNX_DEVICE_NEAR_LIMIT',
      'KNX_DEVICE_NEAR_LIMIT',
      'INFO',
      false,
      `KNX device_count=${String(deviceCount)} is near 64 limit`,
    );
  }

  let deviceCurrentSumMa = 0;
  for (const dev of nonPsuDevices) {
    assertSafeInt(dev.bus_current_ma, `knxDevice(${dev.id}).bus_current_ma`);
    if (dev.bus_current_ma < 0) {
      throw new RangeError(`NEGATIVE_BUS_CURRENT:${dev.id}`);
    }
    deviceCurrentSumMa += dev.bus_current_ma;
  }

  const psuRatingMa = psus[0]?.psu_rating_ma ?? 0;
  assertSafeInt(psuRatingMa, 'knxPsu.psu_rating_ma');
  if (psus.length === 1 && deviceCurrentSumMa > psuRatingMa) {
    pushAlert(
      'KNX_PSU_CURRENT_EXCEEDED',
      'KNX_PSU_CURRENT',
      'ERROR',
      true,
      `KNX current ${String(deviceCurrentSumMa)} mA exceeds PSU rating ${String(psuRatingMa)} mA`,
    );
  }

  let totalLengthMm = 0;
  for (const e of input.edges) {
    totalLengthMm += e.length_mm;
    if (e.shares_lv_conduit === true) {
      pushAlert(
        'KNX_SEGREGATION_VIOLATION',
        'KNX_LENGTH_LIMIT',
        'ERROR',
        true,
        `KNX edge '${e.id}' shares conduit with 230V LV_POWER`,
      );
    }
    if (e.cable_type !== undefined && e.cable_type !== 'KNX_2X2X08') {
      pushAlert(
        'KNX_CABLE_TYPE_UNSUPPORTED',
        'KNX_LENGTH_LIMIT',
        'ERROR',
        true,
        `KNX edge '${e.id}' uses unsupported cable_type '${e.cable_type}'`,
      );
    }
  }

  if (totalLengthMm > BUS_LIMITS.KNX.SEGMENT_TOTAL_MM) {
    pushAlert(
      'KNX_TOTAL_LENGTH_EXCEEDED',
      'KNX_LENGTH_LIMIT',
      'ERROR',
      true,
      `KNX total cable length ${String(totalLengthMm)} mm exceeds 1000000 mm`,
    );
  }

  let maxPsuToDeviceMm = 0;
  let maxDeviceToDeviceMm = 0;

  if (!graph.hasCycle) {
    const psuVertex = psus[0]?.vertex_id;
    if (psuVertex !== undefined) {
      const distFromPsu = bfsDistancesOnTree(psuVertex, graph.adj);
      for (const dev of nonPsuDevices) {
        const d = distFromPsu.get(dev.vertex_id) ?? 0;
        if (d > maxPsuToDeviceMm) {
          maxPsuToDeviceMm = d;
        }
      }
    }

    const deviceVertices = [...new Set(nonPsuDevices.map((d) => d.vertex_id))].sort(compareStrLex);
    for (const v of deviceVertices) {
      const distMap = bfsDistancesOnTree(v, graph.adj);
      for (const otherDevVertex of deviceVertices) {
        const d = distMap.get(otherDevVertex) ?? 0;
        if (d > maxDeviceToDeviceMm) {
          maxDeviceToDeviceMm = d;
        }
      }
    }
  } else {
    maxPsuToDeviceMm = totalLengthMm;
    maxDeviceToDeviceMm = totalLengthMm;
  }

  if (maxPsuToDeviceMm > BUS_LIMITS.KNX.PSU_TO_DEVICE_MM) {
    pushAlert(
      'KNX_PSU_DISTANCE_EXCEEDED',
      'KNX_LENGTH_LIMIT',
      'ERROR',
      true,
      `KNX PSU-to-device distance ${String(maxPsuToDeviceMm)} mm exceeds 350000 mm`,
    );
  }

  if (maxDeviceToDeviceMm > BUS_LIMITS.KNX.DEVICE_TO_DEVICE_MM) {
    pushAlert(
      'KNX_DEVICE_DISTANCE_EXCEEDED',
      'KNX_LENGTH_LIMIT',
      'ERROR',
      true,
      `KNX device-to-device distance ${String(maxDeviceToDeviceMm)} mm exceeds 700000 mm`,
    );
  }

  const blocking = alerts.some((a) => a.blocking);

  return {
    segment_key: input.segment_key,
    pass: !blocking,
    blocking,
    metrics: {
      device_count: deviceCount,
      device_current_sum_ma: deviceCurrentSumMa,
      psu_rating_ma: psuRatingMa,
      max_psu_to_device_mm: maxPsuToDeviceMm,
      max_device_to_device_mm: maxDeviceToDeviceMm,
      total_length_mm: totalLengthMm,
    },
    alerts,
  };
}

// ---------------------------------------------------------------------------
// 12.10 Explain Calculation Card & Deterministic Circuit Evaluators ([INV-04], [INV-06])
// ---------------------------------------------------------------------------

export type ExplainSubject = 'DB_WAY' | 'LED_STRIP_ZONE' | 'BUS_SEGMENT' | 'CONDUIT_EDGE' | 'BOX';

export type ExplainStepKey =
  | 'LENGTH_ENG'
  | 'DESIGN_CURRENT'
  | 'AMBIENT_CA'
  | 'GROUPING_CG'
  | 'BASE_CURRENT_IT'
  | 'IZ_CHECK'
  | 'VOLTAGE_DROP_AC'
  | 'VOLTAGE_DROP_DC'
  | 'CONDUIT_FILL'
  | 'BENDS'
  | 'BOX_VOLUME'
  | 'LED_HEADROOM'
  | 'BUS_LIMITS';

export type ExplainUnit =
  | 'mm'
  | 'mA'
  | 'mV'
  | 'mW'
  | 'W'
  | 'bps'
  | 'e4mm2'
  | 'csa_x10'
  | 'count'
  | 'mm3'
  | 'C';

export interface TableRowRef {
  readonly table_id: string;
  readonly table_row: string;
  readonly module_version: string;
  readonly column?: string | undefined;
}

export interface ExplainQuantity {
  readonly value: number;
  readonly unit: ExplainUnit;
  readonly scale: number;
}

export interface ExplainInput {
  readonly name: string;
  readonly q: ExplainQuantity;
  readonly source: 'PLAN' | 'RULES' | 'TABLE' | 'DERIVED';
  readonly ref?: TableRowRef | undefined;
  readonly claim_id?: string | undefined;
}

export interface ExplainStep {
  readonly ordinal: number;
  readonly key: ExplainStepKey;
  readonly title_key: string;
  readonly formula_tex: string;
  readonly formula_string: string;
  readonly inputs: readonly ExplainInput[];
  readonly table_refs: readonly TableRowRef[];
  readonly result: ExplainQuantity;
  readonly limit?: ExplainQuantity | undefined;
  readonly verdict: 'PASS' | 'FAIL' | 'INFO';
  readonly alert_key?: string | undefined;
}

export interface ExplainUpsizeHistoryEntry {
  readonly iteration: number;
  readonly from_csa_x10: CsaX10;
  readonly to_csa_x10: CsaX10;
  readonly trigger_step: ExplainStepKey;
}

export interface ExplainCalculationCard {
  readonly schema_version: 1;
  readonly card_id: string;
  readonly project_id: string;
  readonly solve_id: string;
  readonly rules_version_id: string;
  readonly module_version: string;
  readonly module_hash: string;
  readonly subject: {
    readonly kind: ExplainSubject;
    readonly id: string;
    readonly label: string;
  };
  readonly input_snapshot_hash: string;
  readonly steps: readonly ExplainStep[];
  readonly overall: 'PASS' | 'WARN' | 'FAIL';
  readonly declared_csa_x10?: CsaX10 | undefined;
  readonly effective_csa_x10?: CsaX10 | undefined;
  readonly upsize_history?: readonly ExplainUpsizeHistoryEntry[] | undefined;
}

export type ExplainCard = ExplainCalculationCard;

export function computeExplainCardId(
  solveId: string,
  subjectKind: ExplainSubject,
  subjectId: string,
): string {
  const canonical = canonicalJson({
    solve_id: solveId,
    subject_id: subjectId,
    subject_kind: subjectKind,
  });
  return `XPL-${encodeSha256CrockfordBase32_26(canonical)}`;
}

// @invariant [INV-04], [INV-06]
function finalizeExplainCard(card: ExplainCalculationCard): ExplainCalculationCard {
  const violations = findZeroCentsViolations(card);
  if (violations.length > 0) {
    throw new Error(`ZERO_CENTS_VIOLATION [ExplainCard]: ${violations.join(', ')}`);
  }
  return card;
}

export interface EvaluateAcCircuitInput {
  readonly project_id: string;
  readonly solve_id: string;
  readonly rules_version_id: string;
  readonly subject_id: string;
  readonly subject_label: string;
  readonly claim_id?: string | undefined;
  readonly l_raw_mm: number;
  readonly design_current_ma: number;
  readonly protective_rating_a: number;
  readonly declared_csa_x10: CsaX10;
  readonly min_effective_csa_x10?: CsaX10 | undefined;
  readonly upsize_history_seed?: readonly ExplainUpsizeHistoryEntry[] | undefined;
  readonly ref_method: RefMethod;
  readonly thermal_zone?: CyprusThermalZone | undefined;
  readonly ambient_c?: number | undefined;
  readonly carrier_kind?: CgCarrierKind | undefined;
  readonly loaded_circuits_in_carrier: number;
  readonly load_kind: 'LIGHTING' | 'POWER';
  readonly topology?: 'RADIAL' | 'RING_FINAL' | undefined;
  readonly auto_upsize?: boolean | undefined;
  readonly max_csa_x10?: CsaX10 | undefined;
  readonly length_config: LengthFormulaConfig | RulesParameters;
}

export interface EvaluateAcCircuitResult {
  readonly l_eng_mm: number;
  readonly ambient_c: number;
  readonly ca_bps: Bps10k | null;
  readonly cg_bps: Bps10k | null;
  readonly it_ma: number;
  readonly iz_ma: number;
  readonly required_iz_ma: number;
  readonly drop_mv: number;
  readonly drop_bps: number;
  readonly limit_mv: number;
  readonly effective_csa_x10: CsaX10;
  readonly upsize_history: readonly ExplainUpsizeHistoryEntry[];
  readonly alerts: readonly string[];
  readonly overall: 'PASS' | 'WARN' | 'FAIL';
  readonly card: ExplainCard;
}

// @invariant [INV-01], [INV-04], [INV-06]
export function evaluateAcCircuitWithExplain(
  input: EvaluateAcCircuitInput,
): EvaluateAcCircuitResult {
  assertSafeInt(input.l_raw_mm, 'evaluateAcCircuit.l_raw_mm');
  assertSafeInt(input.design_current_ma, 'evaluateAcCircuit.design_current_ma');
  assertSafeInt(input.protective_rating_a, 'evaluateAcCircuit.protective_rating_a');
  assertSafeInt(input.loaded_circuits_in_carrier, 'evaluateAcCircuit.loaded_circuits_in_carrier');

  const topology = input.topology ?? 'RADIAL';
  const carrierKind = input.carrier_kind ?? 'ENCLOSED';
  const ambientC =
    input.ambient_c ??
    (input.thermal_zone !== undefined ? CYPRUS_AMBIENT_C[input.thermal_zone] : 30);
  const f = resolveLengthConfig(input.length_config);
  const computedLEngMm = lEngMm(input.l_raw_mm, f);

  const caRow = caRowForAmbientC(ambientC);
  const cgRow = cgRowFor(carrierKind, input.loaded_circuits_in_carrier);
  const caBps = caRow?.ca_bps ?? null;
  const cgBps =
    input.loaded_circuits_in_carrier <= 0 ? 10000 : (cgRow?.cg_bps ?? null);

  const vdLimitBps =
    input.load_kind === 'LIGHTING' ? VD_LIMIT_BPS.LIGHTING : VD_LIMIT_BPS.POWER;
  const allowedDropMv = limitMv(NOMINAL_U0_MV, vdLimitBps);

  const maxCsa = input.max_csa_x10 ?? 350;
  const baseStartCsa =
    input.min_effective_csa_x10 !== undefined &&
    input.min_effective_csa_x10 > input.declared_csa_x10
      ? input.min_effective_csa_x10
      : input.declared_csa_x10;
  const startIdx = CSA_LADDER.indexOf(baseStartCsa);
  if (CSA_LADDER.indexOf(input.declared_csa_x10) < 0 || startIdx < 0) {
    throw new RangeError(`UNSUPPORTED_CSA_X10:${String(baseStartCsa)}`);
  }

  let currentCsa = baseStartCsa;
  const upsizeHistory: ExplainUpsizeHistoryEntry[] = [...(input.upsize_history_seed ?? [])];
  const alerts: string[] = [];

  if (input.auto_upsize === true && caBps !== null && cgBps !== null) {
    let idx = startIdx;
    let iteration = upsizeHistory.length;
    while (idx < CSA_LADDER.length && iteration < 8) {
      const candidate = CSA_LADDER[idx]!;
      const izRes = checkIz({
        csaX10: candidate,
        refMethod: input.ref_method,
        caBps,
        cgBps,
        ratingA: input.protective_rating_a,
        topology,
        designCurrentMa: input.design_current_ma,
      });
      const candDropMv =
        topology === 'RING_FINAL'
          ? dropRingMv(candidate, input.design_current_ma, computedLEngMm)
          : dropAcMv(candidate, input.design_current_ma, computedLEngMm);

      if (izRes.pass && candDropMv <= allowedDropMv) {
        currentCsa = candidate;
        break;
      }

      const nextCsa = CSA_LADDER[idx + 1];
      if (nextCsa === undefined || nextCsa > maxCsa) {
        currentCsa = candidate;
        break;
      }

      iteration += 1;
      const triggerStep: ExplainStepKey = !izRes.pass ? 'IZ_CHECK' : 'VOLTAGE_DROP_AC';
      upsizeHistory.push({
        iteration,
        from_csa_x10: candidate,
        to_csa_x10: nextCsa,
        trigger_step: triggerStep,
      });
      currentCsa = nextCsa;
      idx += 1;
    }
  }
  if (currentCsa > input.declared_csa_x10) {
    alerts.push('CSA_UPSIZED');
  }

  const cccRow = cccRowForCsa(currentCsa);
  const itMa = cccRow.base_ma[input.ref_method];
  const effectiveCaBps = caBps ?? 0;
  const effectiveCgBps = cgBps ?? 0;

  const izCheck =
    caBps !== null && cgBps !== null
      ? checkIz({
          csaX10: currentCsa,
          refMethod: input.ref_method,
          caBps,
          cgBps,
          ratingA: input.protective_rating_a,
          topology,
          designCurrentMa: input.design_current_ma,
        })
      : {
          itMa,
          izMa: 0,
          requiredIzMa: izRequiredMa(input.protective_rating_a, topology),
          topology,
          ringFinalEligible: true,
          designCurrentWithinRating: input.design_current_ma <= input.protective_rating_a * 1000,
          pass: false,
        };

  const vdRow = vdRowForCsa(currentCsa);
  const dropMv =
    topology === 'RING_FINAL'
      ? dropRingMv(currentCsa, input.design_current_ma, computedLEngMm)
      : dropAcMv(currentCsa, input.design_current_ma, computedLEngMm);
  const dropBps = voltageDropBps(dropMv, NOMINAL_U0_MV);
  const vdPass = dropMv <= allowedDropMv;

  if (cgBps === null) {
    alerts.push('CG_OUT_OF_TABLE');
  } else if (!izCheck.pass) {
    alerts.push('CG_DERATING_FAIL');
  }
  if (!vdPass) {
    alerts.push('VOLTAGE_DROP_EXCEEDED');
  }

  const caRef: TableRowRef | undefined =
    caRow !== null
      ? { table_id: 'CA_PVC70', table_row: caRow.table_row, module_version: MODULE_VERSION, column: 'ca_bps' }
      : undefined;
  const cgRef: TableRowRef | undefined =
    cgRow !== null
      ? {
          table_id: cgRow.table_id,
          table_row: cgRow.table_row,
          module_version: MODULE_VERSION,
          column: 'cg_bps',
        }
      : undefined;
  const itRef: TableRowRef = {
    table_id: 'CCC_PVC70_CU_2L',
    table_row: cccRow.table_row,
    module_version: MODULE_VERSION,
    column: input.ref_method,
  };
  const vdRef: TableRowRef = {
    table_id: 'VD_AC_PER_AM',
    table_row: vdRow.table_row,
    module_version: MODULE_VERSION,
    column: 'uV_per_A_m',
  };

  const factorNum = Number(f.engineeringLengthFactorBps);
  const steps: ExplainStep[] = [
    {
      ordinal: 1,
      key: 'LENGTH_ENG',
      title_key: 'explain.step.length_eng',
      formula_tex: 'L_{\\text{eng}} = \\lceil L_{\\text{raw}} \\cdot k_{\\text{eng}} / 10000 \\rceil',
      formula_string: `ceil(${String(input.l_raw_mm)}*${String(factorNum)}/10000)`,
      inputs: [
        {
          name: 'l_raw_mm',
          q: { value: input.l_raw_mm, unit: 'mm', scale: 1000 },
          source: 'PLAN',
          ...(input.claim_id !== undefined ? { claim_id: input.claim_id } : {}),
        },
        {
          name: 'engineering_length_factor_bps',
          q: { value: factorNum, unit: 'bps', scale: 10000 },
          source: 'RULES',
        },
      ],
      table_refs: [],
      result: { value: computedLEngMm, unit: 'mm', scale: 1000 },
      verdict: 'INFO',
    },
    {
      ordinal: 2,
      key: 'DESIGN_CURRENT',
      title_key: 'explain.step.design_current',
      formula_tex: 'I_b \\le I_n',
      formula_string: `${String(input.design_current_ma)}<=${String(input.protective_rating_a * 1000)}`,
      inputs: [
        {
          name: 'design_current_ma',
          q: { value: input.design_current_ma, unit: 'mA', scale: 1000 },
          source: 'PLAN',
        },
      ],
      table_refs: [],
      result: { value: input.design_current_ma, unit: 'mA', scale: 1000 },
      limit: { value: input.protective_rating_a * 1000, unit: 'mA', scale: 1000 },
      verdict: izCheck.designCurrentWithinRating ? 'PASS' : 'FAIL',
      ...(!izCheck.designCurrentWithinRating ? { alert_key: 'DB_WAY_OVERLOAD' } : {}),
    },
    {
      ordinal: 3,
      key: 'AMBIENT_CA',
      title_key: 'explain.step.ambient_ca',
      formula_tex: 'C_a = \\text{CA\\_PVC70}(T_{\\text{amb}})',
      formula_string: `CA_PVC70[${String(ambientC)}]`,
      inputs: [
        {
          name: 'ambient_c',
          q: { value: ambientC, unit: 'C', scale: 1 },
          source: 'PLAN',
        },
      ],
      table_refs: caRef !== undefined ? [caRef] : [],
      result: { value: effectiveCaBps, unit: 'bps', scale: 10000 },
      verdict: caBps !== null ? 'INFO' : 'FAIL',
    },
    {
      ordinal: 4,
      key: 'GROUPING_CG',
      title_key: 'explain.step.grouping_cg',
      formula_tex: 'C_g = \\text{CG}(n_{\\text{loaded}})',
      formula_string: `${carrierKind === 'ENCLOSED' ? 'CG_ENCLOSED' : 'CG_TRAY_TOUCHING'}[${String(input.loaded_circuits_in_carrier)}]`,
      inputs: [
        {
          name: 'n_loaded',
          q: { value: input.loaded_circuits_in_carrier, unit: 'count', scale: 1 },
          source: 'DERIVED',
        },
      ],
      table_refs: cgRef !== undefined ? [cgRef] : [],
      result: { value: effectiveCgBps, unit: 'bps', scale: 10000 },
      verdict: cgBps !== null ? 'INFO' : 'FAIL',
      ...(cgBps === null ? { alert_key: 'CG_OUT_OF_TABLE' } : {}),
    },
    {
      ordinal: 5,
      key: 'BASE_CURRENT_IT',
      title_key: 'explain.step.base_current_it',
      formula_tex: 'I_t = \\text{CCC\\_PVC70\\_CU\\_2L}(S, \\text{method})',
      formula_string: `CCC_PVC70_CU_2L[${cccRow.table_row}][${input.ref_method}]`,
      inputs: [
        {
          name: 'csa_x10',
          q: { value: currentCsa, unit: 'csa_x10', scale: 10 },
          source: 'DERIVED',
          ref: itRef,
        },
      ],
      table_refs: [itRef],
      result: { value: itMa, unit: 'mA', scale: 1000 },
      verdict: 'INFO',
    },
    {
      ordinal: 6,
      key: 'IZ_CHECK',
      title_key: 'explain.step.iz_check',
      formula_tex: 'I_z = \\lfloor I_t \\cdot C_a \\cdot C_g / 10^8 \\rfloor \\ge I_{z,\\text{req}}',
      formula_string: `floor(${String(itMa)}*${String(effectiveCaBps)}*${String(effectiveCgBps)}/100000000)`,
      inputs: [
        { name: 'it_ma', q: { value: itMa, unit: 'mA', scale: 1000 }, source: 'TABLE', ref: itRef },
        {
          name: 'ca_bps',
          q: { value: effectiveCaBps, unit: 'bps', scale: 10000 },
          source: 'TABLE',
          ...(caRef !== undefined ? { ref: caRef } : {}),
        },
        {
          name: 'cg_bps',
          q: { value: effectiveCgBps, unit: 'bps', scale: 10000 },
          source: 'TABLE',
          ...(cgRef !== undefined ? { ref: cgRef } : {}),
        },
      ],
      table_refs: [
        itRef,
        ...(caRef !== undefined ? [caRef] : []),
        ...(cgRef !== undefined ? [cgRef] : []),
      ],
      result: { value: izCheck.izMa, unit: 'mA', scale: 1000 },
      limit: { value: izCheck.requiredIzMa, unit: 'mA', scale: 1000 },
      verdict: izCheck.pass ? 'PASS' : 'FAIL',
      ...(!izCheck.pass
        ? { alert_key: cgBps === null ? 'CG_OUT_OF_TABLE' : 'CG_DERATING_FAIL' }
        : {}),
    },
    {
      ordinal: 7,
      key: 'VOLTAGE_DROP_AC',
      title_key: 'explain.step.voltage_drop_ac',
      formula_tex: '\\Delta V_{\\text{AC}} = \\lceil k_{\\mu V/A/m} \\cdot I_{\\text{eff}} \\cdot L_{\\text{eff}} / 10^9 \\rceil',
      formula_string:
        topology === 'RING_FINAL'
          ? `ceil(${String(vdRow.uV_per_A_m)}*${String(divFloorInt(input.design_current_ma, 2))}*${String(divFloorInt(computedLEngMm, 2))}/1000000000)`
          : `ceil(${String(vdRow.uV_per_A_m)}*${String(input.design_current_ma)}*${String(computedLEngMm)}/1000000000)`,
      inputs: [
        {
          name: 'uV_per_A_m',
          q: { value: vdRow.uV_per_A_m, unit: 'mV', scale: 1000 },
          source: 'TABLE',
          ref: vdRef,
        },
        {
          name: 'design_current_ma',
          q: { value: input.design_current_ma, unit: 'mA', scale: 1000 },
          source: 'PLAN',
        },
        {
          name: 'l_eng_mm',
          q: { value: computedLEngMm, unit: 'mm', scale: 1000 },
          source: 'DERIVED',
        },
      ],
      table_refs: [vdRef],
      result: { value: dropMv, unit: 'mV', scale: 1000 },
      limit: { value: allowedDropMv, unit: 'mV', scale: 1000 },
      verdict: vdPass ? 'PASS' : 'FAIL',
      ...(!vdPass ? { alert_key: 'VOLTAGE_DROP_EXCEEDED' } : {}),
    },
  ];

  const allInputs = steps.flatMap((s) => s.inputs);
  const inputSnapshotHash = computeSnapshotPayloadHash(allInputs);
  const hasFail = steps.some((s) => s.verdict === 'FAIL');
  const overall: 'PASS' | 'WARN' | 'FAIL' = hasFail ? 'FAIL' : 'PASS';

  const card = finalizeExplainCard({
    schema_version: 1,
    card_id: computeExplainCardId(input.solve_id, 'DB_WAY', input.subject_id),
    project_id: input.project_id,
    solve_id: input.solve_id,
    rules_version_id: input.rules_version_id,
    module_version: MODULE_VERSION,
    module_hash: CY_BS7671_MODULE_HASH,
    subject: {
      kind: 'DB_WAY',
      id: input.subject_id,
      label: input.subject_label,
    },
    input_snapshot_hash: inputSnapshotHash,
    steps,
    overall,
    declared_csa_x10: input.declared_csa_x10,
    effective_csa_x10: currentCsa,
    ...(upsizeHistory.length > 0 ? { upsize_history: upsizeHistory } : {}),
  });

  return {
    l_eng_mm: computedLEngMm,
    ambient_c: ambientC,
    ca_bps: caBps,
    cg_bps: cgBps,
    it_ma: itMa,
    iz_ma: izCheck.izMa,
    required_iz_ma: izCheck.requiredIzMa,
    drop_mv: dropMv,
    drop_bps: dropBps,
    limit_mv: allowedDropMv,
    effective_csa_x10: currentCsa,
    upsize_history: upsizeHistory,
    alerts,
    overall,
    card,
  };
}

export function computeLedStripPowerMw(stripLengthMm: number, wattsPerMeterX10: number): number {
  assertSafeInt(stripLengthMm, 'computeLedStripPowerMw.stripLengthMm');
  assertSafeInt(wattsPerMeterX10, 'computeLedStripPowerMw.wattsPerMeterX10');
  if (stripLengthMm < 0 || wattsPerMeterX10 < 0) {
    throw new RangeError('NEGATIVE_LED_STRIP_INPUT');
  }
  return Number(divCeilBig(BigInt(stripLengthMm) * BigInt(wattsPerMeterX10), 10n));
}

export function computeLedStripCurrentMa(powerMw: number, vOutMv: number): number {
  assertSafeInt(powerMw, 'computeLedStripCurrentMa.powerMw');
  assertSafeInt(vOutMv, 'computeLedStripCurrentMa.vOutMv');
  if (powerMw < 0 || vOutMv <= 0) {
    throw new RangeError('INVALID_LED_CURRENT_INPUT');
  }
  return Number(divCeilBig(BigInt(powerMw) * 1000n, BigInt(vOutMv)));
}

export function selectLedDriverRatingW(powerMw: number, headroomBps: number): number | null {
  assertSafeInt(powerMw, 'selectLedDriverRatingW.powerMw');
  assertSafeInt(headroomBps, 'selectLedDriverRatingW.headroomBps');
  if (powerMw < 0 || headroomBps < 0) {
    throw new RangeError('NEGATIVE_LED_HEADROOM_INPUT');
  }
  const requiredMw = Number(
    divCeilBig(BigInt(powerMw) * BigInt(10000 + headroomBps), 10000n),
  );
  for (const ratingW of LED_DRIVER_RATINGS_W) {
    if (ratingW * 1000 >= requiredMw) {
      return ratingW;
    }
  }
  return null;
}

export interface EvaluateDcLedZoneInput {
  readonly project_id: string;
  readonly solve_id: string;
  readonly rules_version_id: string;
  readonly subject_id: string;
  readonly subject_label: string;
  readonly strip_length_mm: number;
  readonly watts_per_meter_x10: number;
  readonly voltage_dc: 12 | 24 | 48;
  readonly feed_points?: number | undefined;
  readonly l_eng_mm?: number | undefined;
  readonly l_raw_mm?: number | undefined;
  readonly headroom_bps: number;
  readonly length_config?: LengthFormulaConfig | RulesParameters | undefined;
}

export interface EvaluateDcLedZoneResult {
  readonly power_mw: number;
  readonly required_driver_mw: number;
  readonly selected_driver_w: number | null;
  readonly current_ma: number;
  readonly l_eng_mm: number;
  readonly picked_csa: DcCsaPickResult | null;
  readonly double_feed_required: boolean;
  readonly alerts: readonly string[];
  readonly overall: 'PASS' | 'WARN' | 'FAIL';
  readonly card: ExplainCard;
}

// @invariant [INV-01], [INV-04], [INV-06]
export function evaluateDcLedZoneWithExplain(
  input: EvaluateDcLedZoneInput,
): EvaluateDcLedZoneResult {
  const vOutMv = input.voltage_dc * 1000;
  const feedPoints = input.feed_points ?? 1;
  assertSafeInt(feedPoints, 'evaluateDcLedZone.feed_points');
  if (feedPoints <= 0) {
    throw new RangeError(`INVALID_DC_FEED_POINTS:${String(feedPoints)}`);
  }

  if (input.headroom_bps === undefined) {
    throw new Error('RULES_PARAMETER_MISSING: headroom_bps');
  }
  const headroomBps = input.headroom_bps;
  assertSafeInt(headroomBps, 'evaluateDcLedZone.headroom_bps');

  let computedLEngMm: number;
  if (input.l_eng_mm !== undefined) {
    assertSafeInt(input.l_eng_mm, 'evaluateDcLedZone.l_eng_mm');
    computedLEngMm = input.l_eng_mm;
  } else if (input.l_raw_mm !== undefined && input.length_config !== undefined) {
    computedLEngMm = lEngMm(input.l_raw_mm, input.length_config);
  } else {
    throw new Error('DC_LED_LENGTH_REQUIRED');
  }

  const powerMw = computeLedStripPowerMw(input.strip_length_mm, input.watts_per_meter_x10);
  const requiredDriverMw = Number(
    divCeilBig(BigInt(powerMw) * BigInt(10000 + headroomBps), 10000n),
  );
  const selectedDriverW = selectLedDriverRatingW(powerMw, headroomBps);
  const totalZoneCurrentMa = computeLedStripCurrentMa(powerMw, vOutMv);
  const currentMa = feedPoints > 1 ? divCeilInt(totalZoneCurrentMa, feedPoints) : totalZoneCurrentMa;
  const picked = pickDcCsa(vOutMv, currentMa, computedLEngMm);

  const feedLimitMm = LED_FEED_LIMIT_MM[input.voltage_dc];
  const doubleFeedRequired = input.strip_length_mm > feedLimitMm && feedPoints < 2;

  const alerts: string[] = [];
  if (selectedDriverW === null) {
    alerts.push('LED_HEADROOM_INSUFFICIENT');
  }
  if (picked === null) {
    alerts.push('VOLTAGE_DROP_DC_EXCEEDED');
  }
  if (doubleFeedRequired) {
    alerts.push('LED_DOUBLE_FEED_REQUIRED');
  }

  const worstCsa: CsaX10 = picked !== null ? picked.csa : 40;
  const reportedDropMv =
    picked !== null ? picked.dropMv : dropDcMv(worstCsa, currentMa, computedLEngMm);
  const hardLimitMv = limitMv(vOutMv, VD_LIMIT_BPS.DC_HARD);

  const steps: ExplainStep[] = [
    {
      ordinal: 1,
      key: 'LENGTH_ENG',
      title_key: 'explain.step.length_eng',
      formula_tex: 'L_{\\text{eng,DC}}',
      formula_string: `${String(computedLEngMm)}`,
      inputs: [
        {
          name: 'l_eng_mm',
          q: { value: computedLEngMm, unit: 'mm', scale: 1000 },
          source: input.l_eng_mm !== undefined ? 'PLAN' : 'DERIVED',
        },
      ],
      table_refs: [],
      result: { value: computedLEngMm, unit: 'mm', scale: 1000 },
      limit: { value: feedLimitMm, unit: 'mm', scale: 1000 },
      verdict: doubleFeedRequired ? 'FAIL' : 'PASS',
      ...(doubleFeedRequired ? { alert_key: 'LED_DOUBLE_FEED_REQUIRED' } : {}),
    },
    {
      ordinal: 2,
      key: 'LED_HEADROOM',
      title_key: 'explain.step.led_headroom',
      formula_tex: 'P_{\\text{req}} = \\lceil P_{\\text{strip}} \\cdot (10000 + h_{\\text{bps}}) / 10000 \\rceil',
      formula_string: `ceil(${String(powerMw)}*(10000+${String(headroomBps)})/10000)`,
      inputs: [
        { name: 'power_mw', q: { value: powerMw, unit: 'mW', scale: 1000 }, source: 'DERIVED' },
        {
          name: 'headroom_bps',
          q: { value: headroomBps, unit: 'bps', scale: 10000 },
          source: 'RULES',
        },
      ],
      table_refs: [],
      result: {
        value: selectedDriverW !== null ? selectedDriverW * 1000 : 0,
        unit: 'mW',
        scale: 1000,
      },
      limit: { value: requiredDriverMw, unit: 'mW', scale: 1000 },
      verdict: selectedDriverW !== null ? 'PASS' : 'FAIL',
      ...(selectedDriverW === null ? { alert_key: 'LED_HEADROOM_INSUFFICIENT' } : {}),
    },
    {
      ordinal: 3,
      key: 'DESIGN_CURRENT',
      title_key: 'explain.step.design_current',
      formula_tex: 'I_{\\text{DC}} = \\lceil P_{\\text{mW}} \\cdot 1000 / U_{\\text{mV}} \\rceil',
      formula_string: `ceil(${String(powerMw)}*1000/${String(vOutMv)})`,
      inputs: [
        { name: 'power_mw', q: { value: powerMw, unit: 'mW', scale: 1000 }, source: 'DERIVED' },
        { name: 'voltage_mv', q: { value: vOutMv, unit: 'mV', scale: 1000 }, source: 'PLAN' },
      ],
      table_refs: [],
      result: { value: currentMa, unit: 'mA', scale: 1000 },
      verdict: 'INFO',
    },
    {
      ordinal: 4,
      key: 'VOLTAGE_DROP_DC',
      title_key: 'explain.step.voltage_drop_dc',
      formula_tex:
        '\\Delta V_{\\text{DC}} = \\lceil 2 \\cdot L \\cdot I \\cdot \\rho \\cdot 10 / (10^9 \\cdot S_{x10}) \\rceil',
      formula_string: `ceil(2*${String(computedLEngMm)}*${String(currentMa)}*${String(RHO_CU_70C_UOHM_MM2_PER_M)}*10/(1000000000*${String(worstCsa)}))`,
      inputs: [
        {
          name: 'l_eng_mm',
          q: { value: computedLEngMm, unit: 'mm', scale: 1000 },
          source: 'DERIVED',
        },
        {
          name: 'current_ma',
          q: { value: currentMa, unit: 'mA', scale: 1000 },
          source: 'DERIVED',
        },
        {
          name: 'csa_x10',
          q: { value: worstCsa, unit: 'csa_x10', scale: 10 },
          source: 'DERIVED',
        },
      ],
      table_refs: [],
      result: { value: reportedDropMv, unit: 'mV', scale: 1000 },
      limit: { value: hardLimitMv, unit: 'mV', scale: 1000 },
      verdict: picked !== null ? 'PASS' : 'FAIL',
      ...(picked === null ? { alert_key: 'VOLTAGE_DROP_DC_EXCEEDED' } : {}),
    },
  ];

  const inputSnapshotHash = computeSnapshotPayloadHash(steps.flatMap((s) => s.inputs));
  const hasFail = steps.some((s) => s.verdict === 'FAIL');
  const overall: 'PASS' | 'WARN' | 'FAIL' = hasFail
    ? 'FAIL'
    : picked?.band === 'HARD_ONLY'
      ? 'WARN'
      : 'PASS';

  const card = finalizeExplainCard({
    schema_version: 1,
    card_id: computeExplainCardId(input.solve_id, 'LED_STRIP_ZONE', input.subject_id),
    project_id: input.project_id,
    solve_id: input.solve_id,
    rules_version_id: input.rules_version_id,
    module_version: MODULE_VERSION,
    module_hash: CY_BS7671_MODULE_HASH,
    subject: {
      kind: 'LED_STRIP_ZONE',
      id: input.subject_id,
      label: input.subject_label,
    },
    input_snapshot_hash: inputSnapshotHash,
    steps,
    overall,
    ...(picked !== null ? { effective_csa_x10: picked.csa } : {}),
  });

  return {
    power_mw: powerMw,
    required_driver_mw: requiredDriverMw,
    selected_driver_w: selectedDriverW,
    current_ma: currentMa,
    l_eng_mm: computedLEngMm,
    picked_csa: picked,
    double_feed_required: doubleFeedRequired,
    alerts,
    overall,
    card,
  };
}

// ---------------------------------------------------------------------------
// 12.11 Read-Only Reference Table Viewer
// ---------------------------------------------------------------------------

export interface ReferenceTableColumn {
  readonly key: string;
  readonly title_key: string;
  readonly unit?: string | undefined;
  readonly scale?: number | undefined;
  readonly align: 'left' | 'right';
}

export interface ReferenceTableDescriptor {
  readonly table_id: string;
  readonly title_key: string;
  readonly module_version: string;
  readonly columns: ReadonlyArray<ReferenceTableColumn>;
  readonly row_count: number;
  readonly source_note: 'DESIGN_POLICY' | 'PROFILE_TABLE_VALUE';
}

export interface ReferenceTableViewer {
  listTables(): ReadonlyArray<ReferenceTableDescriptor>;
  getTable(tableId: string): {
    readonly descriptor: ReferenceTableDescriptor;
    readonly rows: ReadonlyArray<Record<string, string | number>>;
  };
  resolve(ref: TableRowRef): {
    readonly row: Record<string, string | number>;
    readonly highlightKey: string;
    readonly versionMatch: boolean;
  } | null;
  search(query: string): ReadonlyArray<TableRowRef>;
}

interface InternalTableEntry {
  readonly descriptor: ReferenceTableDescriptor;
  readonly rows: ReadonlyArray<Record<string, string | number>>;
}

function buildReferenceTableEntries(): ReadonlyArray<InternalTableEntry> {
  const entries: InternalTableEntry[] = [
    {
      descriptor: {
        table_id: 'CONDUCTOR_COLOURS',
        title_key: 'ref.table.conductor_colours',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.role', align: 'left' },
          { key: 'color', title_key: 'ref.col.bs_color', align: 'left' },
          { key: 'tagPrefix', title_key: 'ref.col.tag_prefix', align: 'left' },
          { key: 'token', title_key: 'ref.col.css_token', align: 'left' },
        ],
        row_count: CONDUCTOR_COLOURS.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: CONDUCTOR_COLOURS.map((r) => ({
        table_row: r.table_row,
        role: r.role,
        color: r.color,
        tagPrefix: r.tagPrefix,
        token: r.token,
        note: r.note,
      })),
    },
    {
      descriptor: {
        table_id: 'CCC_PVC70_CU_2L',
        title_key: 'ref.table.ccc_pvc70_cu_2l',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.csa_mm2', align: 'left' },
          { key: 'csa_x10', title_key: 'ref.col.csa_x10', unit: 'csa_x10', scale: 10, align: 'right' },
          { key: 'B', title_key: 'ref.col.method_b', unit: 'mA', scale: 1000, align: 'right' },
          { key: 'C', title_key: 'ref.col.method_c', unit: 'mA', scale: 1000, align: 'right' },
          { key: 'E', title_key: 'ref.col.method_e', unit: 'mA', scale: 1000, align: 'right' },
        ],
        row_count: CCC_PVC70_CU_2L.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: CCC_PVC70_CU_2L.map((r) => ({
        table_row: r.table_row,
        csa_x10: r.csa_x10,
        B: r.base_ma.B,
        C: r.base_ma.C,
        E: r.base_ma.E,
      })),
    },
    {
      descriptor: {
        table_id: 'CA_PVC70',
        title_key: 'ref.table.ca_pvc70',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.ambient_c', unit: 'C', scale: 1, align: 'right' },
          { key: 'ambient_c', title_key: 'ref.col.ambient_c', unit: 'C', scale: 1, align: 'right' },
          { key: 'ca_bps', title_key: 'ref.col.ca_bps', unit: 'bps', scale: 10000, align: 'right' },
        ],
        row_count: CA_PVC70.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: CA_PVC70.map((r) => ({
        table_row: r.table_row,
        ambient_c: r.ambient_c,
        ca_bps: r.ca_bps,
      })),
    },
    {
      descriptor: {
        table_id: 'CG_ENCLOSED',
        title_key: 'ref.table.cg_enclosed',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.n_circuits', align: 'right' },
          { key: 'n_max', title_key: 'ref.col.n_max', unit: 'count', scale: 1, align: 'right' },
          { key: 'cg_bps', title_key: 'ref.col.cg_bps', unit: 'bps', scale: 10000, align: 'right' },
        ],
        row_count: CG_ENCLOSED.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: CG_ENCLOSED.map((r) => ({
        table_row: r.table_row,
        n_max: r.n_max,
        cg_bps: r.cg_bps,
      })),
    },
    {
      descriptor: {
        table_id: 'CG_TRAY_TOUCHING',
        title_key: 'ref.table.cg_tray_touching',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.n_circuits', align: 'right' },
          { key: 'n_max', title_key: 'ref.col.n_max', unit: 'count', scale: 1, align: 'right' },
          { key: 'cg_bps', title_key: 'ref.col.cg_bps', unit: 'bps', scale: 10000, align: 'right' },
        ],
        row_count: CG_TRAY_TOUCHING.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: CG_TRAY_TOUCHING.map((r) => ({
        table_row: r.table_row,
        n_max: r.n_max,
        cg_bps: r.cg_bps,
      })),
    },
    {
      descriptor: {
        table_id: 'VD_AC_PER_AM',
        title_key: 'ref.table.vd_ac_per_am',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.csa_mm2', align: 'left' },
          { key: 'csa_x10', title_key: 'ref.col.csa_x10', unit: 'csa_x10', scale: 10, align: 'right' },
          { key: 'uV_per_A_m', title_key: 'ref.col.uv_per_a_m', unit: 'uV_per_A_m', scale: 1000, align: 'right' },
        ],
        row_count: VD_AC_PER_AM.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: VD_AC_PER_AM.map((r) => ({
        table_row: r.table_row,
        csa_x10: r.csa_x10,
        uV_per_A_m: r.uV_per_A_m,
      })),
    },
    {
      descriptor: {
        table_id: 'CONDUIT_GEOM',
        title_key: 'ref.table.conduit_geom',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.conduit_code', align: 'left' },
          { key: 'diameter_mm', title_key: 'ref.col.diameter_mm', unit: 'mm', scale: 1, align: 'right' },
          {
            key: 'flex_inner_area_e4mm2',
            title_key: 'ref.col.flex_area',
            unit: 'e4mm2',
            scale: 10000,
            align: 'right',
          },
          {
            key: 'rigid_inner_area_e4mm2',
            title_key: 'ref.col.rigid_area',
            unit: 'e4mm2',
            scale: 10000,
            align: 'right',
          },
          { key: 'conduit_factor', title_key: 'ref.col.conduit_factor', align: 'right' },
        ],
        row_count: CONDUIT_GEOM.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: CONDUIT_GEOM.map((r) => ({
        table_row: r.table_row,
        diameter_mm: r.diameter_mm,
        flex_inner_cmm: r.inner_cmm.FLEX_CORRUGATED,
        rigid_inner_cmm: r.inner_cmm.RIGID_PVC,
        flex_inner_area_e4mm2: r.inner_area_e4mm2.FLEX_CORRUGATED,
        rigid_inner_area_e4mm2: r.inner_area_e4mm2.RIGID_PVC,
        conduit_factor: r.conduit_factor,
      })),
    },
    {
      descriptor: {
        table_id: 'WIRE_GEOM',
        title_key: 'ref.table.wire_geom',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.csa_mm2', align: 'left' },
          { key: 'csa_x10', title_key: 'ref.col.csa_x10', unit: 'csa_x10', scale: 10, align: 'right' },
          { key: 'outer_cmm', title_key: 'ref.col.outer_cmm', unit: 'cmm', scale: 100, align: 'right' },
          { key: 'area_e4mm2', title_key: 'ref.col.area_e4mm2', unit: 'e4mm2', scale: 10000, align: 'right' },
          { key: 'cable_factor', title_key: 'ref.col.cable_factor', align: 'right' },
          {
            key: 'conductor_volume_mm3',
            title_key: 'ref.col.conductor_volume_mm3',
            unit: 'mm3',
            scale: 1,
            align: 'right',
          },
        ],
        row_count: WIRE_GEOM.length,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: WIRE_GEOM.map((r) => ({
        table_row: r.table_row,
        csa_x10: r.csa_x10,
        outer_cmm: r.outer_cmm,
        area_e4mm2: r.area_e4mm2,
        cable_factor: r.cable_factor,
        conductor_volume_mm3: r.conductor_volume_mm3,
      })),
    },
    {
      descriptor: {
        table_id: 'BOX_COMPONENT_VOLUMES',
        title_key: 'ref.table.box_component_volumes',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.component_key', align: 'left' },
          { key: 'volume_mm3', title_key: 'ref.col.volume_mm3', unit: 'mm3', scale: 1, align: 'right' },
        ],
        row_count: Object.keys(BOX_COMPONENT_VOLUMES_MM3).length,
        source_note: 'DESIGN_POLICY',
      },
      rows: Object.entries(BOX_COMPONENT_VOLUMES_MM3).map(([k, v]) => ({
        table_row: k,
        volume_mm3: v,
      })),
    },
    {
      descriptor: {
        table_id: 'TT_RA_MAX',
        title_key: 'ref.table.tt_ra_max',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.idn_ma', unit: 'mA', scale: 1000, align: 'right' },
          {
            key: 'ra_max_milliohm',
            title_key: 'ref.col.ra_max_milliohm',
            unit: 'mOhm',
            scale: 1000,
            align: 'right',
          },
        ],
        row_count: 3,
        source_note: 'PROFILE_TABLE_VALUE',
      },
      rows: (
        [
          [100, TT_RA_MAX_MILLIOHM[100]],
          [300, TT_RA_MAX_MILLIOHM[300]],
          [500, TT_RA_MAX_MILLIOHM[500]],
        ] as const
      ).map(([idn, ra]) => ({
        table_row: String(idn),
        idn_ma: idn,
        ra_max_milliohm: ra,
      })),
    },
    {
      descriptor: {
        table_id: 'ISOLATOR_SELECTION',
        title_key: 'ref.table.isolator_selection',
        module_version: MODULE_VERSION,
        columns: [
          { key: 'table_row', title_key: 'ref.col.threshold_key', align: 'left' },
          { key: 'limit_value', title_key: 'ref.col.limit_value', align: 'right' },
        ],
        row_count: Object.keys(ISOLATOR_SELECTION).length,
        source_note: 'DESIGN_POLICY',
      },
      rows: Object.entries(ISOLATOR_SELECTION).map(([k, v]) => ({
        table_row: k,
        limit_value: v,
      })),
    },
  ];
  return Object.freeze(entries);
}

const REFERENCE_TABLE_ENTRIES = buildReferenceTableEntries();

function normalizeTableAlias(tableId: string): string {
  if (tableId === 'CABLE_GEOM_PVC_SINGLE') {
    return 'WIRE_GEOM';
  }
  return tableId;
}

export function createReferenceTableViewer(): ReferenceTableViewer {
  const byId = new Map<string, InternalTableEntry>();
  for (const entry of REFERENCE_TABLE_ENTRIES) {
    byId.set(entry.descriptor.table_id, entry);
  }

  return {
    listTables(): ReadonlyArray<ReferenceTableDescriptor> {
      return REFERENCE_TABLE_ENTRIES.map((e) => e.descriptor);
    },

    getTable(tableId: string) {
      const entry = byId.get(normalizeTableAlias(tableId));
      if (entry === undefined) {
        throw new RangeError(`REFERENCE_TABLE_NOT_FOUND:${tableId}`);
      }
      return {
        descriptor: entry.descriptor,
        rows: entry.rows,
      };
    },

    resolve(ref: TableRowRef) {
      const entry = byId.get(normalizeTableAlias(ref.table_id));
      if (entry === undefined) {
        return null;
      }
      const row = entry.rows.find((r) => String(r['table_row']) === ref.table_row);
      if (row === undefined) {
        return null;
      }
      const highlightKey =
        ref.column !== undefined && Object.prototype.hasOwnProperty.call(row, ref.column)
          ? ref.column
          : 'table_row';
      return {
        row,
        highlightKey,
        versionMatch: ref.module_version === MODULE_VERSION,
      };
    },

    search(query: string): ReadonlyArray<TableRowRef> {
      const needle = query.trim().toLowerCase();
      if (needle.length === 0) {
        return [];
      }
      const matches: TableRowRef[] = [];
      for (const entry of REFERENCE_TABLE_ENTRIES) {
        const tableMatches = entry.descriptor.table_id.toLowerCase().includes(needle);
        for (const row of entry.rows) {
          const tableRow = String(row['table_row']);
          const rowHit =
            tableMatches ||
            Object.values(row).some((cell) => String(cell).toLowerCase().includes(needle));
          if (rowHit) {
            matches.push({
              table_id: entry.descriptor.table_id,
              table_row: tableRow,
              module_version: MODULE_VERSION,
            });
          }
        }
      }
      return matches;
    },
  };
}
