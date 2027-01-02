// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-07], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-08]
// @contract-role [CTR-01], [CTR-02], [CTR-03] producer
// @contract-role [CTR-08] consumer
import {
  BillingSnapshotEnvelopeSchema,
  BillingSnapshotSchema,
  BudgetAllocationSnapshotEnvelopeSchema,
  BudgetAllocationSnapshotSchema,
  INSTALLATION_STAGES,
  TaskProjectionSnapshotEnvelopeSchema,
  TaskProjectionSnapshotSchema,
  buildSnapshotEnvelope,
  canonicalJson,
  computeSnapshotPayloadHash,
  findZeroCentsViolations,
  parseRulesParameters,
  type BillingSnapshot,
  type BudgetAdjustment,
  type BudgetAllocationLine,
  type BudgetAllocationSnapshot,
  type CancellationStatus,
  type CostClass,
  type CyVatCode,
  type EmployeeRole,
  type InstallationStage,
  type NegativeContributionOverride,
  type NormMaturityStatus,
  type ProjectStandDownStatus,
  type RulesParameters,
  type SnapshotEnvelope,
  type TaskProjectionSnapshot,
} from '@dos-cgm/snapshots';
import {
  assertSafeInt,
  divCeilInt,
  divFloorInt,
  encodeSha256CrockfordBase32_26,
  lBomConduitMm,
} from './cy_bs7671.js';
import { splitByBps } from './math.js';
import {
  allocateQuoteLineToPockets,
  buildProjectBudgetFromSnapshot,
  type DirectorLineOverride,
  type LinePocketAllocationResult,
  type ProjectBudgetState,
} from './pockets.js';
import type {
  CatalogUom,
  CyprusSeedCatalog,
  SeedCatalogItem,
  SeedContainmentAssembly,
  SeedPointAssembly,
} from './seed-catalog.js';
import type { GraphSolveResult } from './solver.js';

export type BomLineSourceKind =
  | 'SOLVER_GRAPH'
  | 'CATALOG_ITEM'
  | 'POINT_ASSEMBLY'
  | 'CONTAINMENT_ASSEMBLY'
  | 'MANUAL';

export interface PlacedPointAssemblyInput {
  readonly placementId: string;
  readonly assemblyCode: string;
  readonly qty?: number | undefined;
  readonly floorId?: string | null | undefined;
  readonly roomId?: string | null | undefined;
  readonly zDatum?: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null | undefined;
  readonly zMm?: number | null | undefined;
  readonly enabledConditions?: readonly string[] | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly acceptedStages?: readonly InstallationStage[] | undefined;
  readonly sourceClaimIds?: readonly string[] | undefined;
}

export interface PlacedContainmentInput {
  readonly placementId: string;
  readonly assemblyCode: string;
  readonly rawLengthMm: number;
  readonly bendsCount?: number | undefined;
  readonly junctionsCount?: number | undefined;
  readonly dividerRequired?: boolean | undefined;
  readonly floorId?: string | null | undefined;
  readonly roomId?: string | null | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly acceptedStages?: readonly InstallationStage[] | undefined;
  readonly sourceClaimIds?: readonly string[] | undefined;
}

export interface PlacedCatalogItemInput {
  readonly skuCode: string;
  readonly qty: number;
  readonly floorId?: string | null | undefined;
  readonly roomId?: string | null | undefined;
  readonly zDatum?: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null | undefined;
  readonly zMm?: number | null | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly acceptedStages?: readonly InstallationStage[] | undefined;
  readonly sourceClaimIds?: readonly string[] | undefined;
}

export interface QuoteVersionPriceNormOverride {
  readonly overrideTargetKey: string;
  readonly skuCode?: string | undefined;
  readonly stage?: InstallationStage | null | undefined;
  readonly costClass?: CostClass | undefined;
  readonly overrideUnitPriceCents?: bigint | null | undefined;
  readonly overrideNormMinutesTenths?: number | null | undefined;
  readonly reason?: string | null | undefined;
  readonly overriddenBy?: string | undefined;
}

export interface QuoteVersionCostOverride {
  readonly overrideTargetKey: string;
  readonly skuCode?: string | undefined;
  readonly overrideMaterialPurchaseCents: bigint;
  readonly reason?: string | null | undefined;
  readonly overriddenBy?: string | undefined;
}

export interface ManualQuoteLineInput {
  readonly manualKey: string;
  readonly skuCode: string;
  readonly description: string;
  readonly costClass: CostClass;
  readonly stage: InstallationStage | null;
  readonly qty: number;
  readonly uom?: CatalogUom | undefined;
  readonly unitPriceCents: bigint;
  readonly unitMaterialPurchaseCents?: bigint | undefined;
  readonly unitNormMinutesTenths?: number | undefined;
  readonly normMaturityStatus?: NormMaturityStatus | undefined;
  readonly gangsCount?: number | undefined;
  readonly clientSupplied?: boolean | undefined;
  readonly warrantyClauseKey?: string | null | undefined;
  readonly catalogSubGroup?: string | null | undefined;
  readonly floorId?: string | null | undefined;
  readonly roomId?: string | null | undefined;
  readonly zDatum?: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null | undefined;
  readonly zMm?: number | null | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly isRoughinBasket?: boolean | undefined;
  readonly reason?: string | null | undefined;
}

export interface CommercialDiscountInput {
  readonly amountCents: bigint;
  readonly reason: string;
  readonly actorRole?: EmployeeRole | undefined;
  readonly targetSkuCode?: string | null | undefined;
  readonly deductEstimationFee?: boolean | undefined;
}

export interface CompileQuoteBomInput {
  readonly organizationId: string;
  readonly projectId: string;
  readonly quoteVersionId: string;
  readonly customerId: string;
  readonly rulesVersionId?: string | undefined;
  readonly createdAt?: string | undefined;
  readonly standDownStatus?: ProjectStandDownStatus | undefined;
  readonly solveResult: GraphSolveResult;
  readonly catalog: CyprusSeedCatalog;
  readonly rules: RulesParameters;
  readonly placedAssemblies?: readonly PlacedPointAssemblyInput[] | undefined;
  readonly placedContainments?: readonly PlacedContainmentInput[] | undefined;
  readonly extraCatalogItems?: readonly PlacedCatalogItemInput[] | undefined;
  readonly includeEstimationFee?: boolean | undefined;
  readonly clientSuppliedSkus?: ReadonlySet<string> | readonly string[] | undefined;
  readonly priceAndNormOverrides?: readonly QuoteVersionPriceNormOverride[] | undefined;
  readonly costOverrides?: readonly QuoteVersionCostOverride[] | undefined;
  readonly manualLines?: readonly ManualQuoteLineInput[] | undefined;
  readonly directorDiscount?: CommercialDiscountInput | null | undefined;
  readonly negativeContributionOverrides?:
    | ReadonlyMap<string, DirectorLineOverride>
    | Readonly<Record<string, DirectorLineOverride>>
    | undefined;
  readonly defaultVatCode?: CyVatCode | undefined;
}

export interface CompileBomAlert {
  readonly alert_key: string;
  readonly severity: 'INFO' | 'WARN' | 'ERROR' | 'HARD_BLOCK';
  readonly blocking: boolean;
  readonly subject_id: string;
  readonly detail: string;
}

export interface CompiledQuoteLine {
  readonly lineId: string;
  readonly lineNo: number;
  readonly overrideTargetKey: string;
  readonly sourceKind: BomLineSourceKind;
  readonly pointAssemblyCode: string | null;
  readonly skuCode: string;
  readonly description: string;
  readonly stage: InstallationStage | null;
  readonly costClass: CostClass;
  readonly catalogSubGroup: string | null;
  readonly floorId: string | null;
  readonly roomId: string | null;
  readonly qty: number;
  readonly uom: CatalogUom;
  readonly gangsCountPerUnit: number;
  readonly totalGangsCount: number;
  readonly isManual: boolean;
  readonly isRoughinBasket: boolean;
  readonly clientSupplied: boolean;
  readonly warrantyClauseKey: string | null;
  readonly isPriceOverridden: boolean;
  readonly isNormOverridden: boolean;
  readonly isCostOverridden: boolean;
  readonly unitNormMinutesTenths: number;
  readonly lineNormMinutesTenths: number;
  readonly normMaturityStatus: NormMaturityStatus;
  readonly cancellationStatus: CancellationStatus;
  readonly sourceClaimIds: readonly string[];
  readonly unitPriceCents: bigint;
  readonly lineTotalCents: bigint;
  readonly unitMaterialPurchaseCents: bigint;
  readonly lineMaterialPurchaseCents: bigint;
  readonly taxRuleCode: CyVatCode;
}

export interface CompiledQuoteTotals {
  readonly subtotalCents: bigint;
  readonly estimationFeeCents: bigint;
  readonly discountBaseCents: bigint;
  readonly discountCents: bigint;
  readonly totalCents: bigint;
  readonly graphExpectedRoughinCents: bigint;
  readonly milestoneAmountsCents: readonly [bigint, bigint, bigint];
  readonly totalModularGangs: number;
}

export interface CompileQuoteBomResult {
  readonly projectId: string;
  readonly quoteVersionId: string;
  readonly rulesVersionId: string;
  readonly payloadHash: string;
  readonly canFreezeAndApprove: boolean;
  readonly lines: readonly CompiledQuoteLine[];
  readonly totals: CompiledQuoteTotals;
  readonly linePocketAllocations: readonly LinePocketAllocationResult[];
  readonly projectBudget: ProjectBudgetState | null;
  readonly warrantyDemarcationClauses: readonly string[];
  readonly alerts: readonly CompileBomAlert[];
  readonly ctr01TaskProjection: TaskProjectionSnapshot | null;
  readonly ctr01Envelope: SnapshotEnvelope<'CTR-01', TaskProjectionSnapshot> | null;
  readonly ctr02BudgetAllocation: BudgetAllocationSnapshot | null;
  readonly ctr02Envelope: SnapshotEnvelope<'CTR-02', BudgetAllocationSnapshot> | null;
  readonly ctr03Billing: BillingSnapshot | null;
  readonly ctr03Envelope: SnapshotEnvelope<'CTR-03', BillingSnapshot> | null;
}

