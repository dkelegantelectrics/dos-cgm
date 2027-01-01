// @invariant [INV-01], [INV-03], [INV-06], [INV-08]
// @contract [CTR-02], [CTR-08]
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  CancellationStatusSchema,
  CostClassSchema,
  InstallationStageSchema,
  NonNegativeCentsBigIntSchema,
  NormMaturityStatusSchema,
  computeSnapshotPayloadHash,
  type CostClass,
  type InstallationStage,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import { ClaimTabKeySchema } from './claims.js';
import { allocateQuoteLineToPockets } from './pockets.js';

export const REQUIRED_SYSTEM_SKUS = [
  'ESTIMATION_FEE_SKU',
  'EXT_RING_10MM',
  'DIN_RAIL_BRACKET_SHELLY_PLUS',
] as const;

export const CATALOG_UOMS = ['PCS', 'MM', 'SET', 'LOT'] as const;
export const CatalogUomSchema = z.enum(CATALOG_UOMS);
export type CatalogUom = z.infer<typeof CatalogUomSchema>;

export const PLAN_NODE_KINDS = [
  'SWITCH_POST',
  'LIGHT_GROUP',
  'LED_DRIVER_UNIT',
  'LED_STRIP_ZONE',
  'SOCKET_OUTLET',
  'LOCAL_ISOLATOR',
  'FIXED_APPLIANCE',
  'WC_EXTRACTOR_FAN',
  'SHUTTER_MOTOR',
  'AC_INDOOR',
  'AC_WALL_PANEL',
  'WALL_RECUPERATOR',
  'UFH_THERMOSTAT',
  'ELV_ENDPOINT',
  'LOCAL_ENCLOSURE',
  'STAIRCASE_UNIT',
  'UFH_MANIFOLD',
  'BUS_DEVICE',
  'NETWORK_HUB',
  'PULL_BOX',
  'DB_ANCHOR',
] as const;
export const PlanNodeKindSchema = z.enum(PLAN_NODE_KINDS);
export type PlanNodeKind = z.infer<typeof PlanNodeKindSchema>;

export const ASSEMBLY_COMPONENT_ROLES = [
  'MATERIAL',
  'LABOR',
  'AUTO_FASTENER',
  'BOX',
  'MECHANISM',
  'FRAME',
] as const;
export const AssemblyComponentRoleSchema = z.enum(ASSEMBLY_COMPONENT_ROLES);
export type AssemblyComponentRole = z.infer<typeof AssemblyComponentRoleSchema>;

export const CONTAINMENT_KINDS = [
  'CABLE_TRAY',
  'TRUNKING',
  'FLEX_CONDUIT',
  'RIGID_CONDUIT',
] as const;
export const ContainmentKindSchema = z.enum(CONTAINMENT_KINDS);
export type ContainmentKind = z.infer<typeof ContainmentKindSchema>;

const NonEmptyCodeSchema = z.string().trim().min(1);