export interface EngineeringProjectedLine {
  readonly lineId: string;
  readonly lineNo: number;
  readonly sourceKind: BomLineSourceKind;
  readonly pointAssemblyCode: string | null;
  readonly skuCode: string;
  readonly description: string;
  readonly stage: InstallationStage | null;
  readonly costClass: CostClass;
  readonly catalogSubGroup: string | null;
  readonly floorId: string | null;
  readonly roomId: string | null;
  readonly qty: number;
  readonly uom: CatalogUom;
  readonly totalGangsCount: number;
  readonly isManual: boolean;
  readonly clientSupplied: boolean;
  readonly warrantyClauseKey: string | null;
  readonly unitNormMinutesTenths: number;
  readonly lineNormMinutesTenths: number;
  readonly normMaturityStatus: NormMaturityStatus;
  readonly cancellationStatus: CancellationStatus;
  readonly sourceClaimIds: readonly string[];
}

export interface EngineeringQuoteProjection {
  readonly projectId: string;
  readonly quoteVersionId: string;
  readonly rulesVersionId: string;
  readonly canFreezeAndApprove: boolean;
  readonly totalModularGangs: number;
  readonly lines: readonly EngineeringProjectedLine[];
  readonly warrantyDemarcationClauses: readonly string[];
  readonly alerts: readonly CompileBomAlert[];
  readonly ctr01TaskProjection: TaskProjectionSnapshot | null;
}

// ---------------------------------------------------------------------------
// Deterministic Key & Helper Utilities
// ---------------------------------------------------------------------------

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const STAGE_ORDER_MAP: Readonly<Record<InstallationStage, number>> = Object.freeze(
  Object.fromEntries(INSTALLATION_STAGES.map((st, idx) => [st, idx])) as Record<
    InstallationStage,
    number
  >,
);

const ROUGHIN_STAGES = new Set<InstallationStage>([
  'STAGE_1_BOXES',
  'STAGE_2_CONTAINMENT',
  'STAGE_3_CABLING',
]);

function stageRank(stage: InstallationStage | null): number {
  if (stage === null) return 99;
  return STAGE_ORDER_MAP[stage];
}

function requiredGradeForStage(stage: InstallationStage): EmployeeRole {
  switch (stage) {
    case 'STAGE_1_BOXES':
    case 'STAGE_2_CONTAINMENT':
      return 'EM';
    case 'STAGE_3_CABLING':
    case 'STAGE_5_SECOND_FIX':
      return 'E';
    case 'STAGE_4_DB_ENCLOSURES':
      return 'AE';
    case 'STAGE_6_TESTING_EAC':
      return 'EE';
  }
}

function milestoneTemplateForStage(stage: InstallationStage): string | null {
  if (
    stage === 'STAGE_1_BOXES' ||
    stage === 'STAGE_2_CONTAINMENT' ||
    stage === 'STAGE_3_CABLING'
  ) {
    return 'MS2_STAGES_1_TO_3';
  }
  if (stage === 'STAGE_6_TESTING_EAC') {
    return 'MS3_STAGE_6_EAC';
  }
  return null;
}

export function computeOverrideTargetKey(params: {
  readonly stage: InstallationStage | null;
  readonly costClass: CostClass;
  readonly skuCode: string;
  readonly isManual?: boolean | undefined;
  readonly manualKey?: string | undefined;
}): string {
  if (params.isManual === true && params.manualKey !== undefined) {
    return `MANUAL:${params.manualKey}`;
  }
  return `LINE:${params.stage ?? 'GLOBAL'}:${params.costClass}:${params.skuCode}`;
}

function computeDeterministicLineId(
  quoteVersionId: string,
  overrideTargetKey: string,
  cancellationStatus: CancellationStatus,
): string {
  const canonical = canonicalJson({
    c: cancellationStatus,
    k: overrideTargetKey,
    q: quoteVersionId,
  });
  return `QLN-${encodeSha256CrockfordBase32_26(canonical)}`;
}

function toClientSuppliedSet(
  raw: ReadonlySet<string> | readonly string[] | undefined,
): Set<string> {
  if (raw === undefined) return new Set<string>();
  if (raw instanceof Set) return new Set<string>(raw);
  return new Set<string>(raw as readonly string[]);
}

function lookupDirectorNegativeOverride(
  source:
    | ReadonlyMap<string, DirectorLineOverride>
    | Readonly<Record<string, DirectorLineOverride>>
    | undefined,
  keys: readonly string[],
): DirectorLineOverride | undefined {
  if (source === undefined) return undefined;
  for (const k of keys) {
    if (source instanceof Map) {
      const hit = source.get(k);
      if (hit !== undefined) return hit;
    } else {
      const rec = source as Readonly<Record<string, DirectorLineOverride>>;
      const hit = rec[k];
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

function toValidatedCtr02NegativeOverride(
  dirOv: DirectorLineOverride | undefined,
): NegativeContributionOverride | undefined {
  if (dirOv === undefined) return undefined;
  if (typeof dirOv.reason !== 'string' || dirOv.reason.trim().length < 3) return undefined;
  if (dirOv.approvedByDirector === false) return undefined;
  const role = dirOv.actorRole ?? dirOv.actor_role;
  if (role !== undefined && role !== 'DIRECTOR') return undefined;
  if (dirOv.status !== undefined && dirOv.status !== 'APPROVED') return undefined;
  const rawEmpId = dirOv.approvedByEmployeeId ?? dirOv.approved_by_employee_id;
  if (rawEmpId !== undefined && rawEmpId.trim().length === 0) return undefined;
  const isApproved =
    dirOv.approvedByDirector === true ||
    (role === 'DIRECTOR' && (dirOv.status === undefined || dirOv.status === 'APPROVED'));
  if (!isApproved) return undefined;
  return {
    approved_by_employee_id:
      rawEmpId !== undefined ? rawEmpId.trim() : 'DIRECTOR_APPROVED_OVERRIDE',
    actor_role: 'DIRECTOR',
    status: 'APPROVED',
    reason: dirOv.reason.trim(),
  };
}

interface FieldTaskCandidate {
  readonly overrideTargetKey: string;
  readonly pointAssemblyCode: string | null;
  readonly skuCode: string;
  readonly stage: InstallationStage;
  readonly normMaturityStatus: NormMaturityStatus;
  readonly cancellationStatus: CancellationStatus;
  readonly floorId: string | null;
  readonly roomId: string | null;
  readonly zDatum: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null;
  readonly zMm: number | null;
  qty: number;
  readonly claimIds: Set<string>;
}

interface DraftCandidateLine {
  readonly overrideTargetKey: string;
  readonly aliasKeys: readonly string[];
  readonly sourceKind: BomLineSourceKind;
  readonly pointAssemblyCode: string | null;
  readonly skuCode: string;
  readonly description: string;
  readonly stage: InstallationStage | null;
  readonly costClass: CostClass;
  readonly catalogSubGroup: string | null;
  readonly floorId: string | null;
  readonly roomId: string | null;
  qty: number;
  readonly uom: CatalogUom;
  readonly gangsCountPerUnit: number;
  readonly isManual: boolean;
  readonly isRoughinBasket: boolean;
  readonly catalogClientSupplied: boolean;
  readonly warrantyClauseKey: string | null;
  readonly baseUnitPriceCents: bigint;
  readonly baseUnitMaterialPurchaseCents: bigint;
  readonly baseUnitNormMinutesTenths: number;
  readonly normMaturityStatus: NormMaturityStatus;
  readonly cancellationStatus: CancellationStatus;
  readonly claimIds: Set<string>;
  readonly zDatum: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null;
  readonly zMm: number | null;
}

/**
 * Compiles Pass 2 `GraphSolveResult`, placed `point_assemblies` / `containment_assemblies`,
 * compile-safe Block A `Project Overrides` (`quoteVersionOverrides` + `quoteVersionCostOverrides`),
 * and manual draft lines across all 3 `cost_class` values into validated `[CTR-01..03]` snapshots.
 */
// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-07], [INV-08]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-08]
export function compileQuoteBomAndSnapshots(
  input: CompileQuoteBomInput,
): CompileQuoteBomResult {
  const rules = parseRulesParameters(input.rules);
  if (typeof input.organizationId !== 'string' || input.organizationId.trim().length === 0) {
    throw new Error('ORGANIZATION_ID_REQUIRED');
  }
  const organizationId = input.organizationId.trim();
  const rulesVersionId = input.rulesVersionId ?? input.solveResult.rulesVersionId;
  const createdAt = input.createdAt ?? '2027-01-01T00:00:00.000Z';
  const standDownStatus = input.standDownStatus ?? 'NORMAL_OPS';
  const defaultVatCode: CyVatCode = input.defaultVatCode ?? 'STANDARD_CY_19';
  const includeEstimationFee = input.includeEstimationFee ?? true;

  const alerts: CompileBomAlert[] = [];
  const pushAlert = (
    alertKey: string,
    severity: CompileBomAlert['severity'],
    blocking: boolean,
    subjectId: string,
    detail: string,
  ): void => {
    alerts.push({
      alert_key: alertKey,
      severity,
      blocking,
      subject_id: subjectId,
      detail,
    });
  };

  if (input.solveResult.status === 'BLOCKED') {
    pushAlert(
      'QUOTE_FREEZE_BLOCKED',
      'ERROR',
      true,
      input.solveResult.solveId,
      'Pass 2 Unified Graph Solver status is BLOCKED; quote freeze and [CTR-01..03] emission are blocked',
    );
  }

  const catalogBySku = new Map<string, SeedCatalogItem>();
  for (const item of input.catalog.catalog_items) {
    catalogBySku.set(item.sku_code, item);
  }
  const pointAssemblyByCode = new Map<string, SeedPointAssembly>();
  for (const pa of input.catalog.point_assemblies) {
    pointAssemblyByCode.set(pa.assembly_code, pa);
  }
  const containmentAssemblyByCode = new Map<string, SeedContainmentAssembly>();
  for (const ca of input.catalog.containment_assemblies) {
    containmentAssemblyByCode.set(ca.assembly_code, ca);
  }

  const clientSuppliedSet = toClientSuppliedSet(input.clientSuppliedSkus);
  for (const csSku of [...clientSuppliedSet].sort(compareLex)) {
    const catItem = catalogBySku.get(csSku);
    if (catItem !== undefined && catItem.cost_class !== 'MATERIAL_SUPPLY') {
      pushAlert(
        'CLIENT_SUPPLIED_ON_LABOR_LINE',
        'ERROR',
        true,
        csSku,
        `SKU '${csSku}' (${catItem.cost_class}) cannot be marked CLIENT_SUPPLIED`,
      );
    }
  }

  const candidateMap = new Map<string, DraftCandidateLine>();
  const fieldTaskMap = new Map<string, FieldTaskCandidate>();

  const upsertFieldTaskCandidate = (params: {
    readonly overrideTargetKey: string;
    readonly pointAssemblyCode: string | null;
    readonly skuCode: string;
    readonly stage: InstallationStage;
    readonly normMaturityStatus: NormMaturityStatus;
    readonly cancellationStatus: CancellationStatus;
    readonly floorId: string | null;
    readonly roomId: string | null;
    readonly zDatum: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null;
    readonly zMm: number | null;
    readonly qty: number;
    readonly claimIds?: readonly string[] | undefined;
  }): void => {
    if (params.cancellationStatus === 'CANCELLED_PRE_START' || params.qty <= 0) return;
    if (params.zMm !== null) {
      assertSafeInt(params.zMm, `zMm(${params.skuCode})`);
    }
    const fKey = [
      params.overrideTargetKey,
      params.cancellationStatus,
      params.floorId ?? '',
      params.roomId ?? '',
      params.zDatum ?? '',
      params.zMm !== null ? String(params.zMm) : '',
    ].join('|');
    const existing = fieldTaskMap.get(fKey);
    if (existing !== undefined) {
      existing.qty += params.qty;
      for (const cid of params.claimIds ?? []) {
        if (cid.length > 0) existing.claimIds.add(cid);
      }
      return;
    }
    fieldTaskMap.set(fKey, {
      overrideTargetKey: params.overrideTargetKey,
      pointAssemblyCode: params.pointAssemblyCode,
      skuCode: params.skuCode,
      stage: params.stage,
      normMaturityStatus: params.normMaturityStatus,
      cancellationStatus: params.cancellationStatus,
      floorId: params.floorId,
      roomId: params.roomId,
      zDatum: params.zDatum,
      zMm: params.zMm,
      qty: params.qty,
      claimIds: new Set((params.claimIds ?? []).filter((c) => c.length > 0)),
    });
  };

  const upsertCatalogBackedCandidate = (params: {
    readonly item: SeedCatalogItem;
    readonly qty: number;
    readonly sourceKind: BomLineSourceKind;
    readonly gangsCountPerUnit?: number | undefined;
    readonly floorId?: string | null | undefined;
    readonly roomId?: string | null | undefined;
    readonly cancellationStatus?: CancellationStatus | undefined;
    readonly claimIds?: readonly string[] | undefined;
    readonly zDatum?: 'TOP_OF_BOX_FFL' | 'CENTER_AXIS_FFL' | null | undefined;
    readonly zMm?: number | null | undefined;
    readonly skipFieldTask?: boolean | undefined;
  }): void => {
    assertSafeInt(params.qty, `qty(${params.item.sku_code})`);
    if (params.zMm !== undefined && params.zMm !== null) {
      assertSafeInt(params.zMm, `zMm(${params.item.sku_code})`);
    }
    const cStatus = params.cancellationStatus ?? 'ACTIVE';
    if (cStatus === 'CANCELLED_PRE_START' || params.qty <= 0) return;

    const item = params.item;
    if (item.sku_code === 'ESTIMATION_FEE_SKU' && item.cost_class !== 'ENGINEERING_SERVICE') {
      pushAlert(
        'ESTIMATION_FEE_INVALID_COST_CLASS',
        'ERROR',
        true,
        item.sku_code,
        'ESTIMATION_FEE_SKU must strictly carry cost_class === ENGINEERING_SERVICE ([INV-08])',
      );
      return;
    }

    const targetKey = computeOverrideTargetKey({
      stage: item.stage,
      costClass: item.cost_class,
      skuCode: item.sku_code,
    });

    if (item.cost_class === 'FIELD_LABOR' && item.stage !== null && params.skipFieldTask !== true) {
      upsertFieldTaskCandidate({
        overrideTargetKey: targetKey,
        pointAssemblyCode: null,
        skuCode: item.sku_code,
        stage: item.stage,
        normMaturityStatus: item.norm_maturity_status,
        cancellationStatus: cStatus,
        floorId: params.floorId ?? null,
        roomId: params.roomId ?? null,
        zDatum: params.zDatum ?? null,
        zMm: params.zMm ?? null,
        qty: params.qty,
        claimIds: params.claimIds,
      });
    }

    const mapKey = `${targetKey}|${cStatus}`;
    const existing = candidateMap.get(mapKey);

    if (existing !== undefined) {
      existing.qty += params.qty;
      for (const cid of params.claimIds ?? []) {
        if (cid.length > 0) existing.claimIds.add(cid);
      }
      return;
    }

    const isRoughin =
      item.cost_class === 'MATERIAL_SUPPLY' &&
      item.stage !== null &&
      ROUGHIN_STAGES.has(item.stage);

    candidateMap.set(mapKey, {
      overrideTargetKey: targetKey,
      aliasKeys: [
        targetKey,
        `LINE:${item.sku_code}`,
        `${item.stage ?? 'GLOBAL'}:${item.cost_class}:${item.sku_code}`,
        item.sku_code,
      ],
      sourceKind: params.sourceKind,
      pointAssemblyCode: null,
      skuCode: item.sku_code,
      description: item.name,
      stage: item.stage,
      costClass: item.cost_class,
      catalogSubGroup: item.catalog_sub_group,
      floorId: params.floorId ?? null,
      roomId: params.roomId ?? null,
      qty: params.qty,
      uom: item.uom,
      gangsCountPerUnit: params.gangsCountPerUnit ?? 0,
      isManual: false,
      isRoughinBasket: isRoughin,
      catalogClientSupplied: item.client_supplied,
      warrantyClauseKey: item.warranty_clause_key,
      baseUnitPriceCents: item.client_price_cents,
      baseUnitMaterialPurchaseCents: item.purchase_cost_cents,
      baseUnitNormMinutesTenths: item.norm_minutes_tenths,
      normMaturityStatus: item.norm_maturity_status,
      cancellationStatus: cStatus,
      claimIds: new Set((params.claimIds ?? []).filter((c) => c.length > 0)),
      zDatum: params.zDatum ?? null,
      zMm: params.zMm ?? null,
    });
  };

  // 1. Expand Pass 2 Unified Graph Solver raw BOM items
  for (const rawItem of input.solveResult.outputs.bom) {
    assertSafeInt(rawItem.qty, `solverBom.qty(${rawItem.sku_code})`);
    const catItem = catalogBySku.get(rawItem.sku_code);
    if (catItem === undefined) {
      pushAlert(
        'BOM_UNPRICED_SKU',
        'ERROR',
        true,
        rawItem.sku_code,
        `Solver BOM SKU '${rawItem.sku_code}' not found in CyprusSeedCatalog`,
      );
      continue;
    }
    const isOpeningDrill = rawItem.sku_code === 'LABOR_DRILL_DK_INHOUSE_LE32';
    const isExtRingLabor = rawItem.sku_code === 'LABOR_EXT_RING_10MM';

    upsertCatalogBackedCandidate({
      item: catItem,
      qty: rawItem.qty,
      sourceKind: 'SOLVER_GRAPH',
      claimIds: rawItem.source_claim_ids,
      zDatum: isOpeningDrill ? 'CENTER_AXIS_FFL' : isExtRingLabor ? 'TOP_OF_BOX_FFL' : null,
      skipFieldTask: isOpeningDrill || isExtRingLabor,
    });

    if (isOpeningDrill && catItem.stage !== null) {
      const targetKey = computeOverrideTargetKey({
        stage: catItem.stage,
        costClass: catItem.cost_class,
        skuCode: catItem.sku_code,
      });
      const inhouseOpenings = input.solveResult.outputs.openings.filter(
        (op) => op.executedBy === 'DK_INHOUSE',
      );
      if (inhouseOpenings.length > 0) {
        for (const op of inhouseOpenings) {
          upsertFieldTaskCandidate({
            overrideTargetKey: targetKey,
            pointAssemblyCode: null,
            skuCode: catItem.sku_code,
            stage: catItem.stage,
            normMaturityStatus: catItem.norm_maturity_status,
            cancellationStatus: 'ACTIVE',
            floorId: op.floorId,
            roomId: null,
            zDatum: 'CENTER_AXIS_FFL',
            zMm: op.zCenterMm,
            qty: 1,
            claimIds: [op.claimId],
          });
        }
      } else {
        upsertFieldTaskCandidate({
          overrideTargetKey: targetKey,
          pointAssemblyCode: null,
          skuCode: catItem.sku_code,
          stage: catItem.stage,
          normMaturityStatus: catItem.norm_maturity_status,
          cancellationStatus: 'ACTIVE',
          floorId: null,
          roomId: null,
          zDatum: 'CENTER_AXIS_FFL',
          zMm: null,
          qty: rawItem.qty,
          claimIds: rawItem.source_claim_ids,
        });
      }
    } else if (isExtRingLabor && catItem.stage !== null) {
      const targetKey = computeOverrideTargetKey({
        stage: catItem.stage,
        costClass: catItem.cost_class,
        skuCode: catItem.sku_code,
      });
      const ringBoxes = input.solveResult.outputs.boxes.filter(
        (b) => b.ringsAdded !== null && b.ringsAdded > 0,
      );
      if (ringBoxes.length > 0) {
        for (const b of ringBoxes) {
          upsertFieldTaskCandidate({
            overrideTargetKey: targetKey,
            pointAssemblyCode: null,
            skuCode: catItem.sku_code,
            stage: catItem.stage,
            normMaturityStatus: catItem.norm_maturity_status,
            cancellationStatus: 'ACTIVE',
            floorId: b.floorId,
            roomId: b.roomId ?? null,
            zDatum: 'TOP_OF_BOX_FFL',
            zMm: b.zTopMm ?? null,
            qty: b.ringsAdded!,
            claimIds: [b.claimId],
          });
        }
      } else {
        upsertFieldTaskCandidate({
          overrideTargetKey: targetKey,
          pointAssemblyCode: null,
          skuCode: catItem.sku_code,
          stage: catItem.stage,
          normMaturityStatus: catItem.norm_maturity_status,
          cancellationStatus: 'ACTIVE',
          floorId: null,
          roomId: null,
          zDatum: 'TOP_OF_BOX_FFL',
          zMm: null,
          qty: rawItem.qty,
          claimIds: rawItem.source_claim_ids,
        });
      }
    }
  }

  // 2. Expand placed Point Assemblies (MATERIAL_SUPPLY per component + aggregated FIELD_LABOR per stage & assembly)
  const sortedPlacements = [...(input.placedAssemblies ?? [])].sort((a, b) =>
    compareLex(a.placementId, b.placementId),
  );
  for (const pl of sortedPlacements) {
    const plQty = pl.qty ?? 1;
    assertSafeInt(plQty, `placedAssembly.qty(${pl.placementId})`);
    if (pl.zMm !== undefined && pl.zMm !== null) {
      assertSafeInt(pl.zMm, `placedAssembly.zMm(${pl.placementId})`);
    }
    const cStatus = pl.cancellationStatus ?? 'ACTIVE';
    if (cStatus === 'CANCELLED_PRE_START') continue;
    if (plQty <= 0) continue;

    const acceptedStageSet =
      cStatus === 'ABANDONED_IN_PLACE' && pl.acceptedStages !== undefined
        ? new Set<InstallationStage>(pl.acceptedStages)
        : null;

    const pa = pointAssemblyByCode.get(pl.assemblyCode);
    if (pa === undefined) {
      pushAlert(
        'BOM_UNPRICED_SKU',
        'ERROR',
        true,
        pl.assemblyCode,
        `Point assembly '${pl.assemblyCode}' not found in CyprusSeedCatalog`,
      );
      continue;
    }

    const enabledConds = new Set<string>(pl.enabledConditions ?? []);
    const activeComponents = [...pa.components]
      .filter((c) => c.condition_key === null || enabledConds.has(c.condition_key))
      .sort((a, b) => a.sort_order - b.sort_order);

    const laborByStage = new Map<
      InstallationStage,
      {
        unitNormTenths: number;
        unitPriceCents: bigint;
        subGroup: string | null;
        laborSkus: string[];
      }
    >();

    for (const comp of activeComponents) {
      const catItem = catalogBySku.get(comp.sku_code);
      if (catItem === undefined) {
        pushAlert(
          'BOM_UNPRICED_SKU',
          'ERROR',
          true,
          comp.sku_code,
          `Component SKU '${comp.sku_code}' of '${pa.assembly_code}' missing in catalog`,
        );
        continue;
      }

      if (
        acceptedStageSet !== null &&
        catItem.stage !== null &&
        !acceptedStageSet.has(catItem.stage)
      ) {
        continue;
      }

      if (catItem.cost_class === 'MATERIAL_SUPPLY' || catItem.cost_class === 'ENGINEERING_SERVICE') {
        upsertCatalogBackedCandidate({
          item: catItem,
          qty: comp.qty * plQty,
          sourceKind: 'POINT_ASSEMBLY',
          gangsCountPerUnit: comp.counts_as_modular_gang ? 1 : 0,
          floorId: pl.floorId ?? null,
          roomId: pl.roomId ?? null,
          cancellationStatus: cStatus,
          claimIds: pl.sourceClaimIds,
          zDatum: pl.zDatum ?? 'TOP_OF_BOX_FFL',
          zMm: pl.zMm ?? null,
        });
      } else {
        // Aggregate FIELD_LABOR components per stage for this point assembly (01 §9.1.2)
        const st = catItem.stage!;
        let stAcc = laborByStage.get(st);
        if (stAcc === undefined) {
          stAcc = {
            unitNormTenths: 0,
            unitPriceCents: 0n,
            subGroup: catItem.catalog_sub_group,
            laborSkus: [],
          };
          laborByStage.set(st, stAcc);
        }
        stAcc.unitNormTenths += catItem.norm_minutes_tenths * comp.qty;
        stAcc.unitPriceCents += catItem.client_price_cents * BigInt(comp.qty);
        stAcc.laborSkus.push(catItem.sku_code);
      }
    }

    for (const st of INSTALLATION_STAGES) {
      const stAcc = laborByStage.get(st);
      if (stAcc === undefined) continue;
      if (acceptedStageSet !== null && !acceptedStageSet.has(st)) continue;

      const syntheticLaborSku = `${pa.assembly_code}__LABOR__${st}`;
      const targetKey = `PA_LABOR:${st}:${pa.assembly_code}`;

      upsertFieldTaskCandidate({
        overrideTargetKey: targetKey,
        pointAssemblyCode: pa.assembly_code,
        skuCode: syntheticLaborSku,
        stage: st,
        normMaturityStatus: pa.norm_maturity_status,
        cancellationStatus: cStatus,
        floorId: pl.floorId ?? null,
        roomId: pl.roomId ?? null,
        zDatum: pl.zDatum ?? 'TOP_OF_BOX_FFL',
        zMm: pl.zMm ?? null,
        qty: plQty,
        claimIds: pl.sourceClaimIds,
      });

      const mapKey = `${targetKey}|${cStatus}`;
      const existing = candidateMap.get(mapKey);
      if (existing !== undefined) {
        existing.qty += plQty;
        for (const cid of pl.sourceClaimIds ?? []) {
          if (cid.length > 0) existing.claimIds.add(cid);
        }
      } else {
        const aliases = [targetKey, `LINE:${syntheticLaborSku}`, syntheticLaborSku];
        if (stAcc.laborSkus.length === 1) {
          aliases.push(`LINE:${stAcc.laborSkus[0]!}`);
        }
        candidateMap.set(mapKey, {
          overrideTargetKey: targetKey,
          aliasKeys: aliases,
          sourceKind: 'POINT_ASSEMBLY',
          pointAssemblyCode: pa.assembly_code,
          skuCode: syntheticLaborSku,
          description: `${pa.name} — Field Labor (${st})`,
          stage: st,
          costClass: 'FIELD_LABOR',
          catalogSubGroup: stAcc.subGroup,
          floorId: pl.floorId ?? null,
          roomId: pl.roomId ?? null,
          qty: plQty,
          uom: 'PCS',
          gangsCountPerUnit: 0,
          isManual: false,
          isRoughinBasket: false,
          catalogClientSupplied: false,
          warrantyClauseKey: null,
          baseUnitPriceCents: stAcc.unitPriceCents,
          baseUnitMaterialPurchaseCents: 0n,
          baseUnitNormMinutesTenths: stAcc.unitNormTenths,
          normMaturityStatus: pa.norm_maturity_status,
          cancellationStatus: cStatus,
          claimIds: new Set((pl.sourceClaimIds ?? []).filter((c) => c.length > 0)),
          zDatum: pl.zDatum ?? 'TOP_OF_BOX_FFL',
          zMm: pl.zMm ?? null,
        });
      }
    }
  }

  // 3. Expand optional standalone PlacedContainmentInput items (MATERIAL_SUPPLY + FIELD_LABOR by L_raw)
  const sortedContainments = [...(input.placedContainments ?? [])].sort((a, b) =>
    compareLex(a.placementId, b.placementId),
  );
  for (const pc of sortedContainments) {
    assertSafeInt(pc.rawLengthMm, `placedContainment.rawLengthMm(${pc.placementId})`);
    if (pc.bendsCount !== undefined) {
      assertSafeInt(pc.bendsCount, `placedContainment.bendsCount(${pc.placementId})`);
    }
    if (pc.junctionsCount !== undefined) {
      assertSafeInt(pc.junctionsCount, `placedContainment.junctionsCount(${pc.placementId})`);
    }
    const cStatus = pc.cancellationStatus ?? 'ACTIVE';
    if (cStatus === 'CANCELLED_PRE_START' || pc.rawLengthMm <= 0) continue;
    if (
      cStatus === 'ABANDONED_IN_PLACE' &&
      pc.acceptedStages !== undefined &&
      !pc.acceptedStages.includes('STAGE_2_CONTAINMENT')
    ) {
      continue;
    }

    const ca = containmentAssemblyByCode.get(pc.assemblyCode);
    if (ca === undefined) {
      pushAlert(
        'BOM_UNPRICED_SKU',
        'ERROR',
        true,
        pc.assemblyCode,
        `Containment assembly '${pc.assemblyCode}' not found in CyprusSeedCatalog`,
      );
      continue;
    }

    const pieces = divCeilInt(pc.rawLengthMm, ca.piece_length_mm);
    const emitSku = (sku: string | null, qty: number): void => {
      if (sku === null || qty <= 0) return;
      const item = catalogBySku.get(sku);
      if (item === undefined) {
        pushAlert('BOM_UNPRICED_SKU', 'ERROR', true, sku, `SKU '${sku}' missing in catalog`);
        return;
      }
      upsertCatalogBackedCandidate({
        item,
        qty,
        sourceKind: 'CONTAINMENT_ASSEMBLY',
        floorId: pc.floorId ?? null,
        roomId: pc.roomId ?? null,
        cancellationStatus: cStatus,
        claimIds: pc.sourceClaimIds,
      });
    };

    const isConduitKind = ca.kind === 'FLEX_CONDUIT' || ca.kind === 'RIGID_CONDUIT';
    const laborQty = isConduitKind
      ? divCeilInt(lBomConduitMm(pc.rawLengthMm, rules), 1000)
      : pieces;

    emitSku(ca.carrier_sku_code, pieces);
    emitSku(ca.labor_sku_code, laborQty);
    emitSku(ca.fittings.fastenerSku, divCeilInt(pc.rawLengthMm, ca.fastener_spacing_mm) + 1);
    if (pieces > 1) emitSku(ca.fittings.couplerSku, pieces - 1);
    if ((pc.bendsCount ?? 0) > 0) emitSku(ca.fittings.bendSku, pc.bendsCount!);
    if ((pc.junctionsCount ?? 0) > 0) emitSku(ca.fittings.teeSku, pc.junctionsCount!);
    if (pc.dividerRequired === true && ca.fittings.dividerSku !== null) {
      const divItem = catalogBySku.get(ca.fittings.dividerSku);
      const divPack = divItem?.pack_length_mm ?? ca.piece_length_mm;
      emitSku(ca.fittings.dividerSku, divCeilInt(pc.rawLengthMm, divPack));
    }
  }

  // 4. Expand extra direct catalog items & mandatory ESTIMATION_FEE_SKU
  const sortedExtraItems = [...(input.extraCatalogItems ?? [])].sort((a, b) =>
    compareLex(a.skuCode, b.skuCode),
  );
  for (const ext of sortedExtraItems) {
    assertSafeInt(ext.qty, `extraCatalogItem.qty(${ext.skuCode})`);
    if (ext.zMm !== undefined && ext.zMm !== null) {
      assertSafeInt(ext.zMm, `extraCatalogItem.zMm(${ext.skuCode})`);
    }
    const catItem = catalogBySku.get(ext.skuCode);
    if (catItem === undefined) {
      pushAlert(
        'BOM_UNPRICED_SKU',
        'ERROR',
        true,
        ext.skuCode,
        `Catalog SKU '${ext.skuCode}' not found in CyprusSeedCatalog`,
      );
      continue;
    }
    const extStatus = ext.cancellationStatus ?? 'ACTIVE';
    if (
      extStatus === 'ABANDONED_IN_PLACE' &&
      ext.acceptedStages !== undefined &&
      catItem.stage !== null &&
      !ext.acceptedStages.includes(catItem.stage)
    ) {
      continue;
    }
    upsertCatalogBackedCandidate({
      item: catItem,
      qty: ext.qty,
      sourceKind: 'CATALOG_ITEM',
      floorId: ext.floorId ?? null,
      roomId: ext.roomId ?? null,
      zDatum: ext.zDatum ?? null,
      zMm: ext.zMm ?? null,
      cancellationStatus: ext.cancellationStatus,
      claimIds: ext.sourceClaimIds,
    });
  }

  const hasFeeInCandidates = [...candidateMap.values()].some(
    (c) => c.skuCode === 'ESTIMATION_FEE_SKU' && c.cancellationStatus === 'ACTIVE',
  );
  const hasFeeInManual = (input.manualLines ?? []).some(
    (m) =>
      m.skuCode === 'ESTIMATION_FEE_SKU' &&
      (m.cancellationStatus ?? 'ACTIVE') === 'ACTIVE',
  );

  if (!hasFeeInCandidates && !hasFeeInManual) {
    if (includeEstimationFee) {
      const feeItem = catalogBySku.get('ESTIMATION_FEE_SKU');
      if (feeItem === undefined) {
        pushAlert(
          'ESTIMATION_FEE_MISSING',
          'ERROR',
          true,
          'ESTIMATION_FEE_SKU',
          'ESTIMATION_FEE_SKU is missing from CyprusSeedCatalog',
        );
      } else {
        upsertCatalogBackedCandidate({
          item: feeItem,
          qty: 1,
          sourceKind: 'CATALOG_ITEM',
        });
      }
    } else {
      pushAlert(
        'ESTIMATION_FEE_MISSING',
        'ERROR',
        true,
        input.quoteVersionId,
        'Quote version is missing mandatory ESTIMATION_FEE_SKU line (01 §2.6)',
      );
    }
  }

  // 5. Append Manual Draft Lines across all 3 cost_class values (Block A, [INV-08])
  const sortedManualLines = [...(input.manualLines ?? [])].sort((a, b) =>
    compareLex(a.manualKey, b.manualKey),
  );
  for (const man of sortedManualLines) {
    const cStatus = man.cancellationStatus ?? 'ACTIVE';
    if (cStatus === 'CANCELLED_PRE_START') continue;
    assertSafeInt(man.qty, `manualLine.qty(${man.manualKey})`);
    if (man.gangsCount !== undefined) {
      assertSafeInt(man.gangsCount, `manualLine.gangsCount(${man.manualKey})`);
    }
    if (man.zMm !== undefined && man.zMm !== null) {
      assertSafeInt(man.zMm, `manualLine.zMm(${man.manualKey})`);
    }
    if ((man.reason ?? '').trim().length < 3) {
      pushAlert(
        'MANUAL_LINE_REASON_REQUIRED',
        'ERROR',
        true,
        man.manualKey,
        `Manual line '${man.manualKey}' requires a mandatory reason of at least 3 characters ([INV-06])`,
      );
      continue;
    }
    if (man.skuCode === 'ESTIMATION_FEE_SKU' && man.costClass !== 'ENGINEERING_SERVICE') {
      pushAlert(
        'ESTIMATION_FEE_INVALID_COST_CLASS',
        'ERROR',
        true,
        man.manualKey,
        `Manual line '${man.manualKey}' for ESTIMATION_FEE_SKU must strictly carry costClass === 'ENGINEERING_SERVICE' ([INV-08])`,
      );
      continue;
    }
    if (man.qty <= 0) {
      pushAlert(
        'BOM_COST_CLASS_AMBIGUOUS',
        'ERROR',
        true,
        man.manualKey,
        `Manual line '${man.manualKey}' must have positive integer qty`,
      );
      continue;
    }

    const unitNorm = man.unitNormMinutesTenths ?? 0;
    assertSafeInt(unitNorm, `manualLine.unitNormMinutesTenths(${man.manualKey})`);
    const unitPurchase = man.unitMaterialPurchaseCents ?? 0n;
    const isCs = man.clientSupplied ?? false;

    // Validate [INV-08] single-class purity
    if (man.costClass !== 'ENGINEERING_SERVICE' && man.stage === null) {
      pushAlert(
        'BOM_COST_CLASS_AMBIGUOUS',
        'ERROR',
        true,
        man.manualKey,
        `Manual line '${man.manualKey}' (${man.costClass}) requires non-null stage`,
      );
      continue;
    }
    if (man.costClass === 'MATERIAL_SUPPLY' && unitNorm !== 0) {
      pushAlert(
        'BOM_COST_CLASS_AMBIGUOUS',
        'ERROR',
        true,
        man.manualKey,
        `Manual MATERIAL_SUPPLY line '${man.manualKey}' cannot carry normMinutesTenths`,
      );
      continue;
    }
    if (man.costClass === 'FIELD_LABOR') {
      if (unitNorm <= 0) {
        pushAlert(
          'BOM_NORM_MISSING',
          'ERROR',
          true,
          man.manualKey,
          `Manual FIELD_LABOR line '${man.manualKey}' requires positive normMinutesTenths`,
        );
        continue;
      }
      if (unitPurchase !== 0n) {
        pushAlert(
          'BOM_COST_CLASS_AMBIGUOUS',
          'ERROR',
          true,
          man.manualKey,
          `Manual FIELD_LABOR line '${man.manualKey}' cannot carry purchase cost`,
        );
        continue;
      }
      if (isCs) {
        pushAlert(
          'CLIENT_SUPPLIED_ON_LABOR_LINE',
          'ERROR',
          true,
          man.manualKey,
          `Manual FIELD_LABOR line '${man.manualKey}' cannot be CLIENT_SUPPLIED`,
        );
        continue;
      }
    }
    if (man.costClass === 'ENGINEERING_SERVICE') {
      if (unitNorm !== 0) {
        pushAlert(
          'BOM_ENGINEERING_SERVICE_HAS_NORM',
          'ERROR',
          true,
          man.manualKey,
          `Manual ENGINEERING_SERVICE line '${man.manualKey}' cannot carry normMinutesTenths`,
        );
        continue;
      }
      if (unitPurchase !== 0n || isCs) {
        pushAlert(
          'BOM_COST_CLASS_AMBIGUOUS',
          'ERROR',
          true,
          man.manualKey,
          `Manual ENGINEERING_SERVICE line '${man.manualKey}' cannot carry purchase cost or CLIENT_SUPPLIED`,
        );
        continue;
      }
    }

    const targetKey = computeOverrideTargetKey({
      stage: man.stage,
      costClass: man.costClass,
      skuCode: man.skuCode,
      isManual: true,
      manualKey: man.manualKey,
    });
    const isRoughin =
      man.isRoughinBasket ??
      (man.costClass === 'MATERIAL_SUPPLY' &&
        man.stage !== null &&
        ROUGHIN_STAGES.has(man.stage));

    candidateMap.set(`${targetKey}|${cStatus}`, {
      overrideTargetKey: targetKey,
      aliasKeys: [targetKey, man.manualKey, `LINE:${man.skuCode}`],
      sourceKind: 'MANUAL',
      pointAssemblyCode: null,
      skuCode: man.skuCode,
      description: man.description,
      stage: man.stage,
      costClass: man.costClass,
      catalogSubGroup: man.catalogSubGroup ?? null,
      floorId: man.floorId ?? null,
      roomId: man.roomId ?? null,
      qty: man.qty,
      uom: man.uom ?? 'PCS',
      gangsCountPerUnit: man.gangsCount ?? 0,
      isManual: true,
      isRoughinBasket: isRoughin,
      catalogClientSupplied: isCs,
      warrantyClauseKey: man.warrantyClauseKey ?? (isCs ? 'WC_CLIENT_SUPPLIED_MANUAL_V1' : null),
      baseUnitPriceCents: man.unitPriceCents,
      baseUnitMaterialPurchaseCents: unitPurchase,
      baseUnitNormMinutesTenths: unitNorm,
      normMaturityStatus: man.normMaturityStatus ?? 'SHADOW_RUN',
      cancellationStatus: cStatus,
      claimIds: new Set(),
      zDatum: man.zDatum ?? null,
      zMm: man.zMm ?? null,
    });

    if (man.costClass === 'FIELD_LABOR' && man.stage !== null) {
      upsertFieldTaskCandidate({
        overrideTargetKey: targetKey,
        pointAssemblyCode: null,
        skuCode: man.skuCode,
        stage: man.stage,
        normMaturityStatus: man.normMaturityStatus ?? 'SHADOW_RUN',
        cancellationStatus: cStatus,
        floorId: man.floorId ?? null,
        roomId: man.roomId ?? null,
        zDatum: man.zDatum ?? null,
        zMm: man.zMm ?? null,
        qty: man.qty,
      });
    }
  }

  // 6. Index Compile-Safe Block A Overrides (quoteVersionOverrides + quoteVersionCostOverrides)
  const priceNormOverrideByKey = new Map<string, QuoteVersionPriceNormOverride>();
  for (const ov of [...(input.priceAndNormOverrides ?? [])].sort((a, b) =>
    compareLex(a.overrideTargetKey, b.overrideTargetKey),
  )) {
    priceNormOverrideByKey.set(ov.overrideTargetKey, ov);
  }

  const costOverrideByKey = new Map<string, QuoteVersionCostOverride>();
  for (const cov of [...(input.costOverrides ?? [])].sort((a, b) =>
    compareLex(a.overrideTargetKey, b.overrideTargetKey),
  )) {
    costOverrideByKey.set(cov.overrideTargetKey, cov);
  }

  // Sort candidates deterministically by (stageRank, skuCode, overrideTargetKey) before assigning lineNo
  const candidates = [...candidateMap.values()];
  candidates.sort((a, b) => {
    const stDiff = stageRank(a.stage) - stageRank(b.stage);
    if (stDiff !== 0) return stDiff;
    const skuCmp = compareLex(a.skuCode, b.skuCode);
    if (skuCmp !== 0) return skuCmp;
    return compareLex(a.overrideTargetKey, b.overrideTargetKey);
  });

  const compiledLines: CompiledQuoteLine[] = [];
  const warrantyClauseSet = new Set<string>();
  let subtotalCents = 0n;
  let estimationFeeCents = 0n;
  let graphExpectedRoughinCents = 0n;
  let totalModularGangs = 0;

  candidates.forEach((cand, idx) => {
    let matchedPnOv: QuoteVersionPriceNormOverride | undefined;
    for (const ak of cand.aliasKeys) {
      const hit = priceNormOverrideByKey.get(ak);
      if (hit !== undefined) {
        if (
          (hit.costClass === undefined || hit.costClass === cand.costClass) &&
          (hit.stage === undefined || hit.stage === cand.stage)
        ) {
          matchedPnOv = hit;
          break;
        }
      }
    }

    let matchedCostOv: QuoteVersionCostOverride | undefined;
    if (cand.costClass === 'MATERIAL_SUPPLY') {
      for (const ak of cand.aliasKeys) {
        const hit = costOverrideByKey.get(ak);
        if (hit !== undefined) {
          matchedCostOv = hit;
          break;
        }
      }
    }

    const isClientSupplied =
      cand.costClass === 'MATERIAL_SUPPLY' &&
      (cand.catalogClientSupplied || clientSuppliedSet.has(cand.skuCode));

    let unitPriceCents = cand.baseUnitPriceCents;
    let isPriceOverridden = false;
    if (
      matchedPnOv?.overrideUnitPriceCents !== undefined &&
      matchedPnOv.overrideUnitPriceCents !== null
    ) {
      if (matchedPnOv.overrideUnitPriceCents < 0n) {
        throw new RangeError(`NEGATIVE_OVERRIDE_UNIT_PRICE:${cand.overrideTargetKey}`);
      }
      unitPriceCents = matchedPnOv.overrideUnitPriceCents;
      isPriceOverridden = true;
    }

    let unitNormTenths = cand.baseUnitNormMinutesTenths;
    let isNormOverridden = false;
    if (
      cand.costClass === 'FIELD_LABOR' &&
      matchedPnOv?.overrideNormMinutesTenths !== undefined &&
      matchedPnOv.overrideNormMinutesTenths !== null
    ) {
      assertSafeInt(matchedPnOv.overrideNormMinutesTenths, 'overrideNormMinutesTenths');
      if (matchedPnOv.overrideNormMinutesTenths <= 0) {
        pushAlert(
          'BOM_NORM_MISSING',
          'ERROR',
          true,
          cand.overrideTargetKey,
          `Override norm on FIELD_LABOR '${cand.overrideTargetKey}' must be > 0`,
        );
      } else {
        unitNormTenths = matchedPnOv.overrideNormMinutesTenths;
        isNormOverridden = true;
      }
    }

    let unitPurchaseCents = cand.baseUnitMaterialPurchaseCents;
    let isCostOverridden = false;
    if (cand.costClass === 'MATERIAL_SUPPLY' && matchedCostOv !== undefined) {
      if (matchedCostOv.overrideMaterialPurchaseCents < 0n) {
        throw new RangeError(`NEGATIVE_OVERRIDE_PURCHASE_COST:${cand.overrideTargetKey}`);
      }
      unitPurchaseCents = matchedCostOv.overrideMaterialPurchaseCents;
      isCostOverridden = true;
    }

    let warrantyClauseKey = cand.warrantyClauseKey;
    if (isClientSupplied) {
      unitPriceCents = 0n;
      unitPurchaseCents = 0n;
      if (warrantyClauseKey === null) {
        warrantyClauseKey = 'WC_CLIENT_SUPPLIED_DEMARCATION_V1';
      }
      warrantyClauseSet.add(warrantyClauseKey);
    }

    const qtyBig = BigInt(cand.qty);
    const lineTotalCents = unitPriceCents * qtyBig;
    const lineMaterialPurchaseCents = unitPurchaseCents * qtyBig;
    const lineNormMinutesTenths = unitNormTenths * cand.qty;
    const totalGangs = cand.gangsCountPerUnit * cand.qty;
    const lineId = computeDeterministicLineId(
      input.quoteVersionId,
      cand.overrideTargetKey,
      cand.cancellationStatus,
    );

    if (cand.cancellationStatus === 'ACTIVE') {
      totalModularGangs += totalGangs;
    }
    subtotalCents += lineTotalCents;
    if (cand.skuCode === 'ESTIMATION_FEE_SKU') {
      estimationFeeCents += lineTotalCents;
    }
    if (cand.isRoughinBasket && !isClientSupplied) {
      graphExpectedRoughinCents += lineMaterialPurchaseCents;
    }

    compiledLines.push({
      lineId,
      lineNo: idx + 1,
      overrideTargetKey: cand.overrideTargetKey,
      sourceKind: cand.sourceKind,
      pointAssemblyCode: cand.pointAssemblyCode,
      skuCode: cand.skuCode,
      description: cand.description,
      stage: cand.stage,
      costClass: cand.costClass,
      catalogSubGroup: cand.catalogSubGroup,
      floorId: cand.floorId,
      roomId: cand.roomId,
      qty: cand.qty,
      uom: cand.uom,
      gangsCountPerUnit: cand.gangsCountPerUnit,
      totalGangsCount: totalGangs,
      isManual: cand.isManual,
      isRoughinBasket: cand.isRoughinBasket,
      clientSupplied: isClientSupplied,
      warrantyClauseKey,
      isPriceOverridden,
      isNormOverridden,
      isCostOverridden,
      unitNormMinutesTenths: unitNormTenths,
      lineNormMinutesTenths,
      normMaturityStatus: cand.normMaturityStatus,
      cancellationStatus: cand.cancellationStatus,
      sourceClaimIds: [...cand.claimIds].sort(compareLex),
      unitPriceCents,
      lineTotalCents,
      unitMaterialPurchaseCents: unitPurchaseCents,
      lineMaterialPurchaseCents,
      taxRuleCode: defaultVatCode,
    });
  });

  // 7. Commercial Adjustment / DIRECTOR_DISCOUNT Validation (01 §2.6–2.7)
  const discountBaseCents = subtotalCents - estimationFeeCents;
  let discountCents = 0n;
  const adjustments: BudgetAdjustment[] = [];

  if (input.directorDiscount !== undefined && input.directorDiscount !== null) {
    const disc = input.directorDiscount;
    if (disc.deductEstimationFee === true) {
      pushAlert(
        'ESTIMATION_FEE_DEDUCTION_FORBIDDEN',
        'ERROR',
        true,
        'ESTIMATION_FEE_SKU',
        'ESTIMATION_FEE_SKU cannot be deducted or offset by commercial discount (01 §2.6)',
      );
    }
    if (disc.targetSkuCode === 'ESTIMATION_FEE_SKU') {
      pushAlert(
        'ADJUSTMENT_ON_FEE_FORBIDDEN',
        'ERROR',
        true,
        'ESTIMATION_FEE_SKU',
        'Commercial adjustment cannot target ESTIMATION_FEE_SKU (01 §2.6)',
      );
    }
    if (disc.amountCents < 0n) {
      throw new RangeError('NEGATIVE_DIRECTOR_DISCOUNT');
    }
    if (disc.amountCents > 0n) {
      if (disc.actorRole !== undefined && disc.actorRole !== 'DIRECTOR') {
        pushAlert(
          'COMMERCIAL_ADJUSTMENT_ROLE_FORBIDDEN',
          'ERROR',
          true,
          input.quoteVersionId,
          `Role '${disc.actorRole}' is forbidden from setting DIRECTOR_DISCOUNT`,
        );
      }
      if (disc.reason.trim().length < 10) {
        pushAlert(
          'COMMERCIAL_ADJUSTMENT_REASON_REQUIRED',
          'ERROR',
          true,
          input.quoteVersionId,
          'DIRECTOR_DISCOUNT requires a mandatory reason of at least 10 characters (01 §2.7)',
        );
      }
      if (disc.amountCents > discountBaseCents) {
        pushAlert(
          'COMMERCIAL_ADJUSTMENT_EXCEEDS_BASE',
          'ERROR',
          true,
          input.quoteVersionId,
          `DIRECTOR_DISCOUNT ${disc.amountCents.toString()} cents exceeds non-fee base ${discountBaseCents.toString()} cents`,
        );
      }
      discountCents = disc.amountCents;
      if (disc.reason.trim().length >= 3) {
        adjustments.push({
          kind: 'DIRECTOR_DISCOUNT',
          amount_cents: disc.amountCents,
          reason: disc.reason.trim(),
        });
      }
    }
  }

  const totalCents = subtotalCents - discountCents;
  const milestoneBase = discountBaseCents >= discountCents ? discountBaseCents - discountCents : 0n;
  const [ms1Bps, ms2Bps, ms3Bps] = rules.billing_milestones_bps;
  const msParts = splitByBps(milestoneBase, [BigInt(ms1Bps), BigInt(ms2Bps), BigInt(ms3Bps)]);
  const msAmounts: readonly [bigint, bigint, bigint] = [
    msParts[0]!,
    msParts[1]!,
    msParts[2]!,
  ];

  // 8. Allocate every compiled line through Node 3 `allocateQuoteLineToPockets` & check NEGATIVE_LINE_CONTRIBUTION + DISCOUNT_EXCEEDS_PROJECT_MARGIN
  const ctr02Lines: BudgetAllocationLine[] = [];
  const linePocketAllocations: LinePocketAllocationResult[] = [];
  const resolvedLineOverridesMap = new Map<string, DirectorLineOverride>();
  const unitNormByTargetAndStatus = new Map<string, number>();

  for (const line of compiledLines) {
    unitNormByTargetAndStatus.set(
      `${line.overrideTargetKey}|${line.cancellationStatus}`,
      line.unitNormMinutesTenths,
    );

    const dirOv = lookupDirectorNegativeOverride(input.negativeContributionOverrides, [
      line.lineId,
      line.overrideTargetKey,
      `LINE:${line.skuCode}`,
      line.skuCode,
    ]);
    const validatedCtr02Ov = toValidatedCtr02NegativeOverride(dirOv);
    if (dirOv !== undefined) {
      resolvedLineOverridesMap.set(line.lineId, dirOv);
    }

    const budgetLine: BudgetAllocationLine = {
      line_id: line.lineId,
      cost_class: line.costClass,
      stage: line.stage,
      norm_maturity_status: line.normMaturityStatus,
      qty: line.qty,
      client_price_cents: line.lineTotalCents,
      material_purchase_cents: line.lineMaterialPurchaseCents,
      client_supplied: line.clientSupplied,
      seeded_norm_minutes_tenths: line.lineNormMinutesTenths,
      labor_rate_ref: line.costClass === 'FIELD_LABOR' ? 'RULES_STANDARD_HOUR_RATE' : null,
      cancellation_status: line.cancellationStatus,
      ...(validatedCtr02Ov !== undefined
        ? { negative_contribution_override: validatedCtr02Ov }
        : {}),
    };
    ctr02Lines.push(budgetLine);

    const allocated = allocateQuoteLineToPockets(budgetLine, rules, dirOv);
    linePocketAllocations.push(allocated);

    if (allocated.blocksQuoteFreeze) {
      pushAlert(
        'NEGATIVE_LINE_CONTRIBUTION',
        'HARD_BLOCK',
        true,
        line.lineId,
        `Line '${line.skuCode}' (${line.costClass}) has negative residual contribution (${allocated.pockets.P7_MARGIN.toString()} cents) without DIRECTOR override`,
      );
    }
  }

  // Evaluate full project budget pre-freeze so DISCOUNT_EXCEEDS_PROJECT_MARGIN blocks canFreezeAndApprove & [CTR-01..03] (RT-S1-028b)
  const precheckBudget = buildProjectBudgetFromSnapshot(
    {
      project_id: input.projectId,
      quote_version_id: input.quoteVersionId,
      vat_regime: defaultVatCode,
      graph_expected_roughin_cents: graphExpectedRoughinCents,
      lines: ctr02Lines,
      adjustments,
    },
    rules,
    { lineOverrides: resolvedLineOverridesMap },
  );

  for (const sig of precheckBudget.signals) {
    if (sig.code === 'DISCOUNT_EXCEEDS_PROJECT_MARGIN') {
      pushAlert(
        'DISCOUNT_EXCEEDS_PROJECT_MARGIN',
        'HARD_BLOCK',
        true,
        input.quoteVersionId,
        sig.detail,
      );
    }
  }

  // Sort alerts deterministically
  const sevRank: Readonly<Record<CompileBomAlert['severity'], number>> = {
    HARD_BLOCK: 4,
    ERROR: 3,
    WARN: 2,
    INFO: 1,
  };
  alerts.sort((a, b) => {
    const sDiff = sevRank[b.severity] - sevRank[a.severity];
    if (sDiff !== 0) return sDiff;
    const kCmp = compareLex(a.alert_key, b.alert_key);
    if (kCmp !== 0) return kCmp;
    return compareLex(a.subject_id, b.subject_id);
  });

  const canFreezeAndApprove =
    !alerts.some((a) => a.blocking) && !precheckBudget.blocksQuoteFreeze;
  const warrantyDemarcationClauses = [...warrantyClauseSet].sort(compareLex);

  const totals: CompiledQuoteTotals = {
    subtotalCents,
    estimationFeeCents,
    discountBaseCents,
    discountCents,
    totalCents,
    graphExpectedRoughinCents,
    milestoneAmountsCents: msAmounts,
    totalModularGangs,
  };

  const payloadHash = computeSnapshotPayloadHash({
    adjustments,
    alerts,
    graph_solve_output_hash: input.solveResult.outputHash,
    lines: compiledLines,
    project_id: input.projectId,
    quote_version_id: input.quoteVersionId,
    rules_version_id: rulesVersionId,
    totals,
  });

  if (!canFreezeAndApprove) {
    return {
      projectId: input.projectId,
      quoteVersionId: input.quoteVersionId,
      rulesVersionId,
      payloadHash,
      canFreezeAndApprove: false,
      lines: compiledLines,
      totals,
      linePocketAllocations,
      projectBudget: null,
      warrantyDemarcationClauses,
      alerts,
      ctr01TaskProjection: null,
      ctr01Envelope: null,
      ctr02BudgetAllocation: null,
      ctr02Envelope: null,
      ctr03Billing: null,
      ctr03Envelope: null,
    };
  }

  // 9. Emit & Zod-validate [CTR-01], [CTR-02], [CTR-03] snapshots
  // [CTR-01] TaskProjectionSnapshot (strictly zero *_cents, active pull-list only, BUILDER_BWIC schedule)
  const activePullRefs: string[] = [];
  for (const w of input.solveResult.outputs.computed_wires) {
    if (w.inPullList && w.disposition === 'ACTIVE_CONDUCTOR') {
      activePullRefs.push(w.wireId);
    }
  }
  activePullRefs.sort(compareLex);

  const activeStagesSet = new Set<InstallationStage>();
  for (const line of compiledLines) {
    if (line.stage !== null && line.cancellationStatus !== 'CANCELLED_PRE_START') {
      activeStagesSet.add(line.stage);
    }
  }
  const activeStages = INSTALLATION_STAGES.filter((st) => activeStagesSet.has(st));

  const sortedFieldTasks = [...fieldTaskMap.values()].sort((a, b) => {
    const stDiff = stageRank(a.stage) - stageRank(b.stage);
    if (stDiff !== 0) return stDiff;
    const skuCmp = compareLex(a.skuCode, b.skuCode);
    if (skuCmp !== 0) return skuCmp;
    const flCmp = compareLex(a.floorId ?? '', b.floorId ?? '');
    if (flCmp !== 0) return flCmp;
    const rmCmp = compareLex(a.roomId ?? '', b.roomId ?? '');
    if (rmCmp !== 0) return rmCmp;
    const zdCmp = compareLex(a.zDatum ?? '', b.zDatum ?? '');
    if (zdCmp !== 0) return zdCmp;
    const zmA = a.zMm ?? -1;
    const zmB = b.zMm ?? -1;
    if (zmA !== zmB) return zmA - zmB;
    return compareLex(a.cancellationStatus, b.cancellationStatus);
  });

  const ctr01Tasks: TaskProjectionSnapshot['tasks'] = sortedFieldTasks.map((ft, ftIdx) => {
    const unitNorm =
      unitNormByTargetAndStatus.get(`${ft.overrideTargetKey}|${ft.cancellationStatus}`) ?? 0;
    const sortedClaims = [...ft.claimIds].sort(compareLex);
    const isOpeningDrill = ft.skuCode === 'LABOR_DRILL_DK_INHOUSE_LE32';
    const isPointBoxOrAccessory = ft.pointAssemblyCode !== null;
    const resolvedZDatum =
      ft.zDatum ??
      (isOpeningDrill
        ? 'CENTER_AXIS_FFL'
        : isPointBoxOrAccessory
          ? 'TOP_OF_BOX_FFL'
          : null);

    return {
      task_key: `TSK-${String(ftIdx + 1)}-${ft.skuCode}`,
      stage: ft.stage,
      task_origin_kind: 'BASE_CONTRACT',
      norm_maturity_status: ft.normMaturityStatus,
      room_id: ft.roomId,
      floor_id: ft.floorId,
      catalog_ref:
        ft.pointAssemblyCode !== null
          ? { sku_code: ft.skuCode, assembly_id: ft.pointAssemblyCode }
          : { sku_code: ft.skuCode, assembly_id: null },
      qty: ft.qty,
      seeded_norm_minutes_tenths: unitNorm * ft.qty,
      required_grade: requiredGradeForStage(ft.stage),
      cancellation_status: ft.cancellationStatus,
      z_datum: resolvedZDatum,
      z_m_mm: ft.zMm,
      dod_template_key: `DOD_${ft.stage}`,
      milestone_template_key: milestoneTemplateForStage(ft.stage),
      conduit_pull_refs:
        ft.stage === 'STAGE_3_CABLING' && ft.cancellationStatus === 'ACTIVE'
          ? activePullRefs
          : [],
      source_ref: sortedClaims[0] ?? null,
    };
  });

  const builderWorkItems: TaskProjectionSnapshot['builder_work_items'] = input.solveResult.outputs.openings
    .filter((op) => op.executedBy === 'BUILDER_BWIC')
    .map((op) => ({
      opening_id: op.openingId,
      diameter_mm: op.diameterMm,
      z_center_m: op.zCenterMm,
      status: 'PENDING_BUILDER_HOLE_READY',
    }));

  const ctr01Payload = TaskProjectionSnapshotSchema.parse({
    project_id: input.projectId,
    quote_version_id: input.quoteVersionId,
    stand_down_status: standDownStatus,
    stages: activeStages,
    tasks: ctr01Tasks,
    builder_work_items: builderWorkItems,
  });

  const ctr01Envelope = TaskProjectionSnapshotEnvelopeSchema.parse(
    buildSnapshotEnvelope({
      snapshot_id: `SNP-CTR01-${encodeSha256CrockfordBase32_26(`${input.quoteVersionId}:${payloadHash}:CTR-01`)}`,
      organization_id: organizationId,
      contract_id: 'CTR-01',
      rules_version_id: rulesVersionId,
      created_at: createdAt,
      payload: ctr01Payload,
    }),
  ) as SnapshotEnvelope<'CTR-01', TaskProjectionSnapshot>;

  // [CTR-02] BudgetAllocationSnapshot + full Node 3 `0 + 7 Pockets` verification
  const ctr02Payload = BudgetAllocationSnapshotSchema.parse({
    project_id: input.projectId,
    quote_version_id: input.quoteVersionId,
    vat_regime: defaultVatCode,
    graph_expected_roughin_cents: graphExpectedRoughinCents,
    lines: ctr02Lines,
    adjustments,
  });

  const ctr02Envelope = BudgetAllocationSnapshotEnvelopeSchema.parse(
    buildSnapshotEnvelope({
      snapshot_id: `SNP-CTR02-${encodeSha256CrockfordBase32_26(`${input.quoteVersionId}:${payloadHash}:CTR-02`)}`,
      organization_id: organizationId,
      contract_id: 'CTR-02',
      rules_version_id: rulesVersionId,
      created_at: createdAt,
      payload: ctr02Payload,
    }),
  ) as SnapshotEnvelope<'CTR-02', BudgetAllocationSnapshot>;

  const projectBudget = buildProjectBudgetFromSnapshot(ctr02Payload, rules);

  // [CTR-03] BillingSnapshot (dynamic rules.billing_milestones_bps + dedicated estimation_fee_line)
  const formatMilestoneLabel = (bps: number): string =>
    bps % 100 === 0 ? String(divFloorInt(bps, 100)) : `${String(bps)}bps`;
  const defaultVatBps = rules.vat_regimes[defaultVatCode];
  const invoiceLines: BillingSnapshot['invoice_lines'] = compiledLines
    .filter((l) => l.skuCode !== 'ESTIMATION_FEE_SKU')
    .map((l) => ({
      line_id: l.lineId,
      description: l.description,
      qty: l.qty,
      unit_price_cents: l.unitPriceCents,
      tax_rule_code: l.taxRuleCode,
      vat_bps: rules.vat_regimes[l.taxRuleCode],
      sku_code: l.skuCode,
      cost_class: l.costClass,
    }));

  if (discountCents > 0n) {
    invoiceLines.push({
      line_id: `ADJ-${input.quoteVersionId}-DIRECTOR_DISCOUNT`,
      description: `Commercial Adjustment: ${adjustments[0]!.reason}`,
      qty: 1,
      unit_price_cents: -discountCents,
      tax_rule_code: defaultVatCode,
      vat_bps: defaultVatBps,
      sku_code: null,
      cost_class: 'ENGINEERING_SERVICE',
    });
  }

  const ctr03Payload = BillingSnapshotSchema.parse({
    project_id: input.projectId,
    customer_id: input.customerId,
    milestones: [
      {
        label: formatMilestoneLabel(ms1Bps),
        bps: ms1Bps,
        trigger: 'CONTRACT_SIGNED_START_CONFIRMED',
      },
      {
        label: formatMilestoneLabel(ms2Bps),
        bps: ms2Bps,
        trigger: 'STAGES_1_TO_3_ACCEPTED',
      },
      {
        label: formatMilestoneLabel(ms3Bps),
        bps: ms3Bps,
        trigger: 'ALL_STAGES_ACCEPTED_EAC',
      },
    ],
    invoice_lines: invoiceLines,
    estimation_fee_line:
      estimationFeeCents > 0n
        ? {
            sku_code: 'ESTIMATION_FEE_SKU',
            amount_cents: estimationFeeCents,
          }
        : null,
  });

  const ctr03Envelope = BillingSnapshotEnvelopeSchema.parse(
    buildSnapshotEnvelope({
      snapshot_id: `SNP-CTR03-${encodeSha256CrockfordBase32_26(`${input.quoteVersionId}:${payloadHash}:CTR-03`)}`,
      organization_id: organizationId,
      contract_id: 'CTR-03',
      rules_version_id: rulesVersionId,
      created_at: createdAt,
      payload: ctr03Payload,
    }),
  ) as SnapshotEnvelope<'CTR-03', BillingSnapshot>;

  return {
    projectId: input.projectId,
    quoteVersionId: input.quoteVersionId,
    rulesVersionId,
    payloadHash,
    canFreezeAndApprove: true,
    lines: compiledLines,
    totals,
    linePocketAllocations,
    projectBudget,
    warrantyDemarcationClauses,
    alerts,
    ctr01TaskProjection: ctr01Payload,
    ctr01Envelope,
    ctr02BudgetAllocation: ctr02Payload,
    ctr02Envelope,
    ctr03Billing: ctr03Payload,
    ctr03Envelope,
  };
}

function isCommercialOnlyAlertKey(alertKey: string): boolean {
  return (
    alertKey === 'NEGATIVE_LINE_CONTRIBUTION' ||
    alertKey === 'DISCOUNT_EXCEEDS_PROJECT_MARGIN' ||
    alertKey === 'DISCOUNT_REASON_MISSING' ||
    alertKey === 'ADJUSTMENT_ON_FEE_FORBIDDEN' ||
    alertKey.startsWith('COMMERCIAL_ADJUSTMENT_') ||
    alertKey.startsWith('ESTIMATION_FEE_')
  );
}

/**
 * Strips 100% of `*_cents`, `*Cents`, pocket vectors, commercial alerts, and commercial discount fields
 * for `ENGINEERING_VIEW` (`EE`, `ESTIMATOR` engineering sheets, `ETEK/EAC` exports, `[INV-04]`).
 */
// @contract [CTR-01]
// @invariant [INV-04]
export function stripCompiledQuoteForEngineering(
  compiled: CompileQuoteBomResult,
): EngineeringQuoteProjection {
  const projection: EngineeringQuoteProjection = {
    projectId: compiled.projectId,
    quoteVersionId: compiled.quoteVersionId,
    rulesVersionId: compiled.rulesVersionId,
    canFreezeAndApprove: compiled.canFreezeAndApprove,
    totalModularGangs: compiled.totals.totalModularGangs,
    lines: compiled.lines.map((l) => ({
      lineId: l.lineId,
      lineNo: l.lineNo,
      sourceKind: l.sourceKind,
      pointAssemblyCode: l.pointAssemblyCode,
      skuCode: l.skuCode,
      description: l.description,
      stage: l.stage,
      costClass: l.costClass,
      catalogSubGroup: l.catalogSubGroup,
      floorId: l.floorId,
      roomId: l.roomId,
      qty: l.qty,
      uom: l.uom,
      totalGangsCount: l.totalGangsCount,
      isManual: l.isManual,
      clientSupplied: l.clientSupplied,
      warrantyClauseKey: l.warrantyClauseKey,
      unitNormMinutesTenths: l.unitNormMinutesTenths,
      lineNormMinutesTenths: l.lineNormMinutesTenths,
      normMaturityStatus: l.normMaturityStatus,
      cancellationStatus: l.cancellationStatus,
      sourceClaimIds: l.sourceClaimIds,
    })),
    warrantyDemarcationClauses: compiled.warrantyDemarcationClauses,
    alerts: compiled.alerts
      .filter((a) => !isCommercialOnlyAlertKey(a.alert_key))
      .map((a) => ({
        alert_key: a.alert_key,
        severity: a.severity,
        blocking: a.blocking,
        subject_id: a.subject_id,
        detail: a.detail.replace(/-?\d+\s*cents/gi, '[REDACTED_AMOUNT]'),
      })),
    ctr01TaskProjection: compiled.ctr01TaskProjection,
  };

  const violations = findZeroCentsViolations(projection);
  if (violations.length > 0) {
    throw new Error(`OUTPUT_PROJECTION_LEAK: ${violations.join(', ')}`);
  }

  return projection;
}