// @invariant [INV-01], [INV-08]
export const SeedCatalogItemSchema = z
  .object({
    sku_code: NonEmptyCodeSchema,
    name: NonEmptyCodeSchema,
    cost_class: CostClassSchema,
    stage: InstallationStageSchema.nullable(),
    catalog_sub_group: z.string().trim().min(1).nullable().default(null),
    uom: CatalogUomSchema,
    norm_minutes_tenths: z.number().int().min(0),
    norm_maturity_status: NormMaturityStatusSchema,
    client_supplied: z.boolean().default(false),
    warranty_clause_key: z.string().trim().min(1).nullable().default(null),
    cancellation_status: CancellationStatusSchema.default('ACTIVE'),
    client_price_cents: NonNegativeCentsBigIntSchema,
    purchase_cost_cents: NonNegativeCentsBigIntSchema,
    is_active: z.boolean().default(true),
    pack_length_mm: z.number().int().positive().nullable().default(null),
    attributes: z
      .record(z.string(), z.union([z.string(), z.number().int(), z.boolean()]))
      .optional(),
  })
  .superRefine((item, ctx) => {
    if (item.norm_maturity_status !== 'SHADOW_RUN') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['norm_maturity_status'],
        message: `SEED_NORM_MATURITY_MUST_BE_SHADOW_RUN:${item.sku_code}`,
      });
    }

    if (item.sku_code === 'ESTIMATION_FEE_SKU' && item.cost_class !== 'ENGINEERING_SERVICE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['cost_class'],
        message: 'ESTIMATION_FEE_MUST_BE_ENGINEERING_SERVICE',
      });
    }

    if (item.cost_class === 'MATERIAL_SUPPLY') {
      if (item.stage === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['stage'],
          message: `MATERIAL_SUPPLY_STAGE_REQUIRED:${item.sku_code}`,
        });
      }
      if (item.norm_minutes_tenths !== 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['norm_minutes_tenths'],
          message: `COST_CLASS_MIXED_LINE:${item.sku_code}:MATERIAL_SUPPLY_WITH_NORM`,
        });
      }
      if (item.client_supplied) {
        if (item.client_price_cents !== 0n || item.purchase_cost_cents !== 0n) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['client_price_cents'],
            message: `CLIENT_SUPPLIED_MUST_HAVE_ZERO_CENTS:${item.sku_code}`,
          });
        }
        if (item.warranty_clause_key === null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['warranty_clause_key'],
            message: `CLIENT_SUPPLIED_WARRANTY_CLAUSE_REQUIRED:${item.sku_code}`,
          });
        }
      }
    } else if (item.cost_class === 'FIELD_LABOR') {
      if (item.stage === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['stage'],
          message: `FIELD_LABOR_STAGE_REQUIRED:${item.sku_code}`,
        });
      }
      if (item.norm_minutes_tenths <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['norm_minutes_tenths'],
          message: `BOM_NORM_MISSING:${item.sku_code}`,
        });
      }
      if (item.purchase_cost_cents !== 0n) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['purchase_cost_cents'],
          message: `COST_CLASS_MIXED_LINE:${item.sku_code}:FIELD_LABOR_WITH_PURCHASE_COST`,
        });
      }
      if (item.client_supplied) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['client_supplied'],
          message: `CLIENT_SUPPLIED_ON_LABOR_LINE:${item.sku_code}`,
        });
      }
    } else {
      // ENGINEERING_SERVICE
      if (item.norm_minutes_tenths !== 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['norm_minutes_tenths'],
          message: `ENGINEERING_SERVICE_HAS_NORM:${item.sku_code}`,
        });
      }
      if (item.purchase_cost_cents !== 0n) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['purchase_cost_cents'],
          message: `COST_CLASS_MIXED_LINE:${item.sku_code}:ENGINEERING_SERVICE_WITH_PURCHASE_COST`,
        });
      }
      if (item.client_supplied) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['client_supplied'],
          message: `ENGINEERING_SERVICE_CANNOT_BE_CLIENT_SUPPLIED:${item.sku_code}`,
        });
      }
    }
  });

export type SeedCatalogItem = z.infer<typeof SeedCatalogItemSchema>;

export const SeedAssemblyComponentSchema = z.object({
  sku_code: NonEmptyCodeSchema,
  qty: z.number().int().positive(),
  role: AssemblyComponentRoleSchema,
  condition_key: z.string().trim().min(1).nullable().default(null),
  counts_as_modular_gang: z.boolean().default(false),
  sort_order: z.number().int().min(0),
});
export type SeedAssemblyComponent = z.infer<typeof SeedAssemblyComponentSchema>;

export const SeedPointAssemblySchema = z
  .object({
    assembly_code: NonEmptyCodeSchema,
    name: NonEmptyCodeSchema,
    tab: ClaimTabKeySchema,
    node_kind: PlanNodeKindSchema,
    norm_maturity_status: NormMaturityStatusSchema,
    cancellation_status: CancellationStatusSchema.default('ACTIVE'),
    components: z.array(SeedAssemblyComponentSchema).min(1),
  })
  .superRefine((pa, ctx) => {
    if (pa.norm_maturity_status !== 'SHADOW_RUN') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['norm_maturity_status'],
        message: `SEED_NORM_MATURITY_MUST_BE_SHADOW_RUN:${pa.assembly_code}`,
      });
    }
    const seenOrders = new Set<number>();
    pa.components.forEach((comp, idx) => {
      if (seenOrders.has(comp.sort_order)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['components', idx, 'sort_order'],
          message: `DUPLICATE_COMPONENT_SORT_ORDER:${pa.assembly_code}:${String(comp.sort_order)}`,
        });
      }
      seenOrders.add(comp.sort_order);
    });
  });
export type SeedPointAssembly = z.infer<typeof SeedPointAssemblySchema>;

export const ContainmentFittingsSchema = z.object({
  bendSku: z.string().trim().min(1).nullable(),
  teeSku: z.string().trim().min(1).nullable(),
  couplerSku: z.string().trim().min(1).nullable(),
  dividerSku: z.string().trim().min(1).nullable(),
  fastenerSku: z.string().trim().min(1).nullable(),
  pullBoxSku: z.string().trim().min(1).nullable(),
});
export type ContainmentFittings = z.infer<typeof ContainmentFittingsSchema>;

export const SeedContainmentAssemblySchema = z
  .object({
    assembly_code: NonEmptyCodeSchema,
    name: NonEmptyCodeSchema,
    kind: ContainmentKindSchema,
    width_mm: z.number().int().positive(),
    height_mm: z.number().int().positive(),
    piece_length_mm: z.number().int().positive(),
    fastener_spacing_mm: z.number().int().positive(),
    divider_capable: z.boolean(),
    max_fill_bps: z.number().int().min(1).max(10000).default(4500),
    carrier_sku_code: z.string().trim().min(1).nullable().default(null),
    labor_sku_code: z.string().trim().min(1).nullable().default(null),
    fittings: ContainmentFittingsSchema,
    norm_maturity_status: NormMaturityStatusSchema,
    cancellation_status: CancellationStatusSchema.default('ACTIVE'),
  })
  .superRefine((ca, ctx) => {
    if (ca.norm_maturity_status !== 'SHADOW_RUN') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['norm_maturity_status'],
        message: `SEED_NORM_MATURITY_MUST_BE_SHADOW_RUN:${ca.assembly_code}`,
      });
    }
    if (ca.divider_capable && ca.fittings.dividerSku === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fittings', 'dividerSku'],
        message: `DIVIDER_CAPABLE_REQUIRES_DIVIDER_SKU:${ca.assembly_code}`,
      });
    }
  });
export type SeedContainmentAssembly = z.infer<typeof SeedContainmentAssemblySchema>;

// @invariant [INV-01], [INV-08]
export const CyprusSeedCatalogSchema = z
  .object({
    schema_version: z.literal(1),
    profile_id: z.literal('CY_BS7671'),
    catalog_items: z.array(SeedCatalogItemSchema).min(1),
    point_assemblies: z.array(SeedPointAssemblySchema).min(1),
    containment_assemblies: z.array(SeedContainmentAssemblySchema).min(1),
  })
  .superRefine((pkg, ctx) => {
    const itemBySku = new Map<string, SeedCatalogItem>();

    pkg.catalog_items.forEach((item, idx) => {
      if (itemBySku.has(item.sku_code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['catalog_items', idx, 'sku_code'],
          message: `DUPLICATE_CATALOG_SKU:${item.sku_code}`,
        });
      } else {
        itemBySku.set(item.sku_code, item);
      }
    });

    // Mandatory system SKUs (01 §2.1, §2.6, §3.1, §9.6)
    const estimationFee = itemBySku.get('ESTIMATION_FEE_SKU');
    if (estimationFee === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'MISSING_SYSTEM_SKU:ESTIMATION_FEE_SKU',
      });
    } else if (estimationFee.cost_class !== 'ENGINEERING_SERVICE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'INVALID_SYSTEM_SKU:ESTIMATION_FEE_SKU',
      });
    }

    const extRing = itemBySku.get('EXT_RING_10MM');
    if (extRing === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'MISSING_SYSTEM_SKU:EXT_RING_10MM',
      });
    } else if (extRing.cost_class !== 'MATERIAL_SUPPLY' || extRing.stage !== 'STAGE_1_BOXES') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'INVALID_SYSTEM_SKU:EXT_RING_10MM',
      });
    }

    const shellyBracket = itemBySku.get('DIN_RAIL_BRACKET_SHELLY_PLUS');
    if (shellyBracket === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'MISSING_SYSTEM_SKU:DIN_RAIL_BRACKET_SHELLY_PLUS',
      });
    } else if (
      shellyBracket.cost_class !== 'MATERIAL_SUPPLY' ||
      shellyBracket.stage !== 'STAGE_4_DB_ENCLOSURES'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'INVALID_SYSTEM_SKU:DIN_RAIL_BRACKET_SHELLY_PLUS',
      });
    }

    // Paired labor check for EXT_RING_10MM (either explicit STAGE_1_BOXES ring FIELD_LABOR SKU or point_assembly)
    const hasDirectExtRingLabor = pkg.catalog_items.some(
      (it) =>
        it.cost_class === 'FIELD_LABOR' &&
        it.stage === 'STAGE_1_BOXES' &&
        it.sku_code.includes('EXT_RING'),
    );
    const hasPointAssemblyExtRingLabor = pkg.point_assemblies.some((pa) => {
      const usesRing = pa.components.some((c) => c.sku_code === 'EXT_RING_10MM');
      const hasStage1Labor = pa.components.some((c) => {
        const ref = itemBySku.get(c.sku_code);
        return ref?.cost_class === 'FIELD_LABOR' && ref.stage === 'STAGE_1_BOXES';
      });
      return usesRing && hasStage1Labor;
    });
    if (extRing !== undefined && !hasDirectExtRingLabor && !hasPointAssemblyExtRingLabor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['catalog_items'],
        message: 'MISSING_EXT_RING_PAIRED_LABOR',
      });
    }

    // Unique assembly_code & referential integrity
    const seenAssemblyCodes = new Set<string>();

    pkg.point_assemblies.forEach((pa, paIdx) => {
      if (seenAssemblyCodes.has(pa.assembly_code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['point_assemblies', paIdx, 'assembly_code'],
          message: `DUPLICATE_ASSEMBLY_CODE:${pa.assembly_code}`,
        });
      }
      seenAssemblyCodes.add(pa.assembly_code);

      pa.components.forEach((comp, compIdx) => {
        if (!itemBySku.has(comp.sku_code)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['point_assemblies', paIdx, 'components', compIdx, 'sku_code'],
            message: `DANGLING_COMPONENT_SKU:${pa.assembly_code}:${comp.sku_code}`,
          });
        }
      });
    });

    const fittingKeys: ReadonlyArray<keyof ContainmentFittings> = [
      'bendSku',
      'teeSku',
      'couplerSku',
      'dividerSku',
      'fastenerSku',
      'pullBoxSku',
    ];

    pkg.containment_assemblies.forEach((ca, caIdx) => {
      if (seenAssemblyCodes.has(ca.assembly_code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['containment_assemblies', caIdx, 'assembly_code'],
          message: `DUPLICATE_ASSEMBLY_CODE:${ca.assembly_code}`,
        });
      }
      seenAssemblyCodes.add(ca.assembly_code);

      if (ca.carrier_sku_code !== null && !itemBySku.has(ca.carrier_sku_code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['containment_assemblies', caIdx, 'carrier_sku_code'],
          message: `DANGLING_CARRIER_SKU:${ca.assembly_code}:${ca.carrier_sku_code}`,
        });
      }

      if (ca.labor_sku_code !== null && !itemBySku.has(ca.labor_sku_code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['containment_assemblies', caIdx, 'labor_sku_code'],
          message: `DANGLING_LABOR_SKU:${ca.assembly_code}:${ca.labor_sku_code}`,
        });
      }

      for (const fKey of fittingKeys) {
        const refSku = ca.fittings[fKey];
        if (refSku !== null && !itemBySku.has(refSku)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['containment_assemblies', caIdx, 'fittings', fKey],
            message: `DANGLING_FITTING_SKU:${ca.assembly_code}:${fKey}:${refSku}`,
          });
        }
      }
    });
  });

export type CyprusSeedCatalog = z.infer<typeof CyprusSeedCatalogSchema>;

export class SeedCatalogValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`SEED_CATALOG_VALIDATION_ERROR: ${issues.join(' | ')}`);
    this.name = 'SeedCatalogValidationError';
    this.issues = issues;
  }
}

export function parseCyprusSeedCatalogJson(input: string | unknown): CyprusSeedCatalog {
  let rawObj: unknown = input;
  if (typeof input === 'string') {
    try {
      rawObj = JSON.parse(input) as unknown;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new SeedCatalogValidationError([`INVALID_JSON:${msg}`]);
    }
  }
  const parsed = CyprusSeedCatalogSchema.safeParse(rawObj);
  if (!parsed.success) {
    const formatted = parsed.error.issues.map((iss) => {
      const p = iss.path.map(String).join('.');
      return p.length > 0 ? `${p}: ${iss.message}` : iss.message;
    });
    throw new SeedCatalogValidationError(formatted);
  }
  return parsed.data;
}

export function loadCyprusSeedCatalogFromFile(filePath: string): CyprusSeedCatalog {
  const rawText = readFileSync(filePath, 'utf8');
  return parseCyprusSeedCatalogJson(rawText);
}

// @invariant [INV-03]
export function computeSeedCatalogHash(catalog: CyprusSeedCatalog): string {
  return computeSnapshotPayloadHash(catalog);
}

// ---------------------------------------------------------------------------
// Deterministic RFC-4180 CSV Serializer & Parser for catalog_items ([INV-01])
// ---------------------------------------------------------------------------

export const CATALOG_CSV_COLUMNS = [
  'sku_code',
  'name',
  'cost_class',
  'stage',
  'catalog_sub_group',
  'uom',
  'norm_minutes_tenths',
  'norm_maturity_status',
  'client_supplied',
  'warranty_clause_key',
  'cancellation_status',
  'client_price_cents',
  'purchase_cost_cents',
  'is_active',
  'pack_length_mm',
] as const;

function escapeCsvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCatalogItemsCsv(items: readonly SeedCatalogItem[]): string {
  const lines: string[] = [CATALOG_CSV_COLUMNS.join(',')];
  for (const item of items) {
    const row = [
      item.sku_code,
      item.name,
      item.cost_class,
      item.stage ?? '',
      item.catalog_sub_group ?? '',
      item.uom,
      String(item.norm_minutes_tenths),
      item.norm_maturity_status,
      item.client_supplied ? 'true' : 'false',
      item.warranty_clause_key ?? '',
      item.cancellation_status,
      item.client_price_cents.toString(10),
      item.purchase_cost_cents.toString(10),
      item.is_active ? 'true' : 'false',
      item.pack_length_mm !== null ? String(item.pack_length_mm) : '',
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function splitCsvRecords(csvText: string): string[][] {
  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let i = 0;
  const n = csvText.length;

  while (i < n) {
    const ch = csvText[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < n && csvText[i + 1] === '"') {
          currentCell += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        currentCell += ch;
        i += 1;
      }
    } else if (ch === '"') {
      if (currentCell.length > 0) {
        throw new SeedCatalogValidationError(['CSV_MALFORMED_QUOTE']);
      }
      inQuotes = true;
      i += 1;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
      i += 1;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && i + 1 < n && csvText[i + 1] === '\n') {
        i += 2;
      } else {
        i += 1;
      }
      currentRow.push(currentCell);
      currentCell = '';
      const isBlankTrailing = currentRow.length === 1 && currentRow[0]!.trim().length === 0;
      if (!isBlankTrailing) {
        records.push(currentRow);
      }
      currentRow = [];
    } else {
      currentCell += ch;
      i += 1;
    }
  }

  if (inQuotes) {
    throw new SeedCatalogValidationError(['CSV_UNTERMINATED_QUOTE']);
  }

  if (currentRow.length > 0 || currentCell.length > 0) {
    currentRow.push(currentCell);
    const isBlankTrailing = currentRow.length === 1 && currentRow[0]!.trim().length === 0;
    if (!isBlankTrailing) {
      records.push(currentRow);
    }
  }

  return records;
}

function parseStrictNonNegativeSafeInt(raw: string, fieldName: string, rowNo: number): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new SeedCatalogValidationError([
      `CSV_NON_INTEGER_${fieldName.toUpperCase()}:row=${String(rowNo)}:'${raw}'`,
    ]);
  }
  const asBig = BigInt(trimmed);
  if (asBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new SeedCatalogValidationError([
      `CSV_UNSAFE_INTEGER_${fieldName.toUpperCase()}:row=${String(rowNo)}`,
    ]);
  }
  return Number(asBig);
}

function parseStrictNonNegativeBigIntCents(raw: string, fieldName: string, rowNo: number): bigint {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new SeedCatalogValidationError([
      `CSV_NON_INTEGER_${fieldName.toUpperCase()}:row=${String(rowNo)}:'${raw}'`,
    ]);
  }
  return BigInt(trimmed);
}

function parseStrictCsvBoolean(raw: string, fieldName: string, rowNo: number): boolean {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  throw new SeedCatalogValidationError([
    `CSV_INVALID_BOOLEAN_${fieldName.toUpperCase()}:row=${String(rowNo)}:'${raw}'`,
  ]);
}

// @invariant [INV-01], [INV-08]
export function parseCatalogItemsCsv(csvText: string): SeedCatalogItem[] {
  const records = splitCsvRecords(csvText);
  if (records.length < 2) {
    throw new SeedCatalogValidationError(['CSV_EMPTY_OR_HEADER_ONLY']);
  }

  const header = records[0]!.map((h) => h.trim());
  const colIndex = new Map<string, number>();
  header.forEach((col, idx) => {
    colIndex.set(col, idx);
  });

  const requiredCols = [
    'sku_code',
    'name',
    'cost_class',
    'stage',
    'uom',
    'norm_minutes_tenths',
    'norm_maturity_status',
    'client_supplied',
    'client_price_cents',
    'purchase_cost_cents',
  ];
  const missingCols = requiredCols.filter((c) => !colIndex.has(c));
  if (missingCols.length > 0) {
    throw new SeedCatalogValidationError([`CSV_MISSING_COLUMNS:${missingCols.join(',')}`]);
  }

  const getCell = (row: readonly string[], col: string): string => {
    const idx = colIndex.get(col);
    if (idx === undefined) return '';
    return row[idx] ?? '';
  };

  const items: SeedCatalogItem[] = [];
  const seenSkus = new Set<string>();
  const issues: string[] = [];

  for (let r = 1; r < records.length; r += 1) {
    const row = records[r]!;
    const rowNo = r + 1;
    if (row.length !== header.length) {
      issues.push(
        `CSV_COLUMN_COUNT_MISMATCH:row=${String(rowNo)}:expected=${String(header.length)}:got=${String(row.length)}`,
      );
      continue;
    }

    const stageRaw = getCell(row, 'stage').trim();
    const subGroupRaw = getCell(row, 'catalog_sub_group').trim();
    const warrantyRaw = getCell(row, 'warranty_clause_key').trim();
    const cancelRaw = getCell(row, 'cancellation_status').trim();
    const activeRaw = getCell(row, 'is_active').trim();
    const packLenRaw = getCell(row, 'pack_length_mm').trim();

    const candidate = {
      sku_code: getCell(row, 'sku_code').trim(),
      name: getCell(row, 'name').trim(),
      cost_class: getCell(row, 'cost_class').trim(),
      stage: stageRaw.length > 0 ? stageRaw : null,
      catalog_sub_group: subGroupRaw.length > 0 ? subGroupRaw : null,
      uom: getCell(row, 'uom').trim(),
      norm_minutes_tenths: parseStrictNonNegativeSafeInt(
        getCell(row, 'norm_minutes_tenths'),
        'norm_minutes_tenths',
        rowNo,
      ),
      norm_maturity_status: getCell(row, 'norm_maturity_status').trim(),
      client_supplied: parseStrictCsvBoolean(
        getCell(row, 'client_supplied'),
        'client_supplied',
        rowNo,
      ),
      warranty_clause_key: warrantyRaw.length > 0 ? warrantyRaw : null,
      cancellation_status: cancelRaw.length > 0 ? cancelRaw : 'ACTIVE',
      client_price_cents: parseStrictNonNegativeBigIntCents(
        getCell(row, 'client_price_cents'),
        'client_price_cents',
        rowNo,
      ),
      purchase_cost_cents: parseStrictNonNegativeBigIntCents(
        getCell(row, 'purchase_cost_cents'),
        'purchase_cost_cents',
        rowNo,
      ),
      is_active:
        activeRaw.length > 0 ? parseStrictCsvBoolean(activeRaw, 'is_active', rowNo) : true,
      pack_length_mm:
        packLenRaw.length > 0
          ? parseStrictNonNegativeSafeInt(packLenRaw, 'pack_length_mm', rowNo)
          : null,
    };

    const parsed = SeedCatalogItemSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const iss of parsed.error.issues) {
        issues.push(`row=${String(rowNo)}(${candidate.sku_code}): ${iss.message}`);
      }
      continue;
    }

    if (seenSkus.has(parsed.data.sku_code)) {
      issues.push(`DUPLICATE_CATALOG_SKU:${parsed.data.sku_code}`);
      continue;
    }
    seenSkus.add(parsed.data.sku_code);
    items.push(parsed.data);
  }

  if (issues.length > 0) {
    throw new SeedCatalogValidationError(issues);
  }

  return items;
}

// ---------------------------------------------------------------------------
// Pre-flight 0 + 7 Pockets Margin Audit against RulesParameters ([INV-08], [CTR-08])
// ---------------------------------------------------------------------------

export interface CatalogMarginAuditIssue {
  readonly sku_code: string;
  readonly cost_class: CostClass;
  readonly stage: InstallationStage | null;
  readonly client_price_cents: bigint;
  readonly purchase_cost_cents: bigint;
  readonly norm_minutes_tenths: number;
  readonly norm_labor_value_cents: bigint;
  readonly margin_p7_cents: bigint;
  readonly code: 'NEGATIVE_LINE_CONTRIBUTION';
  readonly severity: 'HARD_BLOCK';
  readonly detail: string;
}

export interface CatalogMarginAuditReport {
  readonly total_items_audited: number;
  readonly passed_count: number;
  readonly blocked_count: number;
  readonly has_blocking_issues: boolean;
  readonly issues: readonly CatalogMarginAuditIssue[];
}

// @contract [CTR-02], [CTR-08]
// @invariant [INV-01], [INV-08]
export function auditCatalogMarginAgainstRules(
  catalogOrItems: CyprusSeedCatalog | readonly SeedCatalogItem[],
  rules: RulesParameters,
): CatalogMarginAuditReport {
  const items: readonly SeedCatalogItem[] = Array.isArray(catalogOrItems)
    ? catalogOrItems
    : (catalogOrItems as CyprusSeedCatalog).catalog_items;

  const issues: CatalogMarginAuditIssue[] = [];
  let audited = 0;

  for (const item of items) {
    if (!item.is_active || item.cancellation_status === 'CANCELLED_PRE_START') {
      continue;
    }
    audited += 1;
    const alloc = allocateQuoteLineToPockets(
      {
        lineId: item.sku_code,
        costClass: item.cost_class,
        stage: item.stage,
        clientPriceCents: item.client_price_cents,
        materialPurchaseCents: item.purchase_cost_cents,
        seededNormMinutesTenths: item.norm_minutes_tenths,
        clientSupplied: item.client_supplied,
        cancellationStatus: item.cancellation_status,
      },
      rules,
    );

    if (alloc.blocksQuoteFreeze) {
      const sig = alloc.signals.find((s) => s.code === 'NEGATIVE_LINE_CONTRIBUTION');
      issues.push({
        sku_code: item.sku_code,
        cost_class: item.cost_class,
        stage: item.stage,
        client_price_cents: item.client_price_cents,
        purchase_cost_cents: item.purchase_cost_cents,
        norm_minutes_tenths: item.norm_minutes_tenths,
        norm_labor_value_cents: alloc.normLaborValueCents,
        margin_p7_cents: alloc.pockets.P7_MARGIN,
        code: 'NEGATIVE_LINE_CONTRIBUTION',
        severity: 'HARD_BLOCK',
        detail:
          sig?.detail ??
          `SKU '${item.sku_code}' produces negative P7_MARGIN=${alloc.pockets.P7_MARGIN.toString()} cents`,
      });
    }
  }

  return {
    total_items_audited: audited,
    passed_count: audited - issues.length,
    blocked_count: issues.length,
    has_blocking_issues: issues.length > 0,
    issues,
  };
}
