// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-07]
// @contract [CTR-01], [CTR-08]
// @contract-role [CTR-08] consumer
import {
  INSTALLATION_STAGES,
  canonicalJson,
  computeSnapshotPayloadHash,
  findZeroCentsViolations,
  parseRulesParameters,
  type CancellationStatus,
  type InstallationStage,
  type RulesParameters,
} from '@dos-cgm/snapshots';
import {
  BENDS_FACTOR_BPS,
  BUS_LIMITS,
  CY_BS7671_MODULE_HASH,
  FILL_LIMIT_BPS,
  LED_FEED_LIMIT_MM,
  MAX_BENDS_90_WITHOUT_PULL_BOX,
  MODULE_VERSION,
  VD_LIMIT_BPS,
  areaE4Mm2,
  assertSafeInt,
  bsColorForRole,
  cgFor,
  coils,
  collectorEntriesCapacity,
  computeBoxVolumeAndRings,
  computeExplainCardId,
  computeLedStripCurrentMa,
  computeLedStripPowerMw,
  conduitFillLimitBps,
  conduitGeomForDiameter,
  divCeilInt,
  divFloorInt,
  dropDcMv,
  encodeSha256CrockfordBase32_26,
  evaluateAcCircuitWithExplain,
  evaluateDcLedZoneWithExplain,
  lBomCableMm,
  lBomConduitMm,
  lEngMm,
  limitMv,
  pickDcCsa,
  selectLocalIsolator,
  tailLengthForEndMm,
  validateDaliSegment,
  validateKnxSegment,
  voltageDropBps,
  wireGeomForCsa,
  type Bps10k,
  type BsColor,
  type CgCarrierKind,
  type ConduitDiameterMm,
  type ConduitLayer,
  type ConduitMaterial,
  type CsaX10,
  type CyprusThermalZone,
  type DaliCsaX10,
  type DaliSegmentDevice,
  type DaliSegmentEdge,
  type DaliSegmentVertex,
  type EmbeddedSmartModule,
  type ExplainCalculationCard,
  type ExplainStep,
  type ExplainUpsizeHistoryEntry,
  type IsolatorType,
  type KnxSegmentDevice,
  type KnxSegmentEdge,
  type KnxSegmentVertex,
  type RefMethod,
  type WireRole,
} from './cy_bs7671.js';
import {
  validateAndSortClaimsPass1,
  type BoxVolumeClaim,
  type BusDeviceClaim,
  type CableClass,
  type CableRunClaim,
  type ConduitCategory,
  type DbCircuitClaim,
  type EnclosureDinClaim,
  type OpeningClaim,
  type ResourceClaim,
} from './claims.js';

export const SOLVER_VERSION = `1.0.0+cy_bs7671-${MODULE_VERSION}` as const;

export type SolverAlertSeverity = 'INFO' | 'WARN' | 'ERROR';
export type GraphSolveStatus = 'OK' | 'WARN' | 'BLOCKED';
export type CarrierPullStatus = 'PLANNED' | 'PULLED' | 'VERIFIED';
export type ConductorDisposition =
  | 'ACTIVE_CONDUCTOR'
  | 'PURGED_UNPULLED'
  | 'RETAINED_DEAD_ISOLATED';

export type SolverCatalogUom = 'PCS' | 'MM' | 'SET' | 'LOT';

export interface SolverThresholds {
  readonly phaseImbalanceLimitBps: number;
  readonly trayUnderutilizedBps: number;
  readonly trayFillLimitBps: number;
  readonly longRunMm: number;
  readonly enclosureSpareBps: number;
  readonly defaultEnclosureDissipationLimitMw: number;
  readonly daliLegMaxMm: number;
  readonly daliTreeDepthMax: number;
}

export interface FloorPlanSpec {
  readonly id: string;
  readonly floorIndex: number;
  readonly name?: string | undefined;
  readonly scalePxPerMeter: number;
  readonly ceilingHeightMm: number;
}

export interface PlanPointPx {
  readonly xPx: number;
  readonly yPx: number;
}

export interface SolverPlanNodeSpec {
  readonly id: string;
  readonly floorId: string;
  readonly kind: string;
  readonly xPx?: number | undefined;
  readonly yPx?: number | undefined;
  readonly zTopMm?: number | undefined;
  readonly roomId?: string | null | undefined;
  readonly hasPermLiveSwitchGang?: boolean | undefined;
  readonly hasSharedNeutralDevice?: boolean | undefined;
  readonly dinModulesCapacity?: number | undefined;
  readonly dissipationLimitMw?: number | undefined;
}

export interface TrayDropSpec {
  readonly id: string;
  readonly fromTrayNodeId: string;
  readonly targetNodeId: string;
  readonly lengthMm?: number | undefined;
  readonly polylinePx?: readonly PlanPointPx[] | undefined;
  readonly spurDiameterMm: ConduitDiameterMm;
  readonly layer?: ConduitLayer | undefined;
  readonly material?: ConduitMaterial | undefined;
  readonly bends90Count?: number | undefined;
  readonly diameterLocked?: boolean | undefined;
  readonly pullStatus?: CarrierPullStatus | undefined;
}

export interface TraySpec {
  readonly id: string;
  readonly floorId: string;
  readonly kind: 'TRAY' | 'CABLE_TRAY' | 'TRUNKING';
  readonly containmentAssemblyCode: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly lengthMm?: number | undefined;
  readonly polylinePx?: readonly PlanPointPx[] | undefined;
  readonly bends90Count?: number | undefined;
  readonly isMainRun?: boolean | undefined;
  readonly pullStatus?: CarrierPullStatus | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly frozen?: boolean | undefined;
  readonly drops?: readonly TrayDropSpec[] | undefined;
}

export interface RiserIntermediatePortSpec {
  readonly floorId: string;
  readonly nodeId: string;
  readonly heightFromBottomMm: number;
}

export interface RiserSpec {
  readonly id: string;
  readonly fromFloorId: string;
  readonly fromNodeId: string;
  readonly toFloorId: string;
  readonly toNodeId: string;
  readonly verticalLengthMm: number;
  readonly cableClass: CableClass;
  readonly passThroughFloorIds?: readonly string[] | undefined;
  readonly intermediatePorts?: readonly RiserIntermediatePortSpec[] | undefined;
  readonly pullStatus?: CarrierPullStatus | undefined;
  readonly carrierKind?: 'CONDUIT' | 'SLEEVE' | 'TRAY' | undefined;
  readonly diameterMm?: number | undefined;
  readonly material?: ConduitMaterial | undefined;
  readonly parallelCount?: number | undefined;
  readonly widthMm?: number | undefined;
  readonly heightMm?: number | undefined;
  readonly containmentAssemblyCode?: string | null | undefined;
  readonly maxFillBps?: number | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly frozen?: boolean | undefined;
}

export interface ConduitEdgeSpec {
  readonly id: string;
  readonly floorId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly layer: ConduitLayer;
  readonly material?: ConduitMaterial | undefined;
  readonly diameterMm: ConduitDiameterMm;
  readonly diameterLocked?: boolean | undefined;
  readonly parallelCount?: number | undefined;
  readonly lengthMm?: number | undefined;
  readonly polylinePx?: readonly PlanPointPx[] | undefined;
  readonly bends90Count?: number | undefined;
  readonly layerChangePenaltyMm?: number | undefined;
  readonly pullBoxNodeId?: string | null | undefined;
  readonly pullStatus?: CarrierPullStatus | undefined;
  readonly carrierClass?: CableClass | null | undefined;
  readonly containmentAssemblyCode?: string | null | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
  readonly frozen?: boolean | undefined;
}

export interface OpeningCarrierSpec {
  readonly id: string;
  readonly floorId: string;
  readonly nodeId?: string | null | undefined;
  readonly linkedEdgeId?: string | null | undefined;
  readonly diameterMm: number;
  readonly zCenterMm: number;
  readonly executedBy: 'BUILDER_BWIC' | 'DK_INHOUSE';
  readonly hostMaterial: 'REINFORCED_CONCRETE' | 'MASONRY_BRICK' | 'DRYWALL';
}

export interface DbWaySpec {
  readonly id: string;
  readonly label?: string | undefined;
  readonly circuitCode?: string | undefined;
  readonly protectiveRatingA: number;
  readonly phase?: 'L1' | 'L2' | 'L3' | '3P' | null | undefined;
  readonly phaseLocked?: boolean | undefined;
}

export interface DistributionBoardSpec {
  readonly id: string;
  readonly nodeId?: string | undefined;
  readonly floorId: string;
  readonly supplyType: '1P_SPN' | '3P_TPN';
  readonly dinModulesCapacity: number;
  readonly dissipationLimitMw?: number | undefined;
  readonly nicheConfirmed?: boolean | undefined;
  readonly ways: readonly DbWaySpec[];
}

export interface LedDriverSpec {
  readonly id: string;
  readonly floorId: string;
  readonly nodeId?: string | undefined;
  readonly ratingW: number;
  readonly headroomBps?: number | undefined;
}

export interface LedStripZoneSpec {
  readonly id: string;
  readonly floorId: string;
  readonly driverId: string;
  readonly nodeId?: string | undefined;
  readonly voltageDc: 12 | 24 | 48;
  readonly lengthMm: number;
  readonly wattsPerMeterX10?: number | undefined;
  readonly powerMw?: number | undefined;
  readonly feedPointsCount: number;
}

export interface StaircaseCollectorSpec {
  readonly id: string;
  readonly floorId: string;
  readonly entriesRequired: number;
  readonly sidesMm?: readonly [number, number, number, number] | undefined;
  readonly collectorAreaMm2?: number | undefined;
  readonly entryAreaMm2?: number | undefined;
}

export interface SolverCatalogItemRef {
  readonly sku_code: string;
  readonly stage: InstallationStage | null;
  readonly uom: SolverCatalogUom;
  readonly pack_length_mm: number | null;
}

export interface SolverContainmentAssemblyRef {
  readonly assembly_code: string;
  readonly kind: 'CABLE_TRAY' | 'TRUNKING' | 'FLEX_CONDUIT' | 'RIGID_CONDUIT';
  readonly width_mm: number;
  readonly height_mm: number;
  readonly piece_length_mm: number;
  readonly fastener_spacing_mm: number;
  readonly divider_capable: boolean;
  readonly max_fill_bps?: number | undefined;
  readonly carrier_sku_code: string | null;
  readonly labor_sku_code: string | null;
  readonly fittings: {
    readonly bendSku: string | null;
    readonly teeSku: string | null;
    readonly couplerSku: string | null;
    readonly dividerSku: string | null;
    readonly fastenerSku: string | null;
    readonly pullBoxSku: string | null;
  };
}

export interface ManualPhaseOverride {
  readonly dbWayId: string;
  readonly phase: 'L1' | 'L2' | 'L3';
}

export interface SolveInput {
  readonly projectId: string;
  readonly rulesVersionId: string;
  readonly rules: RulesParameters;
  readonly solverThresholds?: Partial<SolverThresholds> | undefined;
  readonly floors: readonly FloorPlanSpec[];
  readonly planNodes?: readonly SolverPlanNodeSpec[] | undefined;
  readonly carriers: {
    readonly trays?: readonly TraySpec[] | undefined;
    readonly risers?: readonly RiserSpec[] | undefined;
    readonly conduits?: readonly ConduitEdgeSpec[] | undefined;
    readonly openings?: readonly OpeningCarrierSpec[] | undefined;
  };
  readonly boards?: readonly DistributionBoardSpec[] | undefined;
  readonly ledDrivers?: readonly LedDriverSpec[] | undefined;
  readonly ledStripZones?: readonly LedStripZoneSpec[] | undefined;
  readonly staircaseCollectors?: readonly StaircaseCollectorSpec[] | undefined;
  readonly catalog?: readonly SolverCatalogItemRef[] | undefined;
  readonly containmentAssemblies?: readonly SolverContainmentAssemblyRef[] | undefined;
  readonly claims: readonly unknown[];
  readonly manualPhaseOverrides?: readonly ManualPhaseOverride[] | undefined;
  readonly previousSolve?: GraphSolveResult | null | undefined;
}

export interface SolverAlert {
  readonly alert_key: string;
  readonly severity: SolverAlertSeverity;
  readonly blocking: boolean;
  readonly subject_id: string;
  readonly detail: string;
}

export interface ConduitSlotSummary {
  readonly slotIndex: number;
  readonly cableClass: CableClass | null;
  readonly fillBps: number;
  readonly cableFactorSum: number;
  readonly loadedCircuitsCount: number;
  readonly wireCount: number;
}

export interface ComputedCarrierEdge {
  readonly edgeId: string;
  readonly kind: 'CONDUIT' | 'TRAY' | 'TRUNKING' | 'RISER' | 'DROP';
  readonly floorId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly lengthMm: number;
  readonly bends90Count: number;
  readonly layer: ConduitLayer | null;
  readonly material: ConduitMaterial | null;
  readonly declaredDiameterMm: ConduitDiameterMm | null;
  readonly effectiveDiameterMm: ConduitDiameterMm | null;
  readonly declaredParallelCount: number;
  readonly effectiveParallelCount: number;
  readonly pullStatus: CarrierPullStatus;
  readonly frozen: boolean;
  readonly dividerRequired: boolean;
  readonly pullBoxAutoAdded: boolean;
  readonly maxFillBps: number;
  readonly fillLimitBps: number;
  readonly slots: readonly ConduitSlotSummary[];
  readonly activePullTags: readonly string[];
  readonly passThroughFloorIds: readonly string[];
}

export interface ComputedWireItem {
  readonly wireId: string;
  readonly runId: string;
  readonly claimId: string;
  readonly edgeId: string;
  readonly slotIndex: number;
  readonly tagCode: string;
  readonly role: WireRole;
  readonly bsColor: BsColor;
  readonly declaredCsaX10: CsaX10;
  readonly effectiveCsaX10: CsaX10;
  readonly cableClass: CableClass;
  readonly category: ConduitCategory;
  readonly dbWayId: string | null;
  readonly disposition: ConductorDisposition;
  readonly inPullList: boolean;
  readonly inMechanicalFill: boolean;
  readonly inThermalCg: boolean;
  readonly deadIsolateBothEnds: boolean;
}

export interface PassThroughMarker {
  readonly runId: string;
  readonly claimId: string;
  readonly riserId: string;
  readonly floorId: string;
  readonly transit: true;
  readonly tagCodes: readonly string[];
}

export interface SolvedRouteSummary {
  readonly runId: string;
  readonly claimId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly viaNodeIds: readonly string[];
  readonly edgeIds: readonly string[];
  readonly totalCarrierLengthMm: number;
  readonly lRawMm: number;
  readonly lEngMm: number;
  readonly lBomCableMm: number;
  readonly declaredCsaX10: CsaX10;
  readonly effectiveCsaX10: CsaX10;
  readonly cancellationStatus: CancellationStatus;
}

export interface SolvedBoxSummary {
  readonly boxId: string;
  readonly claimId: string;
  readonly floorId: string;
  readonly roomId?: string | null | undefined;
  readonly zTopMm?: number | null | undefined;
  readonly gangs: number;
  readonly ringsAdded: 0 | 1 | 2 | null;
  readonly effectiveDepthMm: 48 | 58 | 68 | null;
  readonly requiredVolumeMm3: number;
  readonly capacityVolumeMm3: number;
  readonly exceeded: boolean;
  readonly fieldResolution: 'ON_SITE' | null;
  readonly isolatedNeutralWayIds: readonly string[];
}

export interface SolvedWayPhaseSummary {
  readonly dbWayId: string;
  readonly label: string;
  readonly loadWatts: number;
  readonly ibMa: number;
  readonly protectiveRatingA: number;
  readonly assignedPhase: 'L1' | 'L2' | 'L3' | '3P';
  readonly overloaded: boolean;
}

export interface SolvedBoardSummary {
  readonly boardId: string;
  readonly supplyType: '1P_SPN' | '3P_TPN';
  readonly phaseLoadWatts: {
    readonly L1: number;
    readonly L2: number;
    readonly L3: number;
  };
  readonly imbalanceBps: number;
  readonly usedWays: number;
  readonly spareWays: number;
  readonly ways: readonly SolvedWayPhaseSummary[];
}

export interface SolvedEnclosureDinSummary {
  readonly enclosureNodeId: string;
  readonly usedModulesTenths: number;
  readonly capacityModulesTenths: number;
  readonly totalDissipationMw: number;
  readonly dissipationLimitMw: number;
  readonly dividerRequired: boolean;
  readonly shellyBracketsAdded: number;
  readonly overflow: boolean;
}

export interface SolvedBusSegmentSummary {
  readonly busKind: 'DALI' | 'KNX';
  readonly segmentKey: string;
  readonly deviceCount: number;
  readonly totalCurrentMa: number;
  readonly maxLengthMm: number;
  readonly dropMv: number;
  readonly pass: boolean;
}

export interface SolvedIsolatorSummary {
  readonly claimId: string;
  readonly applianceNodeId: string;
  readonly action:
    | 'NOT_APPLICABLE'
    | 'AUTO_ADDED'
    | 'EXISTING_NODE'
    | 'EXEMPT_PERM_LIVE_GANG'
    | 'MISSING_PERM_LIVE_GANG'
    | 'ENGINEER_REQUIRED';
  readonly isolatorType: IsolatorType | null;
  readonly skuCode: string | null;
}

export interface SolvedOpeningSummary {
  readonly openingId: string;
  readonly claimId: string;
  readonly floorId: string;
  readonly kind: OpeningClaim['kind'];
  readonly diameterMm: number;
  readonly zCenterMm: number;
  readonly executedBy: 'BUILDER_BWIC' | 'DK_INHOUSE';
  readonly hostMaterial: OpeningClaim['host_material'];
  readonly linkedNodeId: string | null;
}

export interface SolverRawBomItem {
  readonly sku_code: string;
  readonly qty: number;
  readonly uom: SolverCatalogUom;
  readonly stage: InstallationStage;
  readonly source_claim_ids: readonly string[];
}

export interface GraphSolveOutputs {
  readonly routes: readonly SolvedRouteSummary[];
  readonly computed_edges: readonly ComputedCarrierEdge[];
  readonly computed_wires: readonly ComputedWireItem[];
  readonly pass_through_markers: readonly PassThroughMarker[];
  readonly boxes: readonly SolvedBoxSummary[];
  readonly boards: readonly SolvedBoardSummary[];
  readonly enclosures_din: readonly SolvedEnclosureDinSummary[];
  readonly bus_segments: readonly SolvedBusSegmentSummary[];
  readonly isolators: readonly SolvedIsolatorSummary[];
  readonly openings: readonly SolvedOpeningSummary[];
  readonly bom: readonly SolverRawBomItem[];
  readonly explain_index: Readonly<Record<string, ExplainCalculationCard>>;
}

export interface GraphSolveMetrics {
  readonly vertexCount: number;
  readonly edgeCount: number;
  readonly activeClaimCount: number;
  readonly csaIterations: number;
  readonly ripUpIterations: number;
}

export interface GraphSolveResult {
  readonly solveId: string;
  readonly projectId: string;
  readonly rulesVersionId: string;
  readonly solverVersion: string;
  readonly inputHash: string;
  readonly outputHash: string;
  readonly status: GraphSolveStatus;
  readonly alerts: readonly SolverAlert[];
  readonly outputs: GraphSolveOutputs;
  readonly metrics: GraphSolveMetrics;
}

// ---------------------------------------------------------------------------
// Deterministic Comparison & Helper Utilities
// ---------------------------------------------------------------------------

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const STAGE_RANK: Readonly<Record<InstallationStage, number>> = Object.freeze(
  Object.fromEntries(INSTALLATION_STAGES.map((st, idx) => [st, idx])) as Record<
    InstallationStage,
    number
  >,
);

const SEVERITY_RANK: Readonly<Record<SolverAlertSeverity, number>> = Object.freeze({
  ERROR: 3,
  WARN: 2,
  INFO: 1,
});

const CONDUIT_DIAMETER_LADDER: ReadonlyArray<ConduitDiameterMm> = Object.freeze([16, 20, 25, 32]);

function absInt(x: number): number {
  return x < 0 ? -x : x;
}

function computePolylineManhattanPx(
  points: readonly PlanPointPx[] | undefined,
  fromNode: SolverPlanNodeSpec | undefined,
  toNode: SolverPlanNodeSpec | undefined,
): number {
  if (points !== undefined && points.length >= 2) {
    let totalPx = 0;
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1]!;
      const cur = points[i]!;
      assertSafeInt(prev.xPx, 'polyline.xPx');
      assertSafeInt(prev.yPx, 'polyline.yPx');
      assertSafeInt(cur.xPx, 'polyline.xPx');
      assertSafeInt(cur.yPx, 'polyline.yPx');
      totalPx += absInt(cur.xPx - prev.xPx) + absInt(cur.yPx - prev.yPx);
    }
    return totalPx;
  }
  if (
    fromNode?.xPx !== undefined &&
    fromNode.yPx !== undefined &&
    toNode?.xPx !== undefined &&
    toNode.yPx !== undefined
  ) {
    assertSafeInt(fromNode.xPx, 'fromNode.xPx');
    assertSafeInt(fromNode.yPx, 'fromNode.yPx');
    assertSafeInt(toNode.xPx, 'toNode.xPx');
    assertSafeInt(toNode.yPx, 'toNode.yPx');
    return absInt(toNode.xPx - fromNode.xPx) + absInt(toNode.yPx - fromNode.yPx);
  }
  return 0;
}

function countPolylineRightAngleBends(points: readonly PlanPointPx[] | undefined): number {
  if (points === undefined || points.length < 3) {
    return 0;
  }
  let bends = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const c = points[i + 1]!;
    const dx1 = b.xPx - a.xPx;
    const dy1 = b.yPx - a.yPx;
    const dx2 = c.xPx - b.xPx;
    const dy2 = c.yPx - b.yPx;
    if (dx1 === 0 && dy1 === 0) continue;
    if (dx2 === 0 && dy2 === 0) continue;
    // Dot product <= cos(60 deg) check in pure integers:
    // For cos(theta) <= 1/2: either dot <= 0 (>= 90 deg) or 4 * dot^2 <= (dx1^2+dy1^2)*(dx2^2+dy2^2)
    const dot = BigInt(dx1) * BigInt(dx2) + BigInt(dy1) * BigInt(dy2);
    if (dot <= 0n) {
      bends += 1;
    } else {
      const lenSq1 = BigInt(dx1) * BigInt(dx1) + BigInt(dy1) * BigInt(dy1);
      const lenSq2 = BigInt(dx2) * BigInt(dx2) + BigInt(dy2) * BigInt(dy2);
      if (4n * dot * dot <= lenSq1 * lenSq2) {
        bends += 1;
      }
    }
  }
  return bends;
}

function computeEndpointVerticalMm(
  layer: ConduitLayer,
  node: SolverPlanNodeSpec | undefined,
  floor: FloorPlanSpec,
): number {
  if (node?.zTopMm === undefined) {
    return 0;
  }
  assertSafeInt(node.zTopMm, 'node.zTopMm');
  if (layer === 'FLOOR_RED') {
    return node.zTopMm > 0 ? node.zTopMm : 0;
  }
  const diff = floor.ceilingHeightMm - node.zTopMm;
  return diff > 0 ? diff : 0;
}

// ---------------------------------------------------------------------------
// S14.3 Standalone Deterministic 3P_TPN Phase Balancer (01 §11.5)
// ---------------------------------------------------------------------------

export interface PhaseBalanceWayInput {
  readonly dbWayId: string;
  readonly loadWatts: number;
  readonly phase?: 'L1' | 'L2' | 'L3' | '3P' | null | undefined;
  readonly phaseLocked?: boolean | undefined;
}

export interface PhaseBalanceResult {
  readonly assignments: Readonly<Record<string, 'L1' | 'L2' | 'L3' | '3P'>>;
  readonly phaseLoadWatts: {
    readonly L1: number;
    readonly L2: number;
    readonly L3: number;
  };
  readonly imbalanceBps: number;
}

/**
 * Deterministic 3P_TPN phase balancer (`BALANCE_PHASES`, 01 §11.5 S14.3):
 * 1. `3P` ways distribute `floor(load / 3)` across L1, L2, L3 with remainder to L1, then L2.
 * 2. Fixed ways (`phaseLocked` or `manualPhaseOverrides`) lock onto their declared phase.
 * 3. Free single-phase ways sort strictly by `(loadWatts DESC, dbWayId ASC)` and greedily
 *    pick `argmin(sum[p])` breaking ties strictly by `L1 < L2 < L3`.
 */
// @invariant [INV-01], [INV-06]
export function balancePhases(
  ways: readonly PhaseBalanceWayInput[],
  manualOverrides: readonly ManualPhaseOverride[] = [],
): PhaseBalanceResult {
  const overrideMap = new Map<string, 'L1' | 'L2' | 'L3'>();
  const sortedOverrides = [...manualOverrides].sort((a, b) => compareLex(a.dbWayId, b.dbWayId));
  for (const ov of sortedOverrides) {
    overrideMap.set(ov.dbWayId, ov.phase);
  }

  const sortedWays = [...ways].sort((a, b) => compareLex(a.dbWayId, b.dbWayId));
  const sum = { L1: 0, L2: 0, L3: 0 };
  const assignments: Record<string, 'L1' | 'L2' | 'L3' | '3P'> = {};
  const freeWays: PhaseBalanceWayInput[] = [];

  for (const way of sortedWays) {
    assertSafeInt(way.loadWatts, 'balancePhases.loadWatts');
    if (way.loadWatts < 0) {
      throw new RangeError(`NEGATIVE_WAY_LOAD:${way.dbWayId}`);
    }

    if (way.phase === '3P') {
      const q = divFloorInt(way.loadWatts, 3);
      const rem = way.loadWatts - q * 3;
      sum.L1 += q + (rem >= 1 ? 1 : 0);
      sum.L2 += q + (rem >= 2 ? 1 : 0);
      sum.L3 += q;
      assignments[way.dbWayId] = '3P';
      continue;
    }

    const manualPhase = overrideMap.get(way.dbWayId);
    if (manualPhase !== undefined) {
      sum[manualPhase] += way.loadWatts;
      assignments[way.dbWayId] = manualPhase;
      continue;
    }

    if (
      way.phaseLocked === true &&
      (way.phase === 'L1' || way.phase === 'L2' || way.phase === 'L3')
    ) {
      sum[way.phase] += way.loadWatts;
      assignments[way.dbWayId] = way.phase;
      continue;
    }

    freeWays.push(way);
  }

  freeWays.sort((a, b) => {
    if (b.loadWatts !== a.loadWatts) {
      return b.loadWatts - a.loadWatts;
    }
    return compareLex(a.dbWayId, b.dbWayId);
  });

  const phases: ReadonlyArray<'L1' | 'L2' | 'L3'> = ['L1', 'L2', 'L3'];
  for (const way of freeWays) {
    let bestPhase: 'L1' | 'L2' | 'L3' = 'L1';
    let bestLoad = sum.L1;
    for (let i = 1; i < phases.length; i += 1) {
      const cand = phases[i]!;
      if (sum[cand] < bestLoad) {
        bestLoad = sum[cand];
        bestPhase = cand;
      }
    }
    sum[bestPhase] += way.loadWatts;
    assignments[way.dbWayId] = bestPhase;
  }

  const maxLoad = Math.max(sum.L1, sum.L2, sum.L3);
  const minLoad = Math.min(sum.L1, sum.L2, sum.L3);
  const denom = maxLoad > 0 ? maxLoad : 1;
  const imbalanceBps = Number(((BigInt(maxLoad - minLoad)) * 10000n) / BigInt(denom));

  return {
    assignments,
    phaseLoadWatts: { L1: sum.L1, L2: sum.L2, L3: sum.L3 },
    imbalanceBps,
  };
}

// ---------------------------------------------------------------------------
// Lexicographical Binary Min-Heap for S3 Dijkstra: (cost, vertexId, edgeId)
// ---------------------------------------------------------------------------

interface HeapNode {
  readonly cost: number;
  readonly vertexId: string;
  readonly edgeId: string;
}

function compareHeapNode(a: HeapNode, b: HeapNode): number {
  if (a.cost !== b.cost) return a.cost - b.cost;
  const vCmp = compareLex(a.vertexId, b.vertexId);
  if (vCmp !== 0) return vCmp;
  return compareLex(a.edgeId, b.edgeId);
}

class DeterministicMinHeap {
  private readonly items: HeapNode[] = [];

  get size(): number {
    return this.items.length;
  }

  push(node: HeapNode): void {
    this.items.push(node);
    this.siftUp(this.items.length - 1);
  }

  pop(): HeapNode | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0]!;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parent = divFloorInt(idx - 1, 2);
      if (compareHeapNode(this.items[idx]!, this.items[parent]!) < 0) {
        const tmp = this.items[idx]!;
        this.items[idx] = this.items[parent]!;
        this.items[parent] = tmp;
        idx = parent;
      } else {
        break;
      }
    }
  }

  private siftDown(index: number): void {
    let idx = index;
    const n = this.items.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < n && compareHeapNode(this.items[left]!, this.items[smallest]!) < 0) {
        smallest = left;
      }
      if (right < n && compareHeapNode(this.items[right]!, this.items[smallest]!) < 0) {
        smallest = right;
      }
      if (smallest !== idx) {
        const tmp = this.items[idx]!;
        this.items[idx] = this.items[smallest]!;
        this.items[smallest] = tmp;
        idx = smallest;
      } else {
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Internal Graph Carrier Representation
// ---------------------------------------------------------------------------

interface InternalCarrierEdge {
  readonly id: string;
  readonly kind: 'CONDUIT' | 'TRAY' | 'TRUNKING' | 'RISER' | 'DROP';
  readonly floorId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly lengthMm: number;
  readonly bends90Count: number;
  readonly layerChangePenaltyMm: number;
  readonly layer: ConduitLayer | null;
  readonly material: ConduitMaterial | null;
  readonly declaredDiameterMm: ConduitDiameterMm | null;
  readonly diameterLocked: boolean;
  readonly declaredParallelCount: number;
  readonly pullBoxNodeId: string | null;
  readonly pullStatus: CarrierPullStatus;
  readonly fixedCarrierClass: CableClass | null;
  readonly containmentAssemblyCode: string | null;
  readonly isMainRun: boolean;
  readonly frozen: boolean;
  readonly riserId: string | null;
  readonly passThroughFloorIds: readonly string[];
  readonly riserCarrierKind?: 'CONDUIT' | 'SLEEVE' | 'TRAY' | null | undefined;
  readonly riserSleeveDiameterMm?: number | null | undefined;
  readonly riserWidthMm?: number | null | undefined;
  readonly riserHeightMm?: number | null | undefined;
  readonly riserMaxFillBps?: number | null | undefined;
}

interface AdjacencyEntry {
  readonly neighborId: string;
  readonly edge: InternalCarrierEdge;
}

function computeEdgeRoutingCost(edge: InternalCarrierEdge): number {
  const wcost = edge.kind === 'TRAY' || edge.kind === 'TRUNKING' ? 9000 : 10000;
  return (
    divFloorInt(edge.lengthMm * wcost, 10000) +
    edge.bends90Count * 300 +
    edge.layerChangePenaltyMm
  );
}

function carrierAcceptsRun(
  edge: InternalCarrierEdge,
  run: CableRunClaim,
  forbiddenEdges: ReadonlySet<string> | undefined,
): boolean {
  if (edge.frozen && run.cancellation_status === 'ACTIVE') return false;
  if (forbiddenEdges?.has(edge.id) === true) return false;
  if (
    run.layer_hint !== null &&
    edge.kind === 'CONDUIT' &&
    edge.layer !== null &&
    edge.layer !== run.layer_hint
  ) {
    return false;
  }
  if (edge.kind === 'RISER' || edge.kind === 'CONDUIT' || edge.kind === 'DROP') {
    if (edge.fixedCarrierClass !== null && edge.fixedCarrierClass !== run.cable_class) {
      return false;
    }
  }
  return true;
}

function runDijkstraSegment(
  adj: ReadonlyMap<string, readonly AdjacencyEntry[]>,
  startVertex: string,
  goalVertex: string,
  run: CableRunClaim,
  forbiddenEdges: ReadonlySet<string> | undefined,
  blockedPriorVertices: ReadonlySet<string>,
): { readonly edgeIds: readonly string[]; readonly vertices: readonly string[] } | null {
  if (startVertex === goalVertex) {
    return { edgeIds: [], vertices: [startVertex] };
  }
  if (!adj.has(startVertex) || !adj.has(goalVertex)) {
    return null;
  }

  interface BestState {
    readonly cost: number;
    readonly prevVertex: string | null;
    readonly incomingEdgeId: string;
  }

  const bestByVertex = new Map<string, BestState>();
  bestByVertex.set(startVertex, { cost: 0, prevVertex: null, incomingEdgeId: '' });

  const heap = new DeterministicMinHeap();
  heap.push({ cost: 0, vertexId: startVertex, edgeId: '' });

  while (heap.size > 0) {
    const cur = heap.pop()!;
    const known = bestByVertex.get(cur.vertexId);
    if (
      known === undefined ||
      cur.cost > known.cost ||
      (cur.cost === known.cost && compareLex(cur.edgeId, known.incomingEdgeId) > 0)
    ) {
      continue;
    }
    if (cur.vertexId === goalVertex) {
      break;
    }

    const neighbors = adj.get(cur.vertexId) ?? [];
    for (const entry of neighbors) {
      if (
        entry.neighborId !== goalVertex &&
        blockedPriorVertices.has(entry.neighborId)
      ) {
        continue;
      }
      if (!carrierAcceptsRun(entry.edge, run, forbiddenEdges)) {
        continue;
      }
      const nextCost = cur.cost + computeEdgeRoutingCost(entry.edge);
      const existing = bestByVertex.get(entry.neighborId);
      const isBetter =
        existing === undefined ||
        nextCost < existing.cost ||
        (nextCost === existing.cost && compareLex(entry.edge.id, existing.incomingEdgeId) < 0);

      if (isBetter) {
        bestByVertex.set(entry.neighborId, {
          cost: nextCost,
          prevVertex: cur.vertexId,
          incomingEdgeId: entry.edge.id,
        });
        heap.push({
          cost: nextCost,
          vertexId: entry.neighborId,
          edgeId: entry.edge.id,
        });
      }
    }
  }

  const goalState = bestByVertex.get(goalVertex);
  if (goalState === undefined) {
    return null;
  }

  const revEdges: string[] = [];
  const revVertices: string[] = [goalVertex];
  let cursor: string | null = goalVertex;
  while (cursor !== null && cursor !== startVertex) {
    const st = bestByVertex.get(cursor);
    if (st === undefined || st.prevVertex === null) {
      return null;
    }
    revEdges.push(st.incomingEdgeId);
    revVertices.push(st.prevVertex);
    cursor = st.prevVertex;
  }

  revEdges.reverse();
  revVertices.reverse();
  return { edgeIds: revEdges, vertices: revVertices };
}

function routeRunWithWaypoints(
  adj: ReadonlyMap<string, readonly AdjacencyEntry[]>,
  run: CableRunClaim,
  forbiddenEdges?: ReadonlySet<string>,
): readonly string[] | null {
  const waypoints = [run.from_node_id, ...run.via_node_ids, run.to_node_id];
  const compositeEdges: string[] = [];

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const u = waypoints[i]!;
    const v = waypoints[i + 1]!;
    // Isolate simple-path vertex blocking strictly within each individual waypoint leg
    const legBlockedVertices = new Set<string>();
    const seg = runDijkstraSegment(adj, u, v, run, forbiddenEdges, legBlockedVertices);
    if (seg === null) {
      return null;
    }
    compositeEdges.push(...seg.edgeIds);
  }

  return compositeEdges;
}

// ---------------------------------------------------------------------------
// SKU Resolution Helpers (Catalog-Aware, Zero Monetary Fields)
// ---------------------------------------------------------------------------

function resolveConduitCarrierSku(
  material: ConduitMaterial,
  layer: ConduitLayer,
  diameterMm: ConduitDiameterMm,
  assembly: SolverContainmentAssemblyRef | undefined,
  declaredDiameterMm: ConduitDiameterMm,
): string {
  if (
    assembly?.carrier_sku_code !== null &&
    assembly?.carrier_sku_code !== undefined &&
    diameterMm === declaredDiameterMm
  ) {
    return assembly.carrier_sku_code;
  }
  if (material === 'RIGID_PVC') {
    return `CONDUIT_RIGID_PVC_D${String(diameterMm)}`;
  }
  const colorKey = layer === 'FLOOR_RED' ? 'RED' : 'BLUE';
  return `CONDUIT_FLEX_${colorKey}_D${String(diameterMm)}`;
}

function resolveWireCoilColorKey(
  role: WireRole,
  tagCode: string,
  condIndex: number,
): string {
  if (role !== 'LED_DC_FEED') {
    return bsColorForRole(role);
  }
  const normalized = tagCode.trim().toUpperCase();
  if (normalized.includes('+')) {
    return 'DC_RED_POS';
  }
  if (/-(?:T\d+|V)?$/.test(normalized) || normalized === '-V' || normalized === 'GND') {
    return 'DC_BLACK_NEG';
  }
  const chMatch = normalized.match(/(?:^|[-_])(CW|WW|R|G|B)(?:T\d+)?$/);
  if (chMatch !== null) {
    return `DC_CH_${chMatch[1]!}`;
  }
  return condIndex % 2 === 0 ? 'DC_RED_POS' : 'DC_BLACK_NEG';
}

function resolveAbandonedRunPullStatus(
  run: CableRunClaim,
  edge: InternalCarrierEdge,
): CarrierPullStatus {
  return run.pull_status ?? edge.pullStatus;
}

function resolveCableSkuForRun(
  category: ConduitCategory,
  csaX10: CsaX10,
): { readonly skuCode: string; readonly isMulticoreCable: boolean } {
  if (category === 'DALI_BUS') {
    return { skuCode: 'CABLE_DALI_2X15_COIL100', isMulticoreCable: true };
  }
  if (category === 'SELV_KNX') {
    return { skuCode: 'CABLE_KNX_2X2X08_COIL100', isMulticoreCable: true };
  }
  if (category === 'ELV_DATA') {
    return { skuCode: 'CABLE_CAT6_LSZH_COIL100', isMulticoreCable: true };
  }
  return { skuCode: `WIRE_6491X_${String(csaX10)}_COIL100`, isMulticoreCable: false };
}

function resolveIsolatorSku(type: IsolatorType, catalogSkus: ReadonlySet<string>): string {
  if (catalogSkus.has(type)) {
    return type;
  }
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

function effectiveConductorCsa(
  role: WireRole,
  declaredConductorCsa: CsaX10,
  runEffectiveLiveCsa: CsaX10,
): CsaX10 {
  if (role === 'CPC_EARTH') {
    // BS 7671 Table 54.7: S_cpc = S for S <= 16 mm2; 16 mm2 for S in {25, 35} mm2
    const minCpc: CsaX10 = runEffectiveLiveCsa <= 160 ? runEffectiveLiveCsa : 160;
    return declaredConductorCsa >= minCpc ? declaredConductorCsa : minCpc;
  }
  return declaredConductorCsa >= runEffectiveLiveCsa ? declaredConductorCsa : runEffectiveLiveCsa;
}

// ---------------------------------------------------------------------------
// S6 First-Fit-Decreasing Conduit Slot Packer
// ---------------------------------------------------------------------------

interface WirePackCandidate {
  readonly wireIndex: number;
  readonly runId: string;
  readonly claimId: string;
  readonly dbWayId: string | null;
  readonly cableClass: CableClass;
  readonly tagCode: string;
  readonly csaX10: CsaX10;
  readonly areaE4Mm2: number;
  readonly cableFactor: number;
  readonly inThermalCg: boolean;
}

interface WireBundle {
  readonly groupKey: string;
  readonly cableClass: CableClass;
  readonly totalAreaE4: number;
  readonly totalCableFactor: number;
  readonly wires: readonly WirePackCandidate[];
}

interface PackedSlotResult {
  readonly slotIndex: number;
  readonly cableClass: CableClass | null;
  readonly sumAreaE4: number;
  readonly fillBps: number;
  readonly cableFactorSum: number;
  readonly wires: readonly WirePackCandidate[];
}

interface ConduitPackAttempt {
  readonly ok: boolean;
  readonly fillLimitBps: number;
  readonly maxFillBps: number;
  readonly slots: readonly PackedSlotResult[];
}

function attemptPackConduit(
  wires: readonly WirePackCandidate[],
  diameterMm: ConduitDiameterMm,
  parallelCount: number,
  material: ConduitMaterial,
  lengthMm: number,
  bends90Count: number,
): ConduitPackAttempt {
  const fillLimit = conduitFillLimitBps(lengthMm, bends90Count);
  const geom = conduitGeomForDiameter(diameterMm);
  const innerAreaE4 = geom.inner_area_e4mm2[material];
  const clampedBends: 0 | 1 | 2 = bends90Count <= 0 ? 0 : bends90Count === 1 ? 1 : 2;
  const effectiveConduitFactor = divFloorInt(
    geom.conduit_factor * BENDS_FACTOR_BPS[clampedBends],
    10000,
  );

  // Group wires by (cableClass, dbWayId ?? runId) so a circuit is never split across parallel tubes
  const bundleMap = new Map<string, WirePackCandidate[]>();
  for (const w of wires) {
    const circuitKey = w.dbWayId ?? `RUN:${w.runId}`;
    const bKey = `${w.cableClass}|${circuitKey}`;
    const list = bundleMap.get(bKey);
    if (list !== undefined) {
      list.push(w);
    } else {
      bundleMap.set(bKey, [w]);
    }
  }

  const bundles: WireBundle[] = [];
  const sortedBundleKeys = [...bundleMap.keys()].sort(compareLex);
  for (const bKey of sortedBundleKeys) {
    const bWires = [...bundleMap.get(bKey)!].sort((a, b) => {
      if (b.areaE4Mm2 !== a.areaE4Mm2) return b.areaE4Mm2 - a.areaE4Mm2;
      const tagCmp = compareLex(a.tagCode, b.tagCode);
      if (tagCmp !== 0) return tagCmp;
      return a.wireIndex - b.wireIndex;
    });
    let totalArea = 0;
    let totalFactor = 0;
    for (const w of bWires) {
      totalArea += w.areaE4Mm2;
      totalFactor += w.cableFactor;
    }
    bundles.push({
      groupKey: bKey,
      cableClass: bWires[0]!.cableClass,
      totalAreaE4: totalArea,
      totalCableFactor: totalFactor,
      wires: bWires,
    });
  }

  // First-Fit-Decreasing order: (cableClass ASC, totalAreaE4 DESC, groupKey ASC)
  bundles.sort((a, b) => {
    const clsCmp = compareLex(a.cableClass, b.cableClass);
    if (clsCmp !== 0) return clsCmp;
    if (b.totalAreaE4 !== a.totalAreaE4) return b.totalAreaE4 - a.totalAreaE4;
    return compareLex(a.groupKey, b.groupKey);
  });

  interface MutableSlot {
    cableClass: CableClass | null;
    sumAreaE4: number;
    cableFactorSum: number;
    wires: WirePackCandidate[];
  }

  const slots: MutableSlot[] = [];
  for (let s = 0; s < parallelCount; s += 1) {
    slots.push({ cableClass: null, sumAreaE4: 0, cableFactorSum: 0, wires: [] });
  }

  let allFit = true;
  for (const bundle of bundles) {
    let placed = false;
    for (const slot of slots) {
      if (slot.cableClass !== null && slot.cableClass !== bundle.cableClass) {
        continue;
      }
      const nextArea = slot.sumAreaE4 + bundle.totalAreaE4;
      const nextFillBps = Number((BigInt(nextArea) * 10000n) / BigInt(innerAreaE4));
      const nextFactor = slot.cableFactorSum + bundle.totalCableFactor;
      const factorOk =
        material !== 'RIGID_PVC' ||
        (bends90Count <= MAX_BENDS_90_WITHOUT_PULL_BOX && nextFactor <= effectiveConduitFactor);

      if (nextFillBps <= fillLimit && factorOk) {
        slot.cableClass = bundle.cableClass;
        slot.sumAreaE4 = nextArea;
        slot.cableFactorSum = nextFactor;
        slot.wires.push(...bundle.wires);
        placed = true;
        break;
      }
    }
    if (!placed) {
      allFit = false;
      // Place into slot 0 for diagnostic fillBps reporting
      const fallback = slots[0]!;
      if (fallback.cableClass === null) {
        fallback.cableClass = bundle.cableClass;
      }
      fallback.sumAreaE4 += bundle.totalAreaE4;
      fallback.cableFactorSum += bundle.totalCableFactor;
      fallback.wires.push(...bundle.wires);
    }
  }

  let maxFillBps = 0;
  const packedSlots: PackedSlotResult[] = slots.map((s, idx) => {
    const fBps = Number((BigInt(s.sumAreaE4) * 10000n) / BigInt(innerAreaE4));
    if (fBps > maxFillBps) {
      maxFillBps = fBps;
    }
    return {
      slotIndex: idx,
      cableClass: s.cableClass,
      sumAreaE4: s.sumAreaE4,
      fillBps: fBps,
      cableFactorSum: s.cableFactorSum,
      wires: s.wires,
    };
  });

  return {
    ok: allFit,
    fillLimitBps: fillLimit,
    maxFillBps,
    slots: packedSlots,
  };
}

// ---------------------------------------------------------------------------
// Main Pass 2 Entry Point: solveProjectGraph (S0..S17, 01 §11.5–11.9)
// ---------------------------------------------------------------------------

/**
 * Pure deterministic Pass 2 `Unified Graph Solver` (`S0..S17`, `01 §11.5–11.9`, `[INV-01]`, `[INV-04]`, `[INV-06]`, `[INV-07]`).
 * Contains strictly zero `*_cents` monetary fields, zero floats, and is 100% invariant to input array permutations.
 */
// @invariant [INV-01], [INV-03], [INV-04], [INV-06], [INV-07]
// @contract [CTR-01], [CTR-08]
export function solveProjectGraph(input: SolveInput): GraphSolveResult {
  // S0: Validate RulesParameters ([CTR-08] Anti-Anchoring) and canonicalize all input collections
  const rules = parseRulesParameters(input.rules);
  const thresholds: SolverThresholds = {
    phaseImbalanceLimitBps: rules.solver_thresholds.phase_imbalance_limit_bps,
    trayUnderutilizedBps: rules.solver_thresholds.tray_underutilized_bps,
    trayFillLimitBps: rules.solver_thresholds.tray_fill_limit_bps,
    longRunMm: rules.solver_thresholds.long_run_mm,
    enclosureSpareBps: rules.solver_thresholds.enclosure_spare_bps,
    defaultEnclosureDissipationLimitMw: rules.solver_thresholds.enclosure_dissipation_limit_mw,
    daliLegMaxMm: BUS_LIMITS.DALI.DEFAULT_LEG_MAX_MM,
    daliTreeDepthMax: BUS_LIMITS.DALI.DEFAULT_TREE_DEPTH_MAX,
    ...(input.solverThresholds ?? {}),
  };
  assertSafeInt(thresholds.phaseImbalanceLimitBps, 'thresholds.phaseImbalanceLimitBps');
  assertSafeInt(thresholds.trayUnderutilizedBps, 'thresholds.trayUnderutilizedBps');
  assertSafeInt(thresholds.trayFillLimitBps, 'thresholds.trayFillLimitBps');
  assertSafeInt(thresholds.longRunMm, 'thresholds.longRunMm');
  assertSafeInt(thresholds.enclosureSpareBps, 'thresholds.enclosureSpareBps');
  assertSafeInt(
    thresholds.defaultEnclosureDissipationLimitMw,
    'thresholds.defaultEnclosureDissipationLimitMw',
  );
  assertSafeInt(thresholds.daliLegMaxMm, 'thresholds.daliLegMaxMm');
  assertSafeInt(thresholds.daliTreeDepthMax, 'thresholds.daliTreeDepthMax');

  const sortedFloors = [...input.floors].sort((a, b) => {
    if (a.floorIndex !== b.floorIndex) return a.floorIndex - b.floorIndex;
    return compareLex(a.id, b.id);
  });
  const floorById = new Map<string, FloorPlanSpec>();
  const floorIndexById = new Map<string, number>();
  for (const fl of sortedFloors) {
    assertSafeInt(fl.floorIndex, 'floor.floorIndex');
    assertSafeInt(fl.scalePxPerMeter, 'floor.scalePxPerMeter');
    assertSafeInt(fl.ceilingHeightMm, 'floor.ceilingHeightMm');
    if (fl.scalePxPerMeter <= 0 || fl.ceilingHeightMm <= 0) {
      throw new RangeError(`INVALID_FLOOR_GEOMETRY:${fl.id}`);
    }
    floorById.set(fl.id, fl);
    floorIndexById.set(fl.id, fl.floorIndex);
  }

  const pass1 = validateAndSortClaimsPass1(input.claims, floorIndexById);

  const sortedPlanNodes = [...(input.planNodes ?? [])].sort((a, b) => compareLex(a.id, b.id));
  const sortedTrays = [...(input.carriers.trays ?? [])]
    .map((t) => ({
      ...t,
      drops:
        t.drops !== undefined
          ? [...t.drops].sort((da, db) => compareLex(da.id, db.id))
          : undefined,
    }))
    .sort((a, b) => compareLex(a.id, b.id));
  const sortedRisers = [...(input.carriers.risers ?? [])]
    .map((r) => ({
      ...r,
      passThroughFloorIds:
        r.passThroughFloorIds !== undefined
          ? [...r.passThroughFloorIds].sort(compareLex)
          : undefined,
      intermediatePorts:
        r.intermediatePorts !== undefined
          ? [...r.intermediatePorts].sort((pa, pb) => {
              if (pa.heightFromBottomMm !== pb.heightFromBottomMm) {
                return pa.heightFromBottomMm - pb.heightFromBottomMm;
              }
              return compareLex(pa.nodeId, pb.nodeId);
            })
          : undefined,
    }))
    .sort((a, b) => compareLex(a.id, b.id));
  const sortedConduits = [...(input.carriers.conduits ?? [])].sort((a, b) =>
    compareLex(a.id, b.id),
  );
  const sortedCarrierOpenings = [...(input.carriers.openings ?? [])].sort((a, b) =>
    compareLex(a.id, b.id),
  );
  const sortedBoards = [...(input.boards ?? [])]
    .map((b) => ({
      ...b,
      ways: [...b.ways].sort((wa, wb) => compareLex(wa.id, wb.id)),
    }))
    .sort((a, b) => compareLex(a.id, b.id));
  const sortedLedDrivers = [...(input.ledDrivers ?? [])].sort((a, b) => compareLex(a.id, b.id));
  const sortedLedZones = [...(input.ledStripZones ?? [])].sort((a, b) => compareLex(a.id, b.id));
  const sortedStairCollectors = [...(input.staircaseCollectors ?? [])].sort((a, b) =>
    compareLex(a.id, b.id),
  );
  const sortedCatalog = [...(input.catalog ?? [])].sort((a, b) =>
    compareLex(a.sku_code, b.sku_code),
  );
  const sortedAssemblies = [...(input.containmentAssemblies ?? [])].sort((a, b) =>
    compareLex(a.assembly_code, b.assembly_code),
  );
  const sortedPhaseOverrides = [...(input.manualPhaseOverrides ?? [])].sort((a, b) =>
    compareLex(a.dbWayId, b.dbWayId),
  );

  // S0.3: Canonical input_hash (strictly permutation-invariant across all input collections)
  const inputHash = computeSnapshotPayloadHash({
    boards: sortedBoards,
    carriers: {
      conduits: sortedConduits,
      openings: sortedCarrierOpenings,
      risers: sortedRisers,
      trays: sortedTrays,
    },
    catalog: sortedCatalog,
    claims_hash: pass1.claimsHash,
    containment_assemblies: sortedAssemblies,
    floors: sortedFloors,
    led_drivers: sortedLedDrivers,
    led_strip_zones: sortedLedZones,
    manual_phase_overrides: sortedPhaseOverrides,
    pass1_alerts: pass1.alerts,
    plan_nodes: sortedPlanNodes,
    project_id: input.projectId,
    rules,
    rules_version_id: input.rulesVersionId,
    solver_thresholds: thresholds,
    solver_version: SOLVER_VERSION,
    staircase_collectors: sortedStairCollectors,
    tables_hash: CY_BS7671_MODULE_HASH,
  });

  // S0.4: Idempotency short-circuit
  if (
    input.previousSolve !== undefined &&
    input.previousSolve !== null &&
    input.previousSolve.projectId === input.projectId &&
    input.previousSolve.inputHash === inputHash &&
    input.previousSolve.solverVersion === SOLVER_VERSION
  ) {
    return input.previousSolve;
  }

  const solveId = `SLV-${encodeSha256CrockfordBase32_26(`${input.projectId}:${inputHash}:${SOLVER_VERSION}`)}`;

  const rawAlerts: SolverAlert[] = [];
  const pushAlert = (
    alertKey: string,
    severity: SolverAlertSeverity,
    blocking: boolean,
    subjectId: string,
    detail: string,
  ): void => {
    rawAlerts.push({
      alert_key: alertKey,
      severity,
      blocking,
      subject_id: subjectId,
      detail,
    });
  };

  for (const p1Alert of pass1.alerts) {
    pushAlert(
      p1Alert.alert_key,
      p1Alert.severity,
      p1Alert.blocking,
      p1Alert.claim_id ?? 'PASS1_BUS',
      p1Alert.detail,
    );
  }

  // S0.5: Filter out CANCELLED_PRE_START claims; retain ACTIVE and ABANDONED_IN_PLACE
  const retainedClaims: ResourceClaim[] = pass1.claims.filter(
    (c) => c.cancellation_status !== 'CANCELLED_PRE_START',
  );
  const activeOnlyClaims: ResourceClaim[] = retainedClaims.filter(
    (c) => c.cancellation_status === 'ACTIVE',
  );

  const catalogSkuSet = new Set<string>(sortedCatalog.map((c) => c.sku_code));
  const catalogBySku = new Map<string, SolverCatalogItemRef>();
  for (const c of sortedCatalog) {
    catalogBySku.set(c.sku_code, c);
  }
  const assemblyByCode = new Map<string, SolverContainmentAssemblyRef>();
  for (const ca of sortedAssemblies) {
    assemblyByCode.set(ca.assembly_code, ca);
  }

  const nodeById = new Map<string, SolverPlanNodeSpec>();
  const vertexFloorMap = new Map<string, string>();
  for (const pn of sortedPlanNodes) {
    if (pn.zTopMm !== undefined) assertSafeInt(pn.zTopMm, `planNode.zTopMm(${pn.id})`);
    if (pn.dinModulesCapacity !== undefined) {
      assertSafeInt(pn.dinModulesCapacity, `planNode.dinModulesCapacity(${pn.id})`);
    }
    if (pn.dissipationLimitMw !== undefined) {
      assertSafeInt(pn.dissipationLimitMw, `planNode.dissipationLimitMw(${pn.id})`);
    }
    nodeById.set(pn.id, pn);
    vertexFloorMap.set(pn.id, pn.floorId);
  }
  for (const b of sortedBoards) {
    assertSafeInt(b.dinModulesCapacity, `board.dinModulesCapacity(${b.id})`);
    if (b.dissipationLimitMw !== undefined) {
      assertSafeInt(b.dissipationLimitMw, `board.dissipationLimitMw(${b.id})`);
    }
    for (const w of b.ways) {
      assertSafeInt(w.protectiveRatingA, `way.protectiveRatingA(${w.id})`);
    }
    const bNodeId = b.nodeId ?? b.id;
    if (!vertexFloorMap.has(bNodeId)) {
      vertexFloorMap.set(bNodeId, b.floorId);
    }
  }
  for (const drv of sortedLedDrivers) {
    assertSafeInt(drv.ratingW, `ledDriver.ratingW(${drv.id})`);
    if (drv.headroomBps !== undefined) {
      assertSafeInt(drv.headroomBps, `ledDriver.headroomBps(${drv.id})`);
    }
    if (drv.nodeId !== undefined && !vertexFloorMap.has(drv.nodeId)) {
      vertexFloorMap.set(drv.nodeId, drv.floorId);
    }
  }
  for (const zn of sortedLedZones) {
    assertSafeInt(zn.lengthMm, `ledZone.lengthMm(${zn.id})`);
    assertSafeInt(zn.feedPointsCount, `ledZone.feedPointsCount(${zn.id})`);
    if (zn.wattsPerMeterX10 !== undefined) {
      assertSafeInt(zn.wattsPerMeterX10, `ledZone.wattsPerMeterX10(${zn.id})`);
    }
    if (zn.powerMw !== undefined) {
      assertSafeInt(zn.powerMw, `ledZone.powerMw(${zn.id})`);
    }
    if (zn.nodeId !== undefined && !vertexFloorMap.has(zn.nodeId)) {
      vertexFloorMap.set(zn.nodeId, zn.floorId);
    }
  }

  // S1: Build Carrier Graph G = (V, E)
  const vertices = new Set<string>(vertexFloorMap.keys());
  const internalEdges: InternalCarrierEdge[] = [];

  const registerVertex = (vertexId: string, floorId: string): void => {
    vertices.add(vertexId);
    if (!vertexFloorMap.has(vertexId)) {
      vertexFloorMap.set(vertexId, floorId);
    }
  };

  // S1.2a: Conduits
  for (const cond of sortedConduits) {
    const cStatus = cond.cancellationStatus ?? 'ACTIVE';
    if (cStatus === 'CANCELLED_PRE_START') continue;
    const floor = floorById.get(cond.floorId);
    if (floor === undefined) {
      throw new RangeError(`UNKNOWN_CONDUIT_FLOOR:${cond.id}:${cond.floorId}`);
    }
    registerVertex(cond.fromNodeId, cond.floorId);
    registerVertex(cond.toNodeId, cond.floorId);

    const fromNode = nodeById.get(cond.fromNodeId);
    const toNode = nodeById.get(cond.toNodeId);
    let computedLenMm: number;
    if (cond.lengthMm !== undefined) {
      assertSafeInt(cond.lengthMm, `conduit.lengthMm(${cond.id})`);
      computedLenMm = cond.lengthMm;
    } else {
      const distPx = computePolylineManhattanPx(cond.polylinePx, fromNode, toNode);
      const horizMm = divCeilInt(distPx * 1000, floor.scalePxPerMeter);
      const vertFromMm = computeEndpointVerticalMm(cond.layer, fromNode, floor);
      const vertToMm = computeEndpointVerticalMm(cond.layer, toNode, floor);
      computedLenMm = horizMm + vertFromMm + vertToMm;
    }

    const derivedPolyBends = countPolylineRightAngleBends(cond.polylinePx);
    const vertTransitions =
      (fromNode?.zTopMm !== undefined ? 1 : 0) + (toNode?.zTopMm !== undefined ? 1 : 0);
    const derivedBends = derivedPolyBends + (cond.polylinePx !== undefined ? vertTransitions : 0);
    const explicitBends = cond.bends90Count ?? 0;
    assertSafeInt(explicitBends, `conduit.bends90Count(${cond.id})`);
    const bends90 = explicitBends >= derivedBends ? explicitBends : derivedBends;

    const parallelCount = cond.parallelCount ?? 1;
    assertSafeInt(parallelCount, `conduit.parallelCount(${cond.id})`);
    if (parallelCount < 1 || parallelCount > 4) {
      throw new RangeError(`INVALID_CONDUIT_PARALLEL_COUNT:${cond.id}:${String(parallelCount)}`);
    }

    const layerPenalty = cond.layerChangePenaltyMm ?? 0;
    assertSafeInt(layerPenalty, `conduit.layerChangePenaltyMm(${cond.id})`);

    internalEdges.push({
      id: cond.id,
      kind: 'CONDUIT',
      floorId: cond.floorId,
      fromNodeId: cond.fromNodeId,
      toNodeId: cond.toNodeId,
      lengthMm: computedLenMm,
      bends90Count: bends90,
      layerChangePenaltyMm: layerPenalty,
      layer: cond.layer,
      material: cond.material ?? 'FLEX_CORRUGATED',
      declaredDiameterMm: cond.diameterMm,
      diameterLocked: cond.diameterLocked ?? false,
      declaredParallelCount: parallelCount,
      pullBoxNodeId: cond.pullBoxNodeId ?? null,
      pullStatus: cond.pullStatus ?? 'PLANNED',
      fixedCarrierClass: cond.carrierClass ?? null,
      containmentAssemblyCode: cond.containmentAssemblyCode ?? null,
      isMainRun: false,
      frozen: (cond.frozen ?? false) || cStatus === 'ABANDONED_IN_PLACE',
      riserId: null,
      passThroughFloorIds: [],
    });
  }

  // S1.2b: Trays, Trunking & Drop Spurs
  for (const tray of sortedTrays) {
    const tStatus = tray.cancellationStatus ?? 'ACTIVE';
    if (tStatus === 'CANCELLED_PRE_START') continue;
    const floor = floorById.get(tray.floorId);
    if (floor === undefined) {
      throw new RangeError(`UNKNOWN_TRAY_FLOOR:${tray.id}:${tray.floorId}`);
    }
    registerVertex(tray.fromNodeId, tray.floorId);
    registerVertex(tray.toNodeId, tray.floorId);

    const fromNode = nodeById.get(tray.fromNodeId);
    const toNode = nodeById.get(tray.toNodeId);
    let trayLenMm: number;
    if (tray.lengthMm !== undefined) {
      assertSafeInt(tray.lengthMm, `tray.lengthMm(${tray.id})`);
      trayLenMm = tray.lengthMm;
    } else {
      const distPx = computePolylineManhattanPx(tray.polylinePx, fromNode, toNode);
      trayLenMm = divCeilInt(distPx * 1000, floor.scalePxPerMeter);
    }

    const derivedBends = countPolylineRightAngleBends(tray.polylinePx);
    const explicitBends = tray.bends90Count ?? 0;
    assertSafeInt(explicitBends, `tray.bends90Count(${tray.id})`);
    const bends90 = explicitBends >= derivedBends ? explicitBends : derivedBends;
    const normalizedKind: 'TRAY' | 'TRUNKING' = tray.kind === 'TRUNKING' ? 'TRUNKING' : 'TRAY';
    const isFrozen = (tray.frozen ?? false) || tStatus === 'ABANDONED_IN_PLACE';

    internalEdges.push({
      id: tray.id,
      kind: normalizedKind,
      floorId: tray.floorId,
      fromNodeId: tray.fromNodeId,
      toNodeId: tray.toNodeId,
      lengthMm: trayLenMm,
      bends90Count: bends90,
      layerChangePenaltyMm: 0,
      layer: 'CEILING_BLUE',
      material: null,
      declaredDiameterMm: null,
      diameterLocked: true,
      declaredParallelCount: 1,
      pullBoxNodeId: null,
      pullStatus: tray.pullStatus ?? 'PLANNED',
      fixedCarrierClass: null,
      containmentAssemblyCode: tray.containmentAssemblyCode,
      isMainRun: tray.isMainRun ?? true,
      frozen: isFrozen,
      riserId: null,
      passThroughFloorIds: [],
    });

    for (const drop of tray.drops ?? []) {
      registerVertex(drop.fromTrayNodeId, tray.floorId);
      registerVertex(drop.targetNodeId, tray.floorId);
      const dropBends = drop.bends90Count ?? 1;
      assertSafeInt(dropBends, `drop.bends90Count(${drop.id})`);
      const dropLayer = drop.layer ?? 'CEILING_BLUE';
      let dropLenMm: number;
      if (drop.lengthMm !== undefined) {
        assertSafeInt(drop.lengthMm, `drop.lengthMm(${drop.id})`);
        dropLenMm = drop.lengthMm;
      } else {
        const dPx = computePolylineManhattanPx(
          drop.polylinePx,
          nodeById.get(drop.fromTrayNodeId),
          nodeById.get(drop.targetNodeId),
        );
        dropLenMm =
          divCeilInt(dPx * 1000, floor.scalePxPerMeter) +
          computeEndpointVerticalMm(dropLayer, nodeById.get(drop.targetNodeId), floor);
      }

      internalEdges.push({
        id: drop.id,
        kind: 'DROP',
        floorId: tray.floorId,
        fromNodeId: drop.fromTrayNodeId,
        toNodeId: drop.targetNodeId,
        lengthMm: dropLenMm,
        bends90Count: dropBends,
        layerChangePenaltyMm: 0,
        layer: dropLayer,
        material: drop.material ?? 'FLEX_CORRUGATED',
        declaredDiameterMm: drop.spurDiameterMm,
        diameterLocked: drop.diameterLocked ?? false,
        declaredParallelCount: 1,
        pullBoxNodeId: null,
        pullStatus: drop.pullStatus ?? tray.pullStatus ?? 'PLANNED',
        fixedCarrierClass: null,
        containmentAssemblyCode: null,
        isMainRun: false,
        frozen: isFrozen,
        riserId: null,
        passThroughFloorIds: [],
      });
    }
  }

  // S1.2c: Inter-Floor Risers with PASS_THROUGH intermediate floor tracking
  for (const riser of sortedRisers) {
    const rStatus = riser.cancellationStatus ?? 'ACTIVE';
    if (rStatus === 'CANCELLED_PRE_START') continue;
    assertSafeInt(riser.verticalLengthMm, `riser.verticalLengthMm(${riser.id})`);
    if (riser.verticalLengthMm <= 0) {
      throw new RangeError(`INVALID_RISER_LENGTH:${riser.id}`);
    }
    const fromFloor = floorById.get(riser.fromFloorId);
    const toFloor = floorById.get(riser.toFloorId);
    if (fromFloor === undefined || toFloor === undefined) {
      throw new RangeError(`UNKNOWN_RISER_FLOOR:${riser.id}`);
    }
    registerVertex(riser.fromNodeId, riser.fromFloorId);
    registerVertex(riser.toNodeId, riser.toFloorId);

    const isFrozen = (riser.frozen ?? false) || rStatus === 'ABANDONED_IN_PLACE';
    const riserParallel = riser.parallelCount ?? 1;
    assertSafeInt(riserParallel, `riser.parallelCount(${riser.id})`);
    if (riserParallel <= 0) {
      throw new RangeError(`INVALID_RISER_PARALLEL_COUNT:${riser.id}`);
    }
    if (riser.diameterMm !== undefined) {
      assertSafeInt(riser.diameterMm, `riser.diameterMm(${riser.id})`);
      if (riser.diameterMm <= 0) throw new RangeError(`INVALID_RISER_DIAMETER:${riser.id}`);
    }
    if (riser.widthMm !== undefined) {
      assertSafeInt(riser.widthMm, `riser.widthMm(${riser.id})`);
      if (riser.widthMm <= 0) throw new RangeError(`INVALID_RISER_WIDTH:${riser.id}`);
    }
    if (riser.heightMm !== undefined) {
      assertSafeInt(riser.heightMm, `riser.heightMm(${riser.id})`);
      if (riser.heightMm <= 0) throw new RangeError(`INVALID_RISER_HEIGHT:${riser.id}`);
    }
    if (riser.maxFillBps !== undefined) {
      assertSafeInt(riser.maxFillBps, `riser.maxFillBps(${riser.id})`);
    }
    const isStandardConduitDiam =
      riser.diameterMm === 16 ||
      riser.diameterMm === 20 ||
      riser.diameterMm === 25 ||
      riser.diameterMm === 32;
    const riserDeclaredDiam: ConduitDiameterMm | null =
      riser.carrierKind === 'CONDUIT' && isStandardConduitDiam
        ? (riser.diameterMm as ConduitDiameterMm)
        : null;
    const riserMat: ConduitMaterial | null =
      riser.material ?? (riser.carrierKind === 'CONDUIT' ? 'RIGID_PVC' : null);

    if (riser.intermediatePorts !== undefined && riser.intermediatePorts.length > 0) {
      // Split shaft cleanly across intermediate ports so total vertical length sums to verticalLengthMm once
      interface PortStop {
        readonly floorId: string;
        readonly nodeId: string;
        readonly heightMm: number;
      }
      const stops: PortStop[] = [
        { floorId: riser.fromFloorId, nodeId: riser.fromNodeId, heightMm: 0 },
        ...riser.intermediatePorts.map((p) => {
          assertSafeInt(p.heightFromBottomMm, `riser.portHeight(${riser.id})`);
          registerVertex(p.nodeId, p.floorId);
          return { floorId: p.floorId, nodeId: p.nodeId, heightMm: p.heightFromBottomMm };
        }),
        { floorId: riser.toFloorId, nodeId: riser.toNodeId, heightMm: riser.verticalLengthMm },
      ];
      for (let i = 0; i < stops.length - 1; i += 1) {
        const a = stops[i]!;
        const b = stops[i + 1]!;
        const segLen = b.heightMm - a.heightMm;
        if (segLen <= 0) {
          throw new RangeError(`NON_MONOTONIC_RISER_PORTS:${riser.id}`);
        }
        const loIdx = Math.min(floorIndexById.get(a.floorId)!, floorIndexById.get(b.floorId)!);
        const hiIdx = Math.max(floorIndexById.get(a.floorId)!, floorIndexById.get(b.floorId)!);
        const betweenFloors = sortedFloors
          .filter((f) => f.floorIndex > loIdx && f.floorIndex < hiIdx)
          .map((f) => f.id);

        internalEdges.push({
          id: stops.length === 2 ? riser.id : `${riser.id}__SEG_${String(i)}`,
          kind: 'RISER',
          floorId: a.floorId,
          fromNodeId: a.nodeId,
          toNodeId: b.nodeId,
          lengthMm: segLen,
          bends90Count: 0,
          layerChangePenaltyMm: 0,
          layer: null,
          material: riserMat,
          declaredDiameterMm: riserDeclaredDiam,
          diameterLocked: true,
          declaredParallelCount: riserParallel,
          pullBoxNodeId: null,
          pullStatus: riser.pullStatus ?? 'PLANNED',
          fixedCarrierClass: riser.cableClass,
          containmentAssemblyCode: riser.containmentAssemblyCode ?? null,
          isMainRun: false,
          frozen: isFrozen,
          riserId: riser.id,
          passThroughFloorIds: betweenFloors,
          riserCarrierKind: riser.carrierKind ?? null,
          riserSleeveDiameterMm: riser.diameterMm ?? null,
          riserWidthMm: riser.widthMm ?? null,
          riserHeightMm: riser.heightMm ?? null,
          riserMaxFillBps: riser.maxFillBps ?? null,
        });
      }
    } else {
      const loIdx = Math.min(fromFloor.floorIndex, toFloor.floorIndex);
      const hiIdx = Math.max(fromFloor.floorIndex, toFloor.floorIndex);
      const passThroughSet = new Set<string>(riser.passThroughFloorIds ?? []);
      for (const fl of sortedFloors) {
        if (fl.floorIndex > loIdx && fl.floorIndex < hiIdx) {
          passThroughSet.add(fl.id);
        }
      }
      const passThroughFloorIds = [...passThroughSet].sort(compareLex);

      internalEdges.push({
        id: riser.id,
        kind: 'RISER',
        floorId: riser.fromFloorId,
        fromNodeId: riser.fromNodeId,
        toNodeId: riser.toNodeId,
        lengthMm: riser.verticalLengthMm,
        bends90Count: 0,
        layerChangePenaltyMm: 0,
        layer: null,
        material: riserMat,
        declaredDiameterMm: riserDeclaredDiam,
        diameterLocked: true,
        declaredParallelCount: riserParallel,
        pullBoxNodeId: null,
        pullStatus: riser.pullStatus ?? 'PLANNED',
        fixedCarrierClass: riser.cableClass,
        containmentAssemblyCode: riser.containmentAssemblyCode ?? null,
        isMainRun: false,
        frozen: isFrozen,
        riserId: riser.id,
        passThroughFloorIds,
        riserCarrierKind: riser.carrierKind ?? null,
        riserSleeveDiameterMm: riser.diameterMm ?? null,
        riserWidthMm: riser.widthMm ?? null,
        riserHeightMm: riser.heightMm ?? null,
        riserMaxFillBps: riser.maxFillBps ?? null,
      });
    }
  }

  internalEdges.sort((a, b) => compareLex(a.id, b.id));
  const edgeById = new Map<string, InternalCarrierEdge>();
  const adjacency = new Map<string, AdjacencyEntry[]>();
  for (const vx of vertices) {
    adjacency.set(vx, []);
  }
  for (const edge of internalEdges) {
    if (edgeById.has(edge.id)) {
      throw new Error(`DUPLICATE_CARRIER_EDGE_ID:${edge.id}`);
    }
    edgeById.set(edge.id, edge);
    if (!adjacency.has(edge.fromNodeId)) adjacency.set(edge.fromNodeId, []);
    if (!adjacency.has(edge.toNodeId)) adjacency.set(edge.toNodeId, []);
    adjacency.get(edge.fromNodeId)!.push({ neighborId: edge.toNodeId, edge });
    adjacency.get(edge.toNodeId)!.push({ neighborId: edge.fromNodeId, edge });
  }
  for (const list of adjacency.values()) {
    list.sort((a, b) => {
      const nCmp = compareLex(a.neighborId, b.neighborId);
      if (nCmp !== 0) return nCmp;
      return compareLex(a.edge.id, b.edge.id);
    });
  }

  // Partition active/retained claims by kind in canonical Pass 1 order
  const boxClaims: BoxVolumeClaim[] = [];
  const openingClaims: OpeningClaim[] = [];
  const busClaims: BusDeviceClaim[] = [];
  const enclosureDinClaims: EnclosureDinClaim[] = [];
  const dbCircuitClaims: DbCircuitClaim[] = [];
  const cableRunClaims: CableRunClaim[] = [];

  for (const c of retainedClaims) {
    switch (c.claim_kind) {
      case 'BOX_VOLUME_CLAIM':
        if (c.cancellation_status === 'ACTIVE') boxClaims.push(c);
        break;
      case 'OPENING_CLAIM':
        if (c.cancellation_status === 'ACTIVE') openingClaims.push(c);
        break;
      case 'BUS_DEVICE_CLAIM':
        if (c.cancellation_status === 'ACTIVE') busClaims.push(c);
        break;
      case 'ENCLOSURE_DIN_CLAIM':
        if (c.cancellation_status === 'ACTIVE') enclosureDinClaims.push(c);
        break;
      case 'DB_CIRCUIT_CLAIM':
        if (c.cancellation_status === 'ACTIVE') dbCircuitClaims.push(c);
        break;
      case 'CABLE_RUN_CLAIM':
        // Retain both ACTIVE and ABANDONED_IN_PLACE for S4.2!
        cableRunClaims.push(c);
        break;
    }
  }

  // S1.4 & S2.1: Opening linkage (1:1 for WALL_HRV / WALL_RECUPERATOR / EXTRACTOR_FAN / WC_EXTRACTOR_FAN) & DK_INHOUSE checks
  for (const co of sortedCarrierOpenings) {
    assertSafeInt(co.diameterMm, `carrierOpening.diameterMm(${co.id})`);
    assertSafeInt(co.zCenterMm, `carrierOpening.zCenterMm(${co.id})`);
    if (co.executedBy === 'DK_INHOUSE') {
      if (co.diameterMm > 32) {
        pushAlert(
          'OPENING_DK_INHOUSE_OVER_32',
          'ERROR',
          true,
          co.id,
          `Carrier opening '${co.id}' exceeds 32 mm DK_INHOUSE limit`,
        );
      }
      if (co.hostMaterial !== 'REINFORCED_CONCRETE' && co.hostMaterial !== 'MASONRY_BRICK') {
        pushAlert(
          'OPENING_INHOUSE_WALL_NOT_MASONRY',
          'ERROR',
          true,
          co.id,
          `Carrier opening '${co.id}' requires masonry or concrete host material`,
        );
      }
    }
  }

  const openingClaimsByLinkedNode = new Map<string, OpeningClaim[]>();
  for (const oc of openingClaims) {
    if (oc.linked_node_id !== null) {
      const list = openingClaimsByLinkedNode.get(oc.linked_node_id);
      if (list !== undefined) {
        list.push(oc);
      } else {
        openingClaimsByLinkedNode.set(oc.linked_node_id, [oc]);
      }
    }
  }

  const OPENING_REQUIRED_NODE_KINDS = new Set([
    'WALL_RECUPERATOR',
    'WALL_HRV',
    'WC_EXTRACTOR_FAN',
    'EXTRACTOR_FAN',
  ]);
  for (const pn of sortedPlanNodes) {
    if (OPENING_REQUIRED_NODE_KINDS.has(pn.kind)) {
      const linked = openingClaimsByLinkedNode.get(pn.id) ?? [];
      if (linked.length !== 1) {
        pushAlert(
          'OPENING_LINK_MISSING',
          'ERROR',
          true,
          pn.id,
          `Node '${pn.id}' (${pn.kind}) requires 1:1 linked active OPENING_CLAIM (found ${String(linked.length)})`,
        );
      }
    }
  }

  // S2.2..S2.4: LED Driver & Strip Zone Pre-Checks
  const driverById = new Map<string, LedDriverSpec>();
  for (const drv of sortedLedDrivers) {
    driverById.set(drv.id, drv);
  }
  const zonesByDriverId = new Map<string, LedStripZoneSpec[]>();
  for (const zn of sortedLedZones) {
    const list = zonesByDriverId.get(zn.driverId);
    if (list !== undefined) {
      list.push(zn);
    } else {
      zonesByDriverId.set(zn.driverId, [zn]);
    }
    const drv = driverById.get(zn.driverId);
    if (drv !== undefined && drv.floorId !== zn.floorId) {
      pushAlert(
        'LED_DRIVER_CROSS_FLOOR',
        'ERROR',
        true,
        zn.id,
        `LED strip zone '${zn.id}' (floor '${zn.floorId}') and driver '${drv.id}' (floor '${drv.floorId}') are on different floors`,
      );
    }
    const feedLimit = LED_FEED_LIMIT_MM[zn.voltageDc];
    if (zn.lengthMm > feedLimit && zn.feedPointsCount < 2) {
      pushAlert(
        'LED_DOUBLE_FEED_REQUIRED',
        'ERROR',
        true,
        zn.id,
        `LED strip zone '${zn.id}' length ${String(zn.lengthMm)} mm > ${String(feedLimit)} mm requires feedPointsCount >= 2`,
      );
    }
  }

  for (const drv of sortedLedDrivers) {
    const assignedZones = zonesByDriverId.get(drv.id) ?? [];
    if (assignedZones.length === 0) continue;
    let totalStripMw = 0n;
    let missingZonePower = false;
    for (const zn of assignedZones) {
      if (zn.powerMw !== undefined) {
        totalStripMw += BigInt(assertSafeInt(zn.powerMw, `zone.powerMw(${zn.id})`));
      } else if (zn.wattsPerMeterX10 !== undefined) {
        totalStripMw += BigInt(computeLedStripPowerMw(zn.lengthMm, zn.wattsPerMeterX10));
      } else {
        missingZonePower = true;
        pushAlert(
          'LED_STRIP_ZONE_MISSING',
          'ERROR',
          true,
          zn.id,
          `LED strip zone '${zn.id}' requires explicit powerMw or wattsPerMeterX10`,
        );
      }
    }
    if (missingZonePower) continue;
    const reqHeadroomBps = Math.max(drv.headroomBps ?? 0, rules.headroom_bps);
    if (
      BigInt(drv.ratingW) * 10_000_000n <
      totalStripMw * BigInt(10000 + reqHeadroomBps)
    ) {
      pushAlert(
        'LED_HEADROOM_INSUFFICIENT',
        'ERROR',
        true,
        drv.id,
        `LED driver '${drv.id}' (${String(drv.ratingW)} W) lacks ${String(reqHeadroomBps)} bps headroom for ${totalStripMw.toString()} mW strip load`,
      );
    }
  }

  // Also check S2.2 cross-floor on DC CableRunClaims even if ledDrivers/ledStripZones were omitted
  for (const run of cableRunClaims) {
    if (run.cancellation_status !== 'ACTIVE') continue;
    if (run.dc !== null || run.category === 'LED_DC_LOW_VOLT') {
      const fromFl = vertexFloorMap.get(run.from_node_id);
      const toFl = vertexFloorMap.get(run.to_node_id);
      if (fromFl !== undefined && toFl !== undefined && fromFl !== toFl) {
        pushAlert(
          'LED_DRIVER_CROSS_FLOOR',
          'ERROR',
          true,
          run.run_id,
          `DC LED run '${run.run_id}' crosses floors ('${fromFl}' -> '${toFl}')`,
        );
      }
    }
  }

  // Merge multi-tab active BOX_VOLUME_CLAIMs by box_id before S2.5, S11, and S12 (RT-S1-017)
  interface MergedBoxClaim {
    readonly box_id: string;
    readonly primary_claim_id: string;
    readonly source_claim_ids: readonly string[];
    readonly floor_id: string;
    readonly tabs: ReadonlySet<string>;
    readonly gangs: number;
    readonly base_shell_mm: 38;
    readonly modular_insert_mm: 10;
    readonly mechanisms: BoxVolumeClaim['mechanisms'];
    readonly devices: BoxVolumeClaim['devices'];
    readonly conductors: BoxVolumeClaim['conductors'];
    readonly transit_wago_count: number;
    readonly embedded_smart_module?: EmbeddedSmartModule | undefined;
    readonly has_dimmer_mechanism: boolean;
    readonly entries_required: number;
    readonly wall_type: 'MASONRY' | 'DRYWALL';
    readonly z_top_mm: number;
  }

  const rawBoxClaimsByBoxId = new Map<string, BoxVolumeClaim[]>();
  for (const bc of boxClaims) {
    const list = rawBoxClaimsByBoxId.get(bc.box_id);
    if (list !== undefined) {
      list.push(bc);
    } else {
      rawBoxClaimsByBoxId.set(bc.box_id, [bc]);
    }
  }

  const mergedBoxClaims: MergedBoxClaim[] = [];
  const mergedBoxClaimByBoxId = new Map<string, MergedBoxClaim>();

  for (const [boxId, claimsForBox] of [...rawBoxClaimsByBoxId.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    const first = claimsForBox[0]!;
    let maxGangs = first.gangs;
    const mechanisms: BoxVolumeClaim['mechanisms'][number][] = [];
    const devices: BoxVolumeClaim['devices'][number][] = [];
    const conductors: BoxVolumeClaim['conductors'][number][] = [];
    let transitWagoSum = 0;
    let entriesRequiredSum = 0;
    let hasDimmer = false;
    let wallType: 'MASONRY' | 'DRYWALL' = 'MASONRY';
    const tabs = new Set<string>();
    const definedModules: EmbeddedSmartModule[] = [];

    for (const c of claimsForBox) {
      if (c.gangs > maxGangs) maxGangs = c.gangs;
      mechanisms.push(...c.mechanisms);
      devices.push(...c.devices);
      conductors.push(...c.conductors);
      transitWagoSum += c.transit_wago_count;
      entriesRequiredSum += c.entries_required;
      if (c.has_dimmer_mechanism) hasDimmer = true;
      if (c.wall_type === 'DRYWALL') wallType = 'DRYWALL';
      tabs.add(c.tab);
      if (c.embedded_smart_module !== undefined) {
        definedModules.push(c.embedded_smart_module);
      }
    }

    const distinctModules = new Set<EmbeddedSmartModule>(definedModules);
    if (
      distinctModules.size > 1 ||
      (definedModules.length > 1 && maxGangs < definedModules.length)
    ) {
      pushAlert(
        'BOX_SMART_MODULE_CONFLICT',
        'ERROR',
        true,
        boxId,
        `Box '${boxId}' receives conflicting embedded smart module claims (${definedModules.join(', ')}) across tabs`,
      );
    }

    const merged: MergedBoxClaim = {
      box_id: boxId,
      primary_claim_id: first.claim_id,
      source_claim_ids: claimsForBox.map((c) => c.claim_id),
      floor_id: first.floor_id,
      tabs,
      gangs: maxGangs,
      base_shell_mm: 38,
      modular_insert_mm: 10,
      mechanisms,
      devices,
      conductors,
      transit_wago_count: transitWagoSum,
      ...(definedModules[0] !== undefined ? { embedded_smart_module: definedModules[0] } : {}),
      has_dimmer_mechanism: hasDimmer,
      entries_required: entriesRequiredSum,
      wall_type: wallType,
      z_top_mm: first.z_top_mm,
    };
    mergedBoxClaims.push(merged);
    mergedBoxClaimByBoxId.set(boxId, merged);
  }

  // S2.5: Staircase collector box entry capacity check
  for (const sc of sortedStairCollectors) {
    assertSafeInt(sc.entriesRequired, `stairCollector.entriesRequired(${sc.id})`);
    let insufficient = false;
    if (sc.sidesMm !== undefined) {
      for (const side of sc.sidesMm) {
        assertSafeInt(side, `stairCollector.sidesMm(${sc.id})`);
      }
      const cap = collectorEntriesCapacity(sc.sidesMm, rules.stair_collector_fill_headroom_bps);
      if (sc.entriesRequired > cap) {
        insufficient = true;
      }
    }
    if (sc.collectorAreaMm2 !== undefined) {
      assertSafeInt(sc.collectorAreaMm2, `stairCollector.collectorAreaMm2(${sc.id})`);
      const entryArea = sc.entryAreaMm2 ?? 400;
      assertSafeInt(entryArea, `stairCollector.entryAreaMm2(${sc.id})`);
      const reqArea = Number(
        (BigInt(sc.entriesRequired) *
          BigInt(entryArea) *
          BigInt(10000 + rules.stair_collector_fill_headroom_bps) +
          9999n) /
          10000n,
      );
      if (reqArea > sc.collectorAreaMm2) {
        insufficient = true;
      }
    }
    if (insufficient) {
      pushAlert(
        'STAIRCASE_COLLECTOR_AREA_INSUFFICIENT',
        'ERROR',
        true,
        sc.id,
        `Staircase collector '${sc.id}' entriesRequired=${String(sc.entriesRequired)} exceeds capacity with ${String(rules.stair_collector_fill_headroom_bps)} bps headroom`,
      );
    }
  }

  for (const bc of mergedBoxClaims) {
    if (bc.tabs.has('STAIRCASE_LIGHTING') && bc.entries_required > 0) {
      const sides: readonly [number, number, number, number] = [
        70 * bc.gangs,
        70,
        70 * bc.gangs,
        70,
      ];
      const cap = collectorEntriesCapacity(sides, rules.stair_collector_fill_headroom_bps);
      if (bc.entries_required > cap) {
        pushAlert(
          'STAIRCASE_COLLECTOR_AREA_INSUFFICIENT',
          'ERROR',
          true,
          bc.box_id,
          `Staircase collector box '${bc.box_id}' requires ${String(bc.entries_required)} entries > capacity ${String(cap)}`,
        );
      }
    }
  }

  // S3: Initial Shortest-Path Routing via Deterministic Dijkstra (honoring locked_route_edge_ids for ABANDONED_IN_PLACE)
  const routeByRunId = new Map<string, readonly string[]>();
  const forbiddenByRunId = new Map<string, Set<string>>();

  for (const run of cableRunClaims) {
    if (
      run.cancellation_status === 'ABANDONED_IN_PLACE' &&
      run.locked_route_edge_ids !== undefined &&
      run.locked_route_edge_ids.length > 0
    ) {
      const allKnown = run.locked_route_edge_ids.every((eId) => edgeById.has(eId));
      if (!allKnown) {
        pushAlert(
          'ROUTE_NOT_FOUND',
          'ERROR',
          true,
          run.run_id,
          `Abandoned run '${run.run_id}' references unknown locked_route_edge_ids (${run.locked_route_edge_ids.join(', ')})`,
        );
      } else {
        routeByRunId.set(run.run_id, [...run.locked_route_edge_ids]);
      }
      continue;
    }

    const route = routeRunWithWaypoints(adjacency, run);
    if (route === null) {
      pushAlert(
        'ROUTE_NOT_FOUND',
        'ERROR',
        true,
        run.run_id,
        `No valid carrier route found from '${run.from_node_id}' to '${run.to_node_id}' for run '${run.run_id}'`,
      );
    } else {
      routeByRunId.set(run.run_id, route);
    }
  }

  // S5.1: Band I / Band II Segregation in Conduits with Rip-Up & Reroute (up to 3 iterations)
  const getRunsOnEdge = (targetEdgeId: string): CableRunClaim[] => {
    const matching: CableRunClaim[] = [];
    const eObj = edgeById.get(targetEdgeId);
    for (const run of cableRunClaims) {
      const rRoute = routeByRunId.get(run.run_id);
      if (rRoute === undefined) continue;
      // Ignore PURGED_UNPULLED runs (ABANDONED_IN_PLACE with PLANNED pull status)
      if (
        run.cancellation_status === 'ABANDONED_IN_PLACE' &&
        eObj !== undefined &&
        resolveAbandonedRunPullStatus(run, eObj) === 'PLANNED'
      ) {
        continue;
      }
      if (rRoute.includes(targetEdgeId)) {
        matching.push(run);
      }
    }
    return matching;
  };

  let ripUpIterations = 0;
  for (let iter = 0; iter < 3; iter += 1) {
    let anyRerouted = false;
    for (const edge of internalEdges) {
      if (edge.kind !== 'CONDUIT' && edge.kind !== 'DROP') continue;
      const runsHere = getRunsOnEdge(edge.id);
      const lvRuns = runsHere.filter((r) => r.cable_class === 'LV_POWER');
      const elvRuns = runsHere.filter((r) => r.cable_class === 'SELV_ELV');
      if (lvRuns.length === 0 || elvRuns.length === 0) continue;

      // Minor class yields first (tie -> SELV_ELV yields to LV_POWER); if minor cannot reroute, try major
      const minorFirst =
        elvRuns.length <= lvRuns.length ? [elvRuns, lvRuns] : [lvRuns, elvRuns];

      for (const candidateGroup of minorFirst) {
        // Check if every movable (ACTIVE) run in candidateGroup has an alternate route avoiding edge.id
        const newRoutes = new Map<string, readonly string[]>();
        let allCanMove = candidateGroup.every((r) => r.cancellation_status === 'ACTIVE');
        if (allCanMove) {
          for (const run of candidateGroup) {
            const tempForbidden = new Set<string>(forbiddenByRunId.get(run.run_id) ?? []);
            tempForbidden.add(edge.id);
            const alt = routeRunWithWaypoints(adjacency, run, tempForbidden);
            if (alt === null) {
              allCanMove = false;
              break;
            }
            newRoutes.set(run.run_id, alt);
          }
        }
        if (allCanMove && newRoutes.size > 0) {
          for (const [rId, altRoute] of newRoutes) {
            let fSet = forbiddenByRunId.get(rId);
            if (fSet === undefined) {
              fSet = new Set<string>();
              forbiddenByRunId.set(rId, fSet);
            }
            fSet.add(edge.id);
            routeByRunId.set(rId, altRoute);
          }
          anyRerouted = true;
          break;
        }
      }
    }
    if (!anyRerouted) {
      break;
    }
    ripUpIterations = iter + 1;
  }

  // Verify final conduit segregation & S5.2 Tray/Trunking Divider checks
  const dividerRequiredEdges = new Set<string>();
  for (const edge of internalEdges) {
    const runsHere = getRunsOnEdge(edge.id);
    const hasLv = runsHere.some((r) => r.cable_class === 'LV_POWER');
    const hasElv = runsHere.some((r) => r.cable_class === 'SELV_ELV');
    if (!hasLv || !hasElv) continue;

    if (edge.kind === 'CONDUIT' || edge.kind === 'DROP') {
      pushAlert(
        'CATEGORY_MIX_IN_CONDUIT',
        'ERROR',
        true,
        edge.id,
        `Conduit '${edge.id}' mixes Band II (LV_POWER) and Band I (SELV_ELV) with no alternate path`,
      );
    } else if (edge.kind === 'TRAY' || edge.kind === 'TRUNKING') {
      const ca =
        edge.containmentAssemblyCode !== null
          ? assemblyByCode.get(edge.containmentAssemblyCode)
          : undefined;
      if (ca?.divider_capable === true) {
        dividerRequiredEdges.add(edge.id);
        pushAlert(
          'DIVIDER_REQUIRED',
          'INFO',
          false,
          edge.id,
          `Band I / Band II segregation divider enabled on '${edge.id}'`,
        );
      } else {
        pushAlert(
          'TRAY_DIVIDER_MISSING',
          'ERROR',
          true,
          edge.id,
          `Carrier '${edge.id}' carries both LV_POWER and SELV_ELV without divider support`,
        );
      }
    }
  }

  // S4.2 & S4.3: Emit two-branch ABANDONED_IN_PLACE disposition alerts and PASS_THROUGH transit markers
  const passThroughMarkers: PassThroughMarker[] = [];
  for (const run of cableRunClaims) {
    const route = routeByRunId.get(run.run_id);
    if (route === undefined) continue;

    for (const edgeId of new Set(route)) {
      const edge = edgeById.get(edgeId)!;
      if (run.cancellation_status === 'ABANDONED_IN_PLACE') {
        const effPull = resolveAbandonedRunPullStatus(run, edge);
        if (effPull === 'PLANNED') {
          pushAlert(
            'ABANDONED_CONDUCTOR_PURGED',
            'INFO',
            false,
            `${run.run_id}:${edge.id}`,
            `Abandoned run '${run.run_id}' on PLANNED carrier '${edge.id}' purged from pull-list, fill, and Cg`,
          );
        } else {
          pushAlert(
            'ABANDONED_CONDUCTOR_RETAINED_IN_FILL',
            'WARN',
            false,
            `${run.run_id}:${edge.id}`,
            `Abandoned run '${run.run_id}' on ${effPull} carrier '${edge.id}' retained in fill (DEAD_ISOLATE_BOTH_ENDS) and excluded from Cg`,
          );
        }
      }

      if (
        edge.kind === 'RISER' &&
        edge.passThroughFloorIds.length > 0 &&
        run.cancellation_status === 'ACTIVE'
      ) {
        const tags = run.conductors.map((c) => c.tag_code);
        for (const ptFloorId of edge.passThroughFloorIds) {
          passThroughMarkers.push({
            runId: run.run_id,
            claimId: run.claim_id,
            riserId: edge.riserId ?? edge.id,
            floorId: ptFloorId,
            transit: true,
            tagCodes: tags,
          });
        }
      }
    }
  }

  // S6..S10: Monotonic CSA_UPSIZE & Conduit Packing Convergence Loop (max 4 iterations)
  const declaredRunCsa = new Map<string, CsaX10>();
  const effectiveRunCsa = new Map<string, CsaX10>();
  for (const run of cableRunClaims) {
    let baseCsa: CsaX10 = run.conductors[0]!.csa_x10;
    for (const cond of run.conductors) {
      if (cond.role !== 'CPC_EARTH' && cond.csa_x10 > baseCsa) {
        baseCsa = cond.csa_x10;
      }
    }
    declaredRunCsa.set(run.run_id, baseCsa);
    effectiveRunCsa.set(run.run_id, baseCsa);
  }

  interface EdgeSizingOutcome {
    readonly effectiveDiameterMm: ConduitDiameterMm | null;
    readonly effectiveParallelCount: number;
    readonly diameterUpsized: boolean;
    readonly parallelAdded: boolean;
    readonly fillExceeded: boolean;
    readonly trayOverflow: boolean;
    readonly trayUnderutilized: boolean;
    readonly emptySpur: boolean;
    readonly maxFillBps: number;
    readonly fillLimitBps: number;
    readonly slots: readonly ConduitSlotSummary[];
    readonly wireSlotMap: ReadonlyMap<number, number>;
    readonly slotByRunId: ReadonlyMap<string, number>;
    readonly slotLoadedCircuits: readonly number[];
  }

  let finalEdgeOutcomes = new Map<string, EdgeSizingOutcome>();
  const finalExplainCards = new Map<string, ExplainCalculationCard>();
  const finalCircuitAlerts: SolverAlert[] = [];
  const upsizeHistoryByRunId = new Map<string, ExplainUpsizeHistoryEntry[]>();
  let converged = false;
  let csaIterations = 0;

  const evaluateClaimDcFeedWithExplain = (params: {
    readonly run: CableRunClaim;
    readonly rawLenMm: number;
    readonly vDc: 12 | 24 | 48;
    readonly totalCurrentMa: number;
    readonly feedPoints: number;
    readonly minCsa: CsaX10;
    readonly declCsa: CsaX10;
  }): { readonly pickedCsa: CsaX10 | null; readonly card: ExplainCalculationCard } => {
    const vOutMv = params.vDc * 1000;
    const feedCurrentMa =
      params.feedPoints > 1
        ? divCeilInt(params.totalCurrentMa, params.feedPoints)
        : params.totalCurrentMa;
    const computedLEngMm = lEngMm(params.rawLenMm, rules);
    const rawPicked = pickDcCsa(vOutMv, feedCurrentMa, computedLEngMm);
    const chosenCsa: CsaX10 | null =
      rawPicked === null
        ? null
        : rawPicked.csa >= params.minCsa
          ? rawPicked.csa
          : params.minCsa <= 40
            ? params.minCsa
            : rawPicked.csa;
    const evalCsa: CsaX10 = chosenCsa ?? 40;
    const dropMv = dropDcMv(evalCsa, feedCurrentMa, computedLEngMm);
    const hardLimitMv = limitMv(vOutMv, VD_LIMIT_BPS.DC_HARD);
    const targetLimitMv = limitMv(vOutMv, VD_LIMIT_BPS.DC_TARGET);
    const vdPass = dropMv <= hardLimitMv;
    const steps: ExplainStep[] = [
      {
        ordinal: 1,
        key: 'LENGTH_ENG',
        title_key: 'explain.step.length_eng',
        formula_tex: 'L_{\\text{eng,DC}}',
        formula_string: `${String(computedLEngMm)}`,
        inputs: [
          {
            name: 'l_raw_mm',
            q: { value: params.rawLenMm, unit: 'mm', scale: 1000 },
            source: 'PLAN',
            claim_id: params.run.claim_id,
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
        formula_tex: 'I_{\\text{feed}} = \\lceil I_{\\text{DC}} / N_{\\text{feed}} \\rceil',
        formula_string: `ceil(${String(params.totalCurrentMa)}/${String(params.feedPoints)})`,
        inputs: [
          {
            name: 'current_ma',
            q: { value: params.totalCurrentMa, unit: 'mA', scale: 1000 },
            source: 'PLAN',
          },
          {
            name: 'feed_points',
            q: { value: params.feedPoints, unit: 'count', scale: 1 },
            source: 'PLAN',
          },
        ],
        table_refs: [],
        result: { value: feedCurrentMa, unit: 'mA', scale: 1000 },
        verdict: 'INFO',
      },
      {
        ordinal: 3,
        key: 'VOLTAGE_DROP_DC',
        title_key: 'explain.step.voltage_drop_dc',
        formula_tex: '\\Delta V_{\\text{DC}}',
        formula_string: `${String(dropMv)}<=${String(hardLimitMv)}`,
        inputs: [
          {
            name: 'csa_x10',
            q: { value: evalCsa, unit: 'csa_x10', scale: 10 },
            source: 'DERIVED',
          },
          {
            name: 'drop_bps',
            q: { value: voltageDropBps(dropMv, vOutMv), unit: 'bps', scale: 10000 },
            source: 'DERIVED',
          },
        ],
        table_refs: [],
        result: { value: dropMv, unit: 'mV', scale: 1000 },
        limit: { value: hardLimitMv, unit: 'mV', scale: 1000 },
        verdict: vdPass ? 'PASS' : 'FAIL',
        ...(!vdPass ? { alert_key: 'VOLTAGE_DROP_DC_EXCEEDED' } : {}),
      },
    ];
    const allInputs = steps.flatMap((s) => s.inputs);
    const overall: 'PASS' | 'WARN' | 'FAIL' = !vdPass
      ? 'FAIL'
      : dropMv > targetLimitMv
        ? 'WARN'
        : 'PASS';
    const card: ExplainCalculationCard = {
      schema_version: 1,
      card_id: computeExplainCardId(solveId, 'LED_STRIP_ZONE', params.run.run_id),
      project_id: input.projectId,
      solve_id: solveId,
      rules_version_id: input.rulesVersionId,
      module_version: MODULE_VERSION,
      module_hash: CY_BS7671_MODULE_HASH,
      subject: {
        kind: 'LED_STRIP_ZONE',
        id: params.run.run_id,
        label: params.run.run_id,
      },
      input_snapshot_hash: computeSnapshotPayloadHash(allInputs),
      steps,
      overall,
      declared_csa_x10: params.declCsa,
      effective_csa_x10: evalCsa,
    };
    return { pickedCsa: vdPass ? evalCsa : null, card };
  };

  for (let iter = 1; iter <= 4; iter += 1) {
    csaIterations = iter;
    const iterOutcomes = new Map<string, EdgeSizingOutcome>();

    // S6: Pack wires on every carrier edge using current effectiveRunCsa
    for (const edge of internalEdges) {
      const packCandidates: WirePackCandidate[] = [];
      let wCounter = 0;

      for (const run of cableRunClaims) {
        const route = routeByRunId.get(run.run_id);
        if (route === undefined || !route.includes(edge.id)) continue;

        const isAbandoned = run.cancellation_status === 'ABANDONED_IN_PLACE';
        const isPurged =
          isAbandoned && resolveAbandonedRunPullStatus(run, edge) === 'PLANNED';
        if (isPurged) continue; // Excluded from mechanical fill and thermal Cg

        const runLiveCsa = effectiveRunCsa.get(run.run_id)!;
        const inThermalCg =
          !isAbandoned && run.cable_class === 'LV_POWER' && run.design_current_ma > 0;

        for (const cond of run.conductors) {
          const effCsa = effectiveConductorCsa(cond.role, cond.csa_x10, runLiveCsa);
          const wg = wireGeomForCsa(effCsa);
          packCandidates.push({
            wireIndex: wCounter,
            runId: run.run_id,
            claimId: run.claim_id,
            dbWayId: cond.db_way_id,
            cableClass: run.cable_class,
            tagCode: cond.tag_code,
            csaX10: effCsa,
            areaE4Mm2: wg.area_e4mm2,
            cableFactor: wg.cable_factor,
            inThermalCg,
          });
          wCounter += 1;
        }
      }

      if (edge.kind === 'CONDUIT' || edge.kind === 'DROP') {
        const baseDiam = edge.declaredDiameterMm ?? 20;
        const basePar = edge.declaredParallelCount;
        const mat = edge.material ?? 'FLEX_CORRUGATED';

        if (edge.kind === 'DROP' && packCandidates.length === 0) {
          iterOutcomes.set(edge.id, {
            effectiveDiameterMm: baseDiam,
            effectiveParallelCount: basePar,
            diameterUpsized: false,
            parallelAdded: false,
            fillExceeded: false,
            trayOverflow: false,
            trayUnderutilized: false,
            emptySpur: true,
            maxFillBps: 0,
            fillLimitBps: conduitFillLimitBps(edge.lengthMm, edge.bends90Count),
            slots: [
              {
                slotIndex: 0,
                cableClass: null,
                fillBps: 0,
                cableFactorSum: 0,
                loadedCircuitsCount: 0,
                wireCount: 0,
              },
            ],
            wireSlotMap: new Map(),
            slotByRunId: new Map(),
            slotLoadedCircuits: [0],
          });
          continue;
        }

        let chosenDiam = baseDiam;
        let chosenPar = basePar;
        let chosenAttempt = attemptPackConduit(
          packCandidates,
          baseDiam,
          basePar,
          mat,
          edge.lengthMm,
          edge.bends90Count,
        );

        if (!chosenAttempt.ok && !edge.diameterLocked) {
          // Option A: step up diameter 16 -> 20 -> 25 -> 32
          const startIdx = CONDUIT_DIAMETER_LADDER.indexOf(baseDiam);
          for (let dIdx = startIdx + 1; dIdx < CONDUIT_DIAMETER_LADDER.length; dIdx += 1) {
            const candDiam = CONDUIT_DIAMETER_LADDER[dIdx]!;
            const att = attemptPackConduit(
              packCandidates,
              candDiam,
              basePar,
              mat,
              edge.lengthMm,
              edge.bends90Count,
            );
            chosenDiam = candDiam;
            chosenAttempt = att;
            if (att.ok) break;
          }
          // Option B: if D32 still insufficient, add parallel tubes up to 4
          if (!chosenAttempt.ok) {
            for (let p = basePar + 1; p <= 4; p += 1) {
              const att = attemptPackConduit(
                packCandidates,
                32,
                p,
                mat,
                edge.lengthMm,
                edge.bends90Count,
              );
              chosenDiam = 32;
              chosenPar = p;
              chosenAttempt = att;
              if (att.ok) break;
            }
          }
        }

        const wireSlotMap = new Map<number, number>();
        const slotByRunId = new Map<string, number>();
        const slotSummaries: ConduitSlotSummary[] = [];
        const slotLoadedCircuits: number[] = [];

        for (const sl of chosenAttempt.slots) {
          const loadedSet = new Set<string>();
          for (const w of sl.wires) {
            wireSlotMap.set(w.wireIndex, sl.slotIndex);
            slotByRunId.set(w.runId, sl.slotIndex);
            if (w.inThermalCg) {
              loadedSet.add(w.dbWayId ?? `RUN:${w.runId}`);
            }
          }
          slotLoadedCircuits.push(loadedSet.size);
          slotSummaries.push({
            slotIndex: sl.slotIndex,
            cableClass: sl.cableClass,
            fillBps: sl.fillBps,
            cableFactorSum: sl.cableFactorSum,
            loadedCircuitsCount: loadedSet.size,
            wireCount: sl.wires.length,
          });
        }

        iterOutcomes.set(edge.id, {
          effectiveDiameterMm: chosenDiam,
          effectiveParallelCount: chosenPar,
          diameterUpsized: chosenAttempt.ok && chosenDiam > baseDiam,
          parallelAdded: chosenAttempt.ok && chosenPar > basePar,
          fillExceeded: !chosenAttempt.ok,
          trayOverflow: false,
          trayUnderutilized: false,
          emptySpur: false,
          maxFillBps: chosenAttempt.maxFillBps,
          fillLimitBps: chosenAttempt.fillLimitBps,
          slots: slotSummaries,
          wireSlotMap,
          slotByRunId,
          slotLoadedCircuits,
        });
      } else if (edge.kind === 'TRAY' || edge.kind === 'TRUNKING') {
        const ca =
          edge.containmentAssemblyCode !== null
            ? assemblyByCode.get(edge.containmentAssemblyCode)
            : undefined;
        const widthMm = ca?.width_mm ?? 200;
        const heightMm = ca?.height_mm ?? 60;
        const trayLimit = ca?.max_fill_bps ?? thresholds.trayFillLimitBps;
        const crossSectionE4 = BigInt(widthMm) * BigInt(heightMm) * 10000n;
        const isDivided = dividerRequiredEdges.has(edge.id);

        if (isDivided) {
          const halfCrossSectionE4 = crossSectionE4 / 2n;
          let lvAreaE4 = 0n;
          let elvAreaE4 = 0n;
          let lvWireCount = 0;
          let elvWireCount = 0;
          const loadedSet = new Set<string>();
          const wireSlotMap = new Map<number, number>();
          const slotByRunId = new Map<string, number>();

          for (const w of packCandidates) {
            if (w.cableClass === 'LV_POWER') {
              lvAreaE4 += BigInt(w.areaE4Mm2);
              lvWireCount += 1;
              wireSlotMap.set(w.wireIndex, 0);
              slotByRunId.set(w.runId, 0);
              if (w.inThermalCg) {
                loadedSet.add(w.dbWayId ?? `RUN:${w.runId}`);
              }
            } else {
              elvAreaE4 += BigInt(w.areaE4Mm2);
              elvWireCount += 1;
              wireSlotMap.set(w.wireIndex, 1);
              slotByRunId.set(w.runId, 1);
            }
          }

          const lvFillBps = Number((lvAreaE4 * 10000n) / halfCrossSectionE4);
          const elvFillBps = Number((elvAreaE4 * 10000n) / halfCrossSectionE4);
          const fBps = Math.max(lvFillBps, elvFillBps);
          const overflow = fBps > trayLimit;
          const totalFillBps = Number(((lvAreaE4 + elvAreaE4) * 10000n) / crossSectionE4);
          const underutilized =
            !overflow &&
            edge.isMainRun &&
            !edge.frozen &&
            totalFillBps < thresholds.trayUnderutilizedBps;

          iterOutcomes.set(edge.id, {
            effectiveDiameterMm: null,
            effectiveParallelCount: 1,
            diameterUpsized: false,
            parallelAdded: false,
            fillExceeded: false,
            trayOverflow: overflow,
            trayUnderutilized: underutilized,
            emptySpur: false,
            maxFillBps: fBps,
            fillLimitBps: trayLimit,
            slots: [
              {
                slotIndex: 0,
                cableClass: 'LV_POWER',
                fillBps: lvFillBps,
                cableFactorSum: 0,
                loadedCircuitsCount: loadedSet.size,
                wireCount: lvWireCount,
              },
              {
                slotIndex: 1,
                cableClass: 'SELV_ELV',
                fillBps: elvFillBps,
                cableFactorSum: 0,
                loadedCircuitsCount: 0,
                wireCount: elvWireCount,
              },
            ],
            wireSlotMap,
            slotByRunId,
            slotLoadedCircuits: [loadedSet.size, 0],
          });
        } else {
          let sumAreaE4 = 0n;
          const loadedSet = new Set<string>();
          const wireSlotMap = new Map<number, number>();
          const slotByRunId = new Map<string, number>();
          for (const w of packCandidates) {
            sumAreaE4 += BigInt(w.areaE4Mm2);
            wireSlotMap.set(w.wireIndex, 0);
            slotByRunId.set(w.runId, 0);
            if (w.inThermalCg) {
              loadedSet.add(w.dbWayId ?? `RUN:${w.runId}`);
            }
          }
          const fBps = Number((sumAreaE4 * 10000n) / crossSectionE4);
          const overflow = fBps > trayLimit;
          const underutilized =
            !overflow &&
            edge.isMainRun &&
            !edge.frozen &&
            fBps < thresholds.trayUnderutilizedBps;

          iterOutcomes.set(edge.id, {
            effectiveDiameterMm: null,
            effectiveParallelCount: 1,
            diameterUpsized: false,
            parallelAdded: false,
            fillExceeded: false,
            trayOverflow: overflow,
            trayUnderutilized: underutilized,
            emptySpur: false,
            maxFillBps: fBps,
            fillLimitBps: trayLimit,
            slots: [
              {
                slotIndex: 0,
                cableClass: null,
                fillBps: fBps,
                cableFactorSum: 0,
                loadedCircuitsCount: loadedSet.size,
                wireCount: packCandidates.length,
              },
            ],
            wireSlotMap,
            slotByRunId,
            slotLoadedCircuits: [loadedSet.size],
          });
        }
      } else {
        // RISER (supports CONDUIT, SLEEVE, and TRAY mechanical fill verification in S6)
        let sumAreaE4 = 0n;
        const loadedSet = new Set<string>();
        const wireSlotMap = new Map<number, number>();
        const slotByRunId = new Map<string, number>();
        for (const w of packCandidates) {
          sumAreaE4 += BigInt(w.areaE4Mm2);
          wireSlotMap.set(w.wireIndex, 0);
          slotByRunId.set(w.runId, 0);
          if (w.inThermalCg) {
            loadedSet.add(w.dbWayId ?? `RUN:${w.runId}`);
          }
        }

        const ca =
          edge.containmentAssemblyCode !== null
            ? assemblyByCode.get(edge.containmentAssemblyCode)
            : undefined;
        const linkedRiserSleeve =
          edge.riserSleeveDiameterMm ??
          openingClaims.find(
            (oc) =>
              oc.kind === 'RISER_SLEEVE' &&
              (oc.linked_node_id === edge.fromNodeId || oc.linked_node_id === edge.toNodeId),
          )?.diameter_mm ??
          sortedCarrierOpenings.find(
            (co) =>
              co.linkedEdgeId === edge.id ||
              co.nodeId === edge.fromNodeId ||
              co.nodeId === edge.toNodeId,
          )?.diameterMm ??
          null;

        let fBps = 0;
        let fillLimit = edge.riserMaxFillBps ?? 4500;
        let fillExceeded = false;
        let trayOverflow = false;

        if (
          edge.riserCarrierKind === 'TRAY' ||
          ca !== undefined ||
          (edge.riserWidthMm !== null &&
            edge.riserWidthMm !== undefined &&
            edge.riserHeightMm !== null &&
            edge.riserHeightMm !== undefined)
        ) {
          const wMm = edge.riserWidthMm ?? ca?.width_mm ?? 200;
          const hMm = edge.riserHeightMm ?? ca?.height_mm ?? 60;
          fillLimit = edge.riserMaxFillBps ?? ca?.max_fill_bps ?? thresholds.trayFillLimitBps;
          const crossE4 = BigInt(wMm) * BigInt(hMm) * 10000n * BigInt(edge.declaredParallelCount);
          fBps = Number((sumAreaE4 * 10000n) / crossE4);
          trayOverflow = fBps > fillLimit;
        } else if (edge.riserCarrierKind === 'CONDUIT' && edge.declaredDiameterMm !== null) {
          const geom = conduitGeomForDiameter(edge.declaredDiameterMm);
          const mat = edge.material ?? 'RIGID_PVC';
          const innerE4 = BigInt(geom.inner_area_e4mm2[mat]) * BigInt(edge.declaredParallelCount);
          fillLimit = edge.riserMaxFillBps ?? conduitFillLimitBps(edge.lengthMm, 0);
          fBps = Number((sumAreaE4 * 10000n) / innerE4);
          fillExceeded = fBps > fillLimit;
        } else if (linkedRiserSleeve !== null && linkedRiserSleeve > 0) {
          const innerE4 =
            BigInt(areaE4Mm2(linkedRiserSleeve * 100)) * BigInt(edge.declaredParallelCount);
          fillLimit = edge.riserMaxFillBps ?? conduitFillLimitBps(edge.lengthMm, 0);
          fBps = Number((sumAreaE4 * 10000n) / innerE4);
          fillExceeded = fBps > fillLimit;
        }

        iterOutcomes.set(edge.id, {
          effectiveDiameterMm: edge.declaredDiameterMm,
          effectiveParallelCount: edge.declaredParallelCount,
          diameterUpsized: false,
          parallelAdded: false,
          fillExceeded,
          trayOverflow,
          trayUnderutilized: false,
          emptySpur: false,
          maxFillBps: fBps,
          fillLimitBps: fillLimit,
          slots: [
            {
              slotIndex: 0,
              cableClass: edge.fixedCarrierClass,
              fillBps: fBps,
              cableFactorSum: 0,
              loadedCircuitsCount: loadedSet.size,
              wireCount: packCandidates.length,
            },
          ],
          wireSlotMap,
          slotByRunId,
          slotLoadedCircuits: [loadedSet.size],
        });
      }
    }

    // S8..S10: Check Cg, Ca, Iz, and Voltage Drop across active runs (monotonic CSA growth)
    let anyCsaChangedThisIter = false;

    for (const run of cableRunClaims) {
      if (run.cancellation_status !== 'ACTIVE') continue;
      const route = routeByRunId.get(run.run_id);
      if (route === undefined) continue;

      let carrierLenMm = 0;
      let touchCeilingBlue = run.layer_hint === 'CEILING_BLUE';
      let allTrayOrTrunking = route.length > 0;
      let worstCarrierKind: CgCarrierKind = 'ENCLOSED';
      let worstNLoaded = 1;
      let minCgBps: Bps10k | null = 10000;

      for (const edgeId of route) {
        const edge = edgeById.get(edgeId)!;
        const outcome = iterOutcomes.get(edgeId)!;
        carrierLenMm += edge.lengthMm;

        if (edge.layer === 'CEILING_BLUE') {
          touchCeilingBlue = true;
        }
        const isTrayLike = edge.kind === 'TRAY' || edge.kind === 'TRUNKING';
        if (!isTrayLike) {
          allTrayOrTrunking = false;
        }
        const cKind: CgCarrierKind = isTrayLike ? 'TRAY_TOUCHING' : 'ENCLOSED';

        const runSlotIdx = outcome.slotByRunId.get(run.run_id) ?? 0;
        const slotLoaded = outcome.slots[runSlotIdx]?.loadedCircuitsCount ?? 1;
        const runNLoaded = slotLoaded > 1 ? slotLoaded : 1;
        if (cKind === 'ENCLOSED' && runNLoaded > 20) {
          minCgBps = null;
          worstCarrierKind = 'ENCLOSED';
          worstNLoaded = runNLoaded;
        } else if (minCgBps !== null) {
          const candCg = cgFor(cKind, runNLoaded);
          if (candCg === null) {
            minCgBps = null;
            worstCarrierKind = cKind;
            worstNLoaded = runNLoaded;
          } else if (candCg < minCgBps || (candCg === minCgBps && runNLoaded > worstNLoaded)) {
            minCgBps = candCg;
            worstCarrierKind = cKind;
            worstNLoaded = runNLoaded;
          }
        }
      }

      const rawLenMm =
        carrierLenMm +
        tailLengthForEndMm(run.end_kinds.from, rules) +
        tailLengthForEndMm(run.end_kinds.to, rules) +
        run.external_tail_mm;

      const curCsa = effectiveRunCsa.get(run.run_id)!;
      const declCsa = declaredRunCsa.get(run.run_id)!;

      if (
        run.cable_class === 'LV_POWER' &&
        (run.topology === 'RADIAL' || run.topology === 'RING_FINAL')
      ) {
        const thermalZone: CyprusThermalZone = touchCeilingBlue ? 'CEILING_BLUE' : 'FLOOR_RED';
        const refMethod: RefMethod =
          run.ref_method_hint ?? (allTrayOrTrunking ? 'E' : 'B');
        const acLoadKind: 'LIGHTING' | 'POWER' =
          run.load_kind === 'LIGHTING' ? 'LIGHTING' : 'POWER';

        const evalRes = evaluateAcCircuitWithExplain({
          project_id: input.projectId,
          solve_id: solveId,
          rules_version_id: input.rulesVersionId,
          subject_id: run.run_id,
          subject_label: run.run_id,
          claim_id: run.claim_id,
          l_raw_mm: rawLenMm,
          design_current_ma: run.design_current_ma,
          protective_rating_a: run.protective_rating_a,
          declared_csa_x10: declCsa,
          min_effective_csa_x10: curCsa,
          upsize_history_seed: upsizeHistoryByRunId.get(run.run_id),
          ref_method: refMethod,
          thermal_zone: thermalZone,
          carrier_kind: worstCarrierKind,
          loaded_circuits_in_carrier: worstNLoaded,
          load_kind: acLoadKind,
          topology: run.topology,
          auto_upsize: true,
          length_config: rules,
        });

        const nextCsa = evalRes.effective_csa_x10 >= curCsa ? evalRes.effective_csa_x10 : curCsa;
        if (evalRes.upsize_history.length > 0) {
          upsizeHistoryByRunId.set(run.run_id, [...evalRes.upsize_history]);
        }
        if (nextCsa > curCsa) {
          effectiveRunCsa.set(run.run_id, nextCsa);
          anyCsaChangedThisIter = true;
        }
      } else if (run.dc !== null || run.topology === 'DC_FEED') {
        const zoneSpec =
          run.dc !== null
            ? sortedLedZones.find((z) => z.id === run.dc!.strip_zone_id)
            : undefined;

        if (zoneSpec !== undefined && zoneSpec.wattsPerMeterX10 !== undefined) {
          const feedPts = run.dc?.feed_points ?? zoneSpec.feedPointsCount;
          const dcEval = evaluateDcLedZoneWithExplain({
            project_id: input.projectId,
            solve_id: solveId,
            rules_version_id: input.rulesVersionId,
            subject_id: run.run_id,
            subject_label: run.run_id,
            strip_length_mm: zoneSpec.lengthMm,
            watts_per_meter_x10: zoneSpec.wattsPerMeterX10,
            voltage_dc: run.dc?.voltage_dc ?? zoneSpec.voltageDc,
            feed_points: feedPts,
            l_raw_mm: rawLenMm,
            headroom_bps: rules.headroom_bps,
            length_config: rules,
          });
          if (dcEval.picked_csa !== null && dcEval.picked_csa.csa > curCsa) {
            effectiveRunCsa.set(run.run_id, dcEval.picked_csa.csa);
            anyCsaChangedThisIter = true;
          }
        } else if (zoneSpec !== undefined && zoneSpec.powerMw !== undefined) {
          const vDc = run.dc?.voltage_dc ?? zoneSpec.voltageDc;
          const feedPts = run.dc?.feed_points ?? zoneSpec.feedPointsCount;
          const totalMa = computeLedStripCurrentMa(zoneSpec.powerMw, vDc * 1000);
          const dcClaimEval = evaluateClaimDcFeedWithExplain({
            run,
            rawLenMm,
            vDc,
            totalCurrentMa: totalMa,
            feedPoints: feedPts,
            minCsa: curCsa,
            declCsa,
          });
          if (dcClaimEval.pickedCsa !== null && dcClaimEval.pickedCsa > curCsa) {
            effectiveRunCsa.set(run.run_id, dcClaimEval.pickedCsa);
            anyCsaChangedThisIter = true;
          }
        } else if (run.dc !== null && run.dc.current_ma > 0) {
          const dcClaimEval = evaluateClaimDcFeedWithExplain({
            run,
            rawLenMm,
            vDc: run.dc.voltage_dc,
            totalCurrentMa: run.dc.current_ma,
            feedPoints: run.dc.feed_points,
            minCsa: curCsa,
            declCsa,
          });
          if (dcClaimEval.pickedCsa !== null && dcClaimEval.pickedCsa > curCsa) {
            effectiveRunCsa.set(run.run_id, dcClaimEval.pickedCsa);
            anyCsaChangedThisIter = true;
          }
        }
      }
    }

    finalEdgeOutcomes = iterOutcomes;

    if (!anyCsaChangedThisIter) {
      converged = true;
      break;
    }
  }

  // Re-evaluate final ExplainCalculationCard & circuit alerts strictly on converged effectiveRunCsa and final slot nLoaded (RT-S1-017, RT-S1-031b)
  for (const run of cableRunClaims) {
    if (run.cancellation_status !== 'ACTIVE') continue;
    const route = routeByRunId.get(run.run_id);
    if (route === undefined) continue;

    let carrierLenMm = 0;
    let touchCeilingBlue = run.layer_hint === 'CEILING_BLUE';
    let allTrayOrTrunking = route.length > 0;
    let worstCarrierKind: CgCarrierKind = 'ENCLOSED';
    let worstNLoaded = 1;
    let minCgBps: Bps10k | null = 10000;

    for (const edgeId of route) {
      const edge = edgeById.get(edgeId)!;
      const outcome = finalEdgeOutcomes.get(edgeId)!;
      carrierLenMm += edge.lengthMm;

      if (edge.layer === 'CEILING_BLUE') {
        touchCeilingBlue = true;
      }
      const isTrayLike = edge.kind === 'TRAY' || edge.kind === 'TRUNKING';
      if (!isTrayLike) {
        allTrayOrTrunking = false;
      }
      const cKind: CgCarrierKind = isTrayLike ? 'TRAY_TOUCHING' : 'ENCLOSED';

      const runSlotIdx = outcome.slotByRunId.get(run.run_id) ?? 0;
      const slotLoaded = outcome.slots[runSlotIdx]?.loadedCircuitsCount ?? 1;
      const runNLoaded = slotLoaded > 1 ? slotLoaded : 1;
      if (cKind === 'ENCLOSED' && runNLoaded > 20) {
        minCgBps = null;
        worstCarrierKind = 'ENCLOSED';
        worstNLoaded = runNLoaded;
      } else if (minCgBps !== null) {
        const candCg = cgFor(cKind, runNLoaded);
        if (candCg === null) {
          minCgBps = null;
          worstCarrierKind = cKind;
          worstNLoaded = runNLoaded;
        } else if (candCg < minCgBps || (candCg === minCgBps && runNLoaded > worstNLoaded)) {
          minCgBps = candCg;
          worstCarrierKind = cKind;
          worstNLoaded = runNLoaded;
        }
      }
    }

    const rawLenMm =
      carrierLenMm +
      tailLengthForEndMm(run.end_kinds.from, rules) +
      tailLengthForEndMm(run.end_kinds.to, rules) +
      run.external_tail_mm;

    const convergedCsa = effectiveRunCsa.get(run.run_id)!;
    const declCsa = declaredRunCsa.get(run.run_id)!;

    if (
      run.cable_class === 'LV_POWER' &&
      (run.topology === 'RADIAL' || run.topology === 'RING_FINAL')
    ) {
      const thermalZone: CyprusThermalZone = touchCeilingBlue ? 'CEILING_BLUE' : 'FLOOR_RED';
      const refMethod: RefMethod = run.ref_method_hint ?? (allTrayOrTrunking ? 'E' : 'B');
      const acLoadKind: 'LIGHTING' | 'POWER' =
        run.load_kind === 'LIGHTING' ? 'LIGHTING' : 'POWER';

      const evalRes = evaluateAcCircuitWithExplain({
        project_id: input.projectId,
        solve_id: solveId,
        rules_version_id: input.rulesVersionId,
        subject_id: run.run_id,
        subject_label: run.run_id,
        claim_id: run.claim_id,
        l_raw_mm: rawLenMm,
        design_current_ma: run.design_current_ma,
        protective_rating_a: run.protective_rating_a,
        declared_csa_x10: declCsa,
        min_effective_csa_x10: convergedCsa,
        upsize_history_seed: upsizeHistoryByRunId.get(run.run_id),
        ref_method: refMethod,
        thermal_zone: thermalZone,
        carrier_kind: worstCarrierKind,
        loaded_circuits_in_carrier: worstNLoaded,
        load_kind: acLoadKind,
        topology: run.topology,
        auto_upsize: false,
        length_config: rules,
      });

      finalExplainCards.set(run.run_id, evalRes.card);

      if (convergedCsa > declCsa) {
        finalCircuitAlerts.push({
          alert_key: 'CSA_UPSIZED',
          severity: 'INFO',
          blocking: false,
          subject_id: run.run_id,
          detail: `Circuit '${run.run_id}' upsized from ${String(declCsa / 10)} to ${String(convergedCsa / 10)} mm2`,
        });
      }
      for (const al of evalRes.alerts) {
        if (al === 'CG_OUT_OF_TABLE') {
          finalCircuitAlerts.push({
            alert_key: 'CG_OUT_OF_TABLE',
            severity: 'ERROR',
            blocking: true,
            subject_id: run.run_id,
            detail: `Circuit '${run.run_id}' carrier grouping n=${String(worstNLoaded)} exceeds Cg table limit 20`,
          });
        } else if (al === 'CG_DERATING_FAIL') {
          finalCircuitAlerts.push({
            alert_key: 'CG_DERATING_FAIL',
            severity: 'ERROR',
            blocking: true,
            subject_id: run.run_id,
            detail: `Circuit '${run.run_id}' Iz=${String(evalRes.iz_ma)} mA < required ${String(evalRes.required_iz_ma)} mA even at max CSA`,
          });
        } else if (al === 'VOLTAGE_DROP_EXCEEDED') {
          finalCircuitAlerts.push({
            alert_key: 'VOLTAGE_DROP_EXCEEDED',
            severity: 'ERROR',
            blocking: true,
            subject_id: run.run_id,
            detail: `Circuit '${run.run_id}' AC voltage drop ${String(evalRes.drop_mv)} mV exceeds limit ${String(evalRes.limit_mv)} mV`,
          });
        }
      }
    } else if (run.dc !== null || run.topology === 'DC_FEED') {
      const zoneSpec =
        run.dc !== null
          ? sortedLedZones.find((z) => z.id === run.dc!.strip_zone_id)
          : undefined;

      if (zoneSpec !== undefined && zoneSpec.wattsPerMeterX10 !== undefined) {
        const feedPts = run.dc?.feed_points ?? zoneSpec.feedPointsCount;
        const dcEval = evaluateDcLedZoneWithExplain({
          project_id: input.projectId,
          solve_id: solveId,
          rules_version_id: input.rulesVersionId,
          subject_id: run.run_id,
          subject_label: run.run_id,
          strip_length_mm: zoneSpec.lengthMm,
          watts_per_meter_x10: zoneSpec.wattsPerMeterX10,
          voltage_dc: run.dc?.voltage_dc ?? zoneSpec.voltageDc,
          feed_points: feedPts,
          l_raw_mm: rawLenMm,
          headroom_bps: rules.headroom_bps,
          length_config: rules,
        });
        const cardWithCsa: ExplainCalculationCard = {
          ...dcEval.card,
          declared_csa_x10: declCsa,
          effective_csa_x10: convergedCsa,
        };
        finalExplainCards.set(run.run_id, cardWithCsa);
        if (dcEval.picked_csa === null) {
          finalCircuitAlerts.push({
            alert_key: 'VOLTAGE_DROP_DC_EXCEEDED',
            severity: 'ERROR',
            blocking: true,
            subject_id: run.run_id,
            detail: `DC LED run '${run.run_id}' exceeds 400 bps hard DC voltage drop limit at 4.0 mm2`,
          });
        } else if (convergedCsa > declCsa) {
          finalCircuitAlerts.push({
            alert_key: 'CSA_UPSIZED',
            severity: 'INFO',
            blocking: false,
            subject_id: run.run_id,
            detail: `DC LED run '${run.run_id}' upsized to CSA_x10=${String(convergedCsa)}`,
          });
        }
      } else if (
        (zoneSpec !== undefined && zoneSpec.powerMw !== undefined) ||
        (run.dc !== null && run.dc.current_ma > 0)
      ) {
        const vDc = run.dc?.voltage_dc ?? zoneSpec!.voltageDc;
        const feedPts = run.dc?.feed_points ?? zoneSpec!.feedPointsCount;
        const totalMa =
          zoneSpec?.powerMw !== undefined
            ? computeLedStripCurrentMa(zoneSpec.powerMw, vDc * 1000)
            : run.dc!.current_ma;
        const dcClaimEval = evaluateClaimDcFeedWithExplain({
          run,
          rawLenMm,
          vDc,
          totalCurrentMa: totalMa,
          feedPoints: feedPts,
          minCsa: convergedCsa,
          declCsa,
        });
        finalExplainCards.set(run.run_id, dcClaimEval.card);
        if (dcClaimEval.pickedCsa === null) {
          finalCircuitAlerts.push({
            alert_key: 'VOLTAGE_DROP_DC_EXCEEDED',
            severity: 'ERROR',
            blocking: true,
            subject_id: run.run_id,
            detail: `DC LED run '${run.run_id}' exceeds 400 bps hard DC voltage drop limit at 4.0 mm2`,
          });
        } else if (convergedCsa > declCsa) {
          finalCircuitAlerts.push({
            alert_key: 'CSA_UPSIZED',
            severity: 'INFO',
            blocking: false,
            subject_id: run.run_id,
            detail: `DC LED run '${run.run_id}' upsized to CSA_x10=${String(convergedCsa)}`,
          });
        }
      } else {
        finalCircuitAlerts.push({
          alert_key: 'LED_STRIP_ZONE_MISSING',
          severity: 'ERROR',
          blocking: true,
          subject_id: run.run_id,
          detail: `DC LED run '${run.run_id}' lacks matching LedStripZoneSpec and positive dc.current_ma`,
        });
      }
    }
  }

  if (!converged) {
    pushAlert(
      'SOLVER_NOT_CONVERGED',
      'ERROR',
      true,
      input.projectId,
      'CSA_UPSIZE / conduit packing loop did not converge within 4 iterations',
    );
  }

  for (const ca of finalCircuitAlerts) {
    pushAlert(ca.alert_key, ca.severity, ca.blocking, ca.subject_id, ca.detail);
  }

  // Emit converged S6 & S7 carrier alerts
  const pullBoxAutoAddedEdges = new Set<string>();
  for (const edge of internalEdges) {
    const out = finalEdgeOutcomes.get(edge.id);
    if (out === undefined) continue;

    if (out.diameterUpsized) {
      pushAlert(
        'CONDUIT_DIAMETER_UPSIZED',
        'INFO',
        false,
        edge.id,
        `Conduit '${edge.id}' auto-upsized from D${String(edge.declaredDiameterMm)} to D${String(out.effectiveDiameterMm)}`,
      );
    }
    if (out.parallelAdded) {
      pushAlert(
        'CONDUIT_PARALLEL_ADDED',
        'INFO',
        false,
        edge.id,
        `Conduit '${edge.id}' parallel tubes increased from ${String(edge.declaredParallelCount)} to ${String(out.effectiveParallelCount)}`,
      );
    }
    if (out.fillExceeded) {
      pushAlert(
        'CONDUIT_FILL_EXCEEDED',
        'ERROR',
        true,
        edge.id,
        `Conduit '${edge.id}' fill ${String(out.maxFillBps)} bps exceeds limit ${String(out.fillLimitBps)} bps`,
      );
    }
    if (out.trayOverflow) {
      pushAlert(
        'TRAY_OVERFLOW',
        'ERROR',
        true,
        edge.id,
        `Carrier '${edge.id}' fill ${String(out.maxFillBps)} bps exceeds limit ${String(out.fillLimitBps)} bps`,
      );
    }
    if (out.trayUnderutilized) {
      pushAlert(
        'TRAY_UNDERUTILIZED',
        'WARN',
        false,
        edge.id,
        `Main carrier '${edge.id}' fill ${String(out.maxFillBps)} bps < threshold ${String(thresholds.trayUnderutilizedBps)} bps`,
      );
    }
    if (out.emptySpur) {
      pushAlert(
        'EMPTY_TRAY_SPUR',
        'WARN',
        false,
        edge.id,
        `Tray drop spur '${edge.id}' carries zero active cables`,
      );
    }

    // S7: Bends > 2 on run > longRunMm without pullBoxNodeId
    if (
      (edge.kind === 'CONDUIT' || edge.kind === 'DROP') &&
      edge.bends90Count > MAX_BENDS_90_WITHOUT_PULL_BOX &&
      edge.lengthMm > thresholds.longRunMm &&
      edge.pullBoxNodeId === null
    ) {
      pullBoxAutoAddedEdges.add(edge.id);
      pushAlert(
        'CONDUIT_MAX_BENDS_EXCEEDED',
        'WARN',
        false,
        edge.id,
        `Conduit '${edge.id}' has ${String(edge.bends90Count)} x 90-deg bends over ${String(edge.lengthMm)} mm`,
      );
      pushAlert(
        'PULL_BOX_REQUIRED',
        'WARN',
        false,
        edge.id,
        `Intermediate pull box auto-added to BOM for conduit '${edge.id}'`,
      );
    }
  }

  // Materialize ComputedWireItems & ComputedCarrierEdges (S4 + S6 converged state)
  const computedWires: ComputedWireItem[] = [];
  const activePullTagsByEdge = new Map<string, string[]>();

  for (const edge of internalEdges) {
    const out = finalEdgeOutcomes.get(edge.id)!;
    let wCounter = 0;
    const pullTags: string[] = [];

    for (const run of cableRunClaims) {
      const route = routeByRunId.get(run.run_id);
      if (route === undefined || !route.includes(edge.id)) continue;

      const isAbandoned = run.cancellation_status === 'ABANDONED_IN_PLACE';
      const isPurged =
        isAbandoned && resolveAbandonedRunPullStatus(run, edge) === 'PLANNED';
      const disposition: ConductorDisposition = !isAbandoned
        ? 'ACTIVE_CONDUCTOR'
        : isPurged
          ? 'PURGED_UNPULLED'
          : 'RETAINED_DEAD_ISOLATED';

      const declBaseCsa = declaredRunCsa.get(run.run_id)!;
      const effBaseCsa = effectiveRunCsa.get(run.run_id)!;

      for (const cond of run.conductors) {
        const declCondCsa = effectiveConductorCsa(cond.role, cond.csa_x10, declBaseCsa);
        const effCondCsa = effectiveConductorCsa(cond.role, cond.csa_x10, effBaseCsa);
        const slotIdx = isPurged ? 0 : (out.wireSlotMap.get(wCounter) ?? 0);
        if (!isPurged) {
          wCounter += 1;
        }
        const inPullList = disposition === 'ACTIVE_CONDUCTOR';
        if (inPullList) {
          pullTags.push(cond.tag_code);
        }

        computedWires.push({
          wireId: `${edge.id}:${run.run_id}:${cond.tag_code}`,
          runId: run.run_id,
          claimId: run.claim_id,
          edgeId: edge.id,
          slotIndex: slotIdx,
          tagCode: cond.tag_code,
          role: cond.role,
          bsColor: bsColorForRole(cond.role),
          declaredCsaX10: declCondCsa,
          effectiveCsaX10: effCondCsa,
          cableClass: run.cable_class,
          category: run.category,
          dbWayId: cond.db_way_id,
          disposition,
          inPullList,
          inMechanicalFill: disposition !== 'PURGED_UNPULLED',
          inThermalCg:
            disposition === 'ACTIVE_CONDUCTOR' &&
            run.cable_class === 'LV_POWER' &&
            run.design_current_ma > 0,
          deadIsolateBothEnds: disposition === 'RETAINED_DEAD_ISOLATED',
        });
      }
    }

    pullTags.sort(compareLex);
    activePullTagsByEdge.set(edge.id, pullTags);
  }

  computedWires.sort((a, b) => compareLex(a.wireId, b.wireId));

  const computedEdges: ComputedCarrierEdge[] = internalEdges.map((edge) => {
    const out = finalEdgeOutcomes.get(edge.id)!;
    return {
      edgeId: edge.id,
      kind: edge.kind,
      floorId: edge.floorId,
      fromNodeId: edge.fromNodeId,
      toNodeId: edge.toNodeId,
      lengthMm: edge.lengthMm,
      bends90Count: edge.bends90Count,
      layer: edge.layer,
      material: edge.material,
      declaredDiameterMm: edge.declaredDiameterMm,
      effectiveDiameterMm: out.effectiveDiameterMm,
      declaredParallelCount: edge.declaredParallelCount,
      effectiveParallelCount: out.effectiveParallelCount,
      pullStatus: edge.pullStatus,
      frozen: edge.frozen,
      dividerRequired: dividerRequiredEdges.has(edge.id),
      pullBoxAutoAdded: pullBoxAutoAddedEdges.has(edge.id),
      maxFillBps: out.maxFillBps,
      fillLimitBps: out.fillLimitBps,
      slots: out.slots,
      activePullTags: activePullTagsByEdge.get(edge.id) ?? [],
      passThroughFloorIds: edge.passThroughFloorIds,
    };
  });

  // Resolve DbCircuitClaim donor chains (DB_WAY + NODE_DONOR) before S12 and S14 (RT-S1-018)
  const knownBoardWayIds = new Set<string>();
  for (const b of sortedBoards) {
    for (const w of b.ways) {
      knownBoardWayIds.add(w.id);
    }
  }

  const dbClaimsByNodeId = new Map<string, DbCircuitClaim[]>();
  const registerDbClaimNode = (nodeId: string | null | undefined, claim: DbCircuitClaim): void => {
    if (nodeId === undefined || nodeId === null || nodeId.length === 0) return;
    const list = dbClaimsByNodeId.get(nodeId);
    if (list !== undefined) {
      if (!list.includes(claim)) list.push(claim);
    } else {
      dbClaimsByNodeId.set(nodeId, [claim]);
    }
  };
  for (const dc of dbCircuitClaims) {
    registerDbClaimNode(dc.owner_entity_id, dc);
    registerDbClaimNode(dc.load_id, dc);
    registerDbClaimNode(dc.local_isolator?.appliance_node_id, dc);
  }

  // S12: RCBO Anti-Borrowed Neutral Verification (01 §11.5 S12)
  const boardAnchorNodeIds = new Set<string>(sortedBoards.map((b) => b.nodeId ?? b.id));
  const waysByNodeId = new Map<string, Set<string>>();
  const recordWayAtNode = (nodeId: string, dbWayId: string | null): void => {
    if (dbWayId === null || boardAnchorNodeIds.has(nodeId)) return;
    let set = waysByNodeId.get(nodeId);
    if (set === undefined) {
      set = new Set<string>();
      waysByNodeId.set(nodeId, set);
    }
    set.add(dbWayId);
  };

  for (const run of cableRunClaims) {
    if (run.cancellation_status !== 'ACTIVE' || run.cable_class !== 'LV_POWER') continue;
    const runWayIds = new Set<string>();
    for (const cond of run.conductors) {
      if (cond.db_way_id !== null) {
        runWayIds.add(cond.db_way_id);
        recordWayAtNode(run.from_node_id, cond.db_way_id);
        recordWayAtNode(run.to_node_id, cond.db_way_id);
        for (const vId of run.via_node_ids) {
          recordWayAtNode(vId, cond.db_way_id);
        }
      }
    }
    if (runWayIds.size > 1) {
      pushAlert(
        'RCBO_NEUTRAL_CONFLICT',
        'ERROR',
        true,
        run.run_id,
        `Cable run '${run.run_id}' mixes conductors from multiple RCBO ways (${[...runWayIds].sort(compareLex).join(', ')})`,
      );
    }
  }

  const resolveDonorWayForClaim = (
    claim: DbCircuitClaim,
    visitedClaimIds: Set<string>,
    visitedNodeIds: Set<string>,
  ): string | null => {
    if (visitedClaimIds.has(claim.claim_id)) {
      return null; // Cycle detected
    }
    visitedClaimIds.add(claim.claim_id);

    if (claim.donor_kind === 'DB_WAY') {
      return claim.db_way_id;
    }

    // NODE_DONOR
    if (claim.db_way_id !== null) {
      return claim.db_way_id;
    }
    const donorNode = claim.donor_node_id;
    if (donorNode === null || visitedNodeIds.has(donorNode)) {
      return null;
    }
    visitedNodeIds.add(donorNode);

    const upstreamClaims = dbClaimsByNodeId.get(donorNode) ?? [];
    const resolvedCandidates = new Set<string>();
    for (const up of upstreamClaims) {
      if (up.claim_id === claim.claim_id) continue;
      const upWay = resolveDonorWayForClaim(
        up,
        new Set(visitedClaimIds),
        new Set(visitedNodeIds),
      );
      if (upWay !== null) {
        resolvedCandidates.add(upWay);
      }
    }
    if (resolvedCandidates.size === 1) {
      return [...resolvedCandidates][0]!;
    }
    if (resolvedCandidates.size > 1) {
      return null;
    }

    const routedWaysAtDonor = waysByNodeId.get(donorNode);
    if (routedWaysAtDonor !== undefined && routedWaysAtDonor.size === 1) {
      return [...routedWaysAtDonor][0]!;
    }
    return null;
  };

  const resolvedWayByDbClaimId = new Map<string, string>();
  for (const dc of dbCircuitClaims) {
    const resolvedWayId = resolveDonorWayForClaim(dc, new Set(), new Set());
    if (resolvedWayId === null || !knownBoardWayIds.has(resolvedWayId)) {
      pushAlert(
        'DB_DONOR_WAY_UNRESOLVED',
        'ERROR',
        true,
        dc.claim_id,
        `DbCircuitClaim '${dc.claim_id}' (${dc.donor_kind}) could not resolve to an existing distribution board way`,
      );
      continue;
    }
    resolvedWayByDbClaimId.set(dc.claim_id, resolvedWayId);
    if (nodeById.has(dc.owner_entity_id) || mergedBoxClaimByBoxId.has(dc.owner_entity_id)) {
      recordWayAtNode(dc.owner_entity_id, resolvedWayId);
    }
    if (nodeById.has(dc.load_id) || mergedBoxClaimByBoxId.has(dc.load_id)) {
      recordWayAtNode(dc.load_id, resolvedWayId);
    }
    if (dc.local_isolator !== null) {
      recordWayAtNode(dc.local_isolator.appliance_node_id, resolvedWayId);
    }
  }

  // S12.4: BLINDS_SHUTTERS owner entity donor mismatch across DbCircuitClaims
  const shutterWaysByOwner = new Map<string, Set<string>>();
  for (const dc of dbCircuitClaims) {
    const resolvedWay = resolvedWayByDbClaimId.get(dc.claim_id) ?? dc.db_way_id;
    if (dc.tab === 'BLINDS_SHUTTERS' && resolvedWay !== null) {
      let s = shutterWaysByOwner.get(dc.owner_entity_id);
      if (s === undefined) {
        s = new Set<string>();
        shutterWaysByOwner.set(dc.owner_entity_id, s);
      }
      s.add(resolvedWay);
    }
  }
  for (const [ownerId, waySet] of [...shutterWaysByOwner.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    if (waySet.size > 1) {
      pushAlert(
        'RCBO_NEUTRAL_CONFLICT',
        'ERROR',
        true,
        ownerId,
        `Shutter / blind group '${ownerId}' draws motor and switch control from different RCBO ways (${[...waySet].sort(compareLex).join(', ')})`,
      );
    }
  }

  for (const [nodeId, waySet] of [...waysByNodeId.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    if (waySet.size <= 1) continue;
    const pNode = nodeById.get(nodeId);
    const bClaim = mergedBoxClaimByBoxId.get(nodeId);
    const hasSharedNeutralDevice =
      pNode?.hasSharedNeutralDevice === true ||
      pNode?.kind === 'LED_DRIVER_UNIT' ||
      pNode?.kind === 'SHUTTER_MOTOR' ||
      bClaim?.embedded_smart_module === 'SHELLY_PLUS_2PM';

    if (hasSharedNeutralDevice) {
      pushAlert(
        'RCBO_NEUTRAL_CONFLICT',
        'ERROR',
        true,
        nodeId,
        `Node '${nodeId}' hosts a shared-neutral device fed by multiple RCBO ways (${[...waySet].sort(compareLex).join(', ')})`,
      );
    } else {
      pushAlert(
        'NEUTRAL_GROUPS_ISOLATED',
        'INFO',
        false,
        nodeId,
        `Node '${nodeId}' isolates ${String(waySet.size)} RCBO neutral groups (${[...waySet].sort(compareLex).join(', ')})`,
      );
    }
  }

  // Index incident routed mechanical-fill wires per vertex for S11 post-CSA_UPSIZE box volume calculation
  const incidentWiresByVertex = new Map<string, ComputedWireItem[]>();
  const pushIncidentWire = (vId: string, w: ComputedWireItem): void => {
    const list = incidentWiresByVertex.get(vId);
    if (list !== undefined) {
      list.push(w);
    } else {
      incidentWiresByVertex.set(vId, [w]);
    }
  };
  for (const w of computedWires) {
    if (!w.inMechanicalFill) continue;
    const e = edgeById.get(w.edgeId);
    if (e === undefined) continue;
    pushIncidentWire(e.fromNodeId, w);
    pushIncidentWire(e.toNodeId, w);
  }

  // S11: Box Volumes & EXT_RING_10MM (38+10 -> 48 / 58 / 68 mm) on merged box claims with effectiveCsaX10
  const solvedBoxes: SolvedBoxSummary[] = [];
  const ringSourceClaimIds: string[] = [];
  let totalRingsAdded = 0;

  for (const bc of mergedBoxClaims) {
    const incidentWires = incidentWiresByVertex.get(bc.box_id) ?? [];
    const conductorCountByCsa = new Map<CsaX10, number>();

    if (bc.conductors.length === 0 && incidentWires.length > 0) {
      for (const w of incidentWires) {
        conductorCountByCsa.set(
          w.effectiveCsaX10,
          (conductorCountByCsa.get(w.effectiveCsaX10) ?? 0) + 1,
        );
      }
    } else {
      for (const c of bc.conductors) {
        conductorCountByCsa.set(
          c.csa_x10,
          (conductorCountByCsa.get(c.csa_x10) ?? 0) + c.count,
        );
      }
      for (const w of incidentWires) {
        if (w.effectiveCsaX10 > w.declaredCsaX10) {
          const prevDeclCount = conductorCountByCsa.get(w.declaredCsaX10) ?? 0;
          if (prevDeclCount > 0) {
            if (prevDeclCount === 1) {
              conductorCountByCsa.delete(w.declaredCsaX10);
            } else {
              conductorCountByCsa.set(w.declaredCsaX10, prevDeclCount - 1);
            }
            conductorCountByCsa.set(
              w.effectiveCsaX10,
              (conductorCountByCsa.get(w.effectiveCsaX10) ?? 0) + 1,
            );
          }
        }
      }
    }

    const effectiveBoxConductors = [...conductorCountByCsa.entries()]
      .filter(([, cnt]) => cnt > 0)
      .sort((a, b) => a[0] - b[0])
      .map(([csa_x10, count]) => ({ csa_x10, count }));

    const res = computeBoxVolumeAndRings({
      box_id: bc.box_id,
      gangs: bc.gangs,
      base_shell_mm: bc.base_shell_mm,
      modular_insert_mm: bc.modular_insert_mm,
      mechanisms: bc.mechanisms,
      devices: bc.devices,
      conductors: effectiveBoxConductors,
      transit_wago_count: bc.transit_wago_count,
      ...(bc.embedded_smart_module !== undefined
        ? { embedded_smart_module: bc.embedded_smart_module }
        : {}),
      has_dimmer_mechanism: bc.has_dimmer_mechanism,
      entries_required: bc.entries_required,
      wall_type: bc.wall_type,
      z_top_mm: bc.z_top_mm,
    });

    if (res.exceeded) {
      pushAlert(
        'BOX_VOLUME_EXCEEDED',
        'ERROR',
        true,
        bc.box_id,
        `Box '${bc.box_id}' required volume ${String(res.required_volume_mm3)} mm3 exceeds 2-ring max capacity ${String(res.capacity_volume_mm3)} mm3`,
      );
    } else if (res.rings !== null && res.rings > 0) {
      totalRingsAdded += res.rings;
      ringSourceClaimIds.push(...bc.source_claim_ids);
      pushAlert(
        'BOX_RING_ADDED',
        'INFO',
        false,
        bc.box_id,
        `Box '${bc.box_id}' adds ${String(res.rings)} x EXT_RING_10MM -> effective depth ${String(res.effective_depth_mm)} mm`,
      );
    }

    const isolatedWays = [...(waysByNodeId.get(bc.box_id) ?? [])].sort(compareLex);
    const pNode = nodeById.get(bc.box_id);
    solvedBoxes.push({
      boxId: bc.box_id,
      claimId: bc.primary_claim_id,
      floorId: bc.floor_id,
      roomId: pNode?.roomId ?? null,
      zTopMm: bc.z_top_mm,
      gangs: bc.gangs,
      ringsAdded: res.rings,
      effectiveDepthMm: res.effective_depth_mm,
      requiredVolumeMm3: res.required_volume_mm3,
      capacityVolumeMm3: res.capacity_volume_mm3,
      exceeded: res.exceeded,
      fieldResolution: res.field_resolution,
      isolatedNeutralWayIds: isolatedWays,
    });
  }
  solvedBoxes.sort((a, b) => compareLex(a.boxId, b.boxId));

  // S13: Mandatory Local Isolators
  const solvedIsolators: SolvedIsolatorSummary[] = [];
  for (const dc of dbCircuitClaims) {
    if (dc.local_isolator === null) continue;
    const appNode = nodeById.get(dc.local_isolator.appliance_node_id);
    const hasPermLiveGang = appNode?.hasPermLiveSwitchGang === true;
    const isoRes = selectLocalIsolator(dc, hasPermLiveGang);
    const resolvedSku =
      isoRes.action === 'AUTO_ADDED' && isoRes.isolator_type !== null
        ? resolveIsolatorSku(isoRes.isolator_type, catalogSkuSet)
        : null;

    if (isoRes.action === 'AUTO_ADDED' && isoRes.isolator_type !== null) {
      pushAlert(
        'LOCAL_ISOLATOR_AUTO_ADDED',
        'INFO',
        false,
        dc.local_isolator.appliance_node_id,
        `Auto-added ${isoRes.isolator_type} (${resolvedSku}) for appliance '${dc.local_isolator.appliance_node_id}'`,
      );
    } else if (isoRes.action === 'MISSING_PERM_LIVE_GANG') {
      pushAlert(
        'LOCAL_ISOLATOR_MISSING',
        'ERROR',
        true,
        dc.local_isolator.appliance_node_id,
        `WC fan '${dc.local_isolator.appliance_node_id}' uses WC_FAN_PERM_LIVE_GANG exemption without permanent-live switch gang`,
      );
    } else if (isoRes.action === 'ENGINEER_REQUIRED') {
      pushAlert(
        'DEDICATED_ISOLATOR_ENGINEER_REQUIRED',
        'ERROR',
        true,
        dc.local_isolator.appliance_node_id,
        `Appliance '${dc.local_isolator.appliance_node_id}' (${String(dc.watts)} W / ${String(dc.local_isolator.ib_ma)} mA) exceeds 45A; dedicated engineer isolator design required`,
      );
    }

    solvedIsolators.push({
      claimId: dc.claim_id,
      applianceNodeId: dc.local_isolator.appliance_node_id,
      action: isoRes.action,
      isolatorType: isoRes.isolator_type,
      skuCode: resolvedSku,
    });
  }
  solvedIsolators.sort((a, b) => compareLex(a.claimId, b.claimId));

  // S14: Distribution Boards, Phase Balancing & ENCLOSURE_DIN_CLAIM
  const claimsByWayId = new Map<string, DbCircuitClaim[]>();
  for (const dc of dbCircuitClaims) {
    const resolvedWayId = resolvedWayByDbClaimId.get(dc.claim_id);
    if (resolvedWayId !== undefined) {
      const list = claimsByWayId.get(resolvedWayId);
      if (list !== undefined) {
        list.push(dc);
      } else {
        claimsByWayId.set(resolvedWayId, [dc]);
      }
    }
  }

  const solvedBoards: SolvedBoardSummary[] = [];
  for (const board of sortedBoards) {
    const balanceInputs: PhaseBalanceWayInput[] = [];
    const wayLoadWatts = new Map<string, number>();
    const wayIbMa = new Map<string, number>();

    for (const way of board.ways) {
      const wClaims = claimsByWayId.get(way.id) ?? [];
      let totalW = 0;
      let claimPhaseHint: 'L1' | 'L2' | 'L3' | '3P' | null = null;
      let claimPhaseLocked = false;
      for (const wc of wClaims) {
        totalW += Number((BigInt(wc.watts) * BigInt(wc.diversity_bps)) / 10000n);
        if (wc.phase_hint !== null) {
          claimPhaseHint = wc.phase_hint;
        }
        if (wc.phase_locked) {
          claimPhaseLocked = true;
        }
      }
      const effectivePhase = way.phase ?? claimPhaseHint;
      const effectiveLocked = (way.phaseLocked ?? false) || claimPhaseLocked;
      const perPhaseWatts = effectivePhase === '3P' ? divCeilInt(totalW, 3) : totalW;
      const ibMa = divFloorInt(perPhaseWatts * 1000, 230);

      wayLoadWatts.set(way.id, totalW);
      wayIbMa.set(way.id, ibMa);

      if (ibMa > way.protectiveRatingA * 1000) {
        pushAlert(
          'DB_WAY_OVERLOAD',
          'ERROR',
          true,
          way.id,
          `DB way '${way.id}' Ib=${String(ibMa)} mA exceeds rating ${String(way.protectiveRatingA * 1000)} mA`,
        );
      }

      balanceInputs.push({
        dbWayId: way.id,
        loadWatts: totalW,
        phase: effectivePhase ?? null,
        phaseLocked: effectiveLocked,
      });
    }

    let phaseLoads = { L1: 0, L2: 0, L3: 0 };
    let imbalanceBps = 0;
    let assignedMap: Readonly<Record<string, 'L1' | 'L2' | 'L3' | '3P'>> = {};

    if (board.supplyType === '3P_TPN') {
      const bal = balancePhases(balanceInputs, sortedPhaseOverrides);
      phaseLoads = bal.phaseLoadWatts;
      imbalanceBps = bal.imbalanceBps;
      assignedMap = bal.assignments;

      const maxPhaseW = Math.max(phaseLoads.L1, phaseLoads.L2, phaseLoads.L3);
      if (maxPhaseW > 0 && imbalanceBps > thresholds.phaseImbalanceLimitBps) {
        pushAlert(
          'PHASE_IMBALANCE',
          'WARN',
          false,
          board.id,
          `3P_TPN board '${board.id}' phase imbalance ${String(imbalanceBps)} bps > threshold ${String(thresholds.phaseImbalanceLimitBps)} bps`,
        );
      }
    } else {
      let sumL1 = 0;
      const spMap: Record<string, 'L1'> = {};
      for (const way of board.ways) {
        sumL1 += wayLoadWatts.get(way.id) ?? 0;
        spMap[way.id] = 'L1';
      }
      phaseLoads = { L1: sumL1, L2: 0, L3: 0 };
      assignedMap = spMap;
    }

    const usedWays = board.ways.length;
    const spareWays = divCeilInt(usedWays * thresholds.enclosureSpareBps, 10000);

    if (board.nicheConfirmed !== true) {
      pushAlert(
        'DB_NICHE_SIZE_MANUAL_CHECK',
        'WARN',
        false,
        board.id,
        `Distribution board '${board.id}' niche dimensions require manual site confirmation`,
      );
    }

    const solvedWays: SolvedWayPhaseSummary[] = board.ways.map((way) => {
      const lw = wayLoadWatts.get(way.id) ?? 0;
      const ib = wayIbMa.get(way.id) ?? 0;
      return {
        dbWayId: way.id,
        label: way.label ?? way.id,
        loadWatts: lw,
        ibMa: ib,
        protectiveRatingA: way.protectiveRatingA,
        assignedPhase: assignedMap[way.id] ?? 'L1',
        overloaded: ib > way.protectiveRatingA * 1000,
      };
    });

    solvedBoards.push({
      boardId: board.id,
      supplyType: board.supplyType,
      phaseLoadWatts: phaseLoads,
      imbalanceBps,
      usedWays,
      spareWays,
      ways: solvedWays,
    });
  }

  // S14.7: ENCLOSURE_DIN_CLAIM checks across DBs and LOCAL_ENCLOSUREs
  const dinClaimsByEnclosure = new Map<string, EnclosureDinClaim[]>();
  for (const ec of enclosureDinClaims) {
    const list = dinClaimsByEnclosure.get(ec.enclosure_node_id);
    if (list !== undefined) {
      list.push(ec);
    } else {
      dinClaimsByEnclosure.set(ec.enclosure_node_id, [ec]);
    }
  }

  const solvedEnclosuresDin: SolvedEnclosureDinSummary[] = [];
  const dinDividerSourceClaims: string[] = [];
  const shellyBracketSourceClaims: string[] = [];

  for (const [encId, claims] of [...dinClaimsByEnclosure.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    const matchingBoard = sortedBoards.find(
      (b) => b.id === encId || (b.nodeId ?? b.id) === encId,
    );
    const matchingNode = nodeById.get(encId);
    const capModules =
      matchingBoard?.dinModulesCapacity ?? matchingNode?.dinModulesCapacity ?? 12;
    const capTenths = capModules * 10;
    const dissLimitMw =
      matchingBoard?.dissipationLimitMw ??
      matchingNode?.dissipationLimitMw ??
      thresholds.defaultEnclosureDissipationLimitMw;

    let usedTenths = 0;
    let totalDissMw = 0;
    let hasBandI = false;
    let hasBandII = false;
    let shellyBrackets = 0;

    for (const c of claims) {
      usedTenths += c.din_modules_tenths;
      totalDissMw += c.dissipation_mw;
      if (c.voltage_band === 'BAND_I_ELV') hasBandI = true;
      if (c.voltage_band === 'BAND_II_LV') hasBandII = true;
      if (c.device_key.startsWith('SHELLY_PLUS_')) {
        shellyBrackets += 1;
        shellyBracketSourceClaims.push(c.claim_id);
      }
    }

    const modulesOverflow =
      BigInt(usedTenths) * BigInt(10000 + thresholds.enclosureSpareBps) >
      BigInt(capTenths) * 10000n;
    const thermalOverflow = totalDissMw > dissLimitMw;
    const overflow = modulesOverflow || thermalOverflow;

    if (overflow) {
      pushAlert(
        'ENCLOSURE_DIN_OVERFLOW',
        'ERROR',
        true,
        encId,
        `Enclosure '${encId}' overflow (usedTenths=${String(usedTenths)}/${String(capTenths)} with ${String(thresholds.enclosureSpareBps)} bps spare; dissipation=${String(totalDissMw)}/${String(dissLimitMw)} mW)`,
      );
    }

    const dividerReq = hasBandI && hasBandII;
    if (dividerReq) {
      dinDividerSourceClaims.push(claims[0]!.claim_id);
      pushAlert(
        'ENCLOSURE_DIVIDER_REQUIRED',
        'WARN',
        false,
        encId,
        `Enclosure '${encId}' mixes BAND_I_ELV and BAND_II_LV DIN devices; dielectric partition added to BOM`,
      );
    }

    solvedEnclosuresDin.push({
      enclosureNodeId: encId,
      usedModulesTenths: usedTenths,
      capacityModulesTenths: capTenths,
      totalDissipationMw: totalDissMw,
      dissipationLimitMw: dissLimitMw,
      dividerRequired: dividerReq,
      shellyBracketsAdded: shellyBrackets,
      overflow,
    });
  }

  // S15: DALI & KNX Bus Segment Verification (delegated to cy_bs7671.ts)
  const busClaimsByKey = new Map<string, BusDeviceClaim[]>();
  for (const bc of busClaims) {
    const k = `${bc.bus_kind}|${bc.segment_key}`;
    const list = busClaimsByKey.get(k);
    if (list !== undefined) {
      list.push(bc);
    } else {
      busClaimsByKey.set(k, [bc]);
    }
  }

  const segmentNodesByBusKind = new Map<'DALI' | 'KNX', Map<string, ReadonlySet<string>>>();
  for (const [, sClaims] of busClaimsByKey.entries()) {
    const bKind = sClaims[0]!.bus_kind;
    const sKey = sClaims[0]!.segment_key;
    let bySeg = segmentNodesByBusKind.get(bKind);
    if (bySeg === undefined) {
      bySeg = new Map();
      segmentNodesByBusKind.set(bKind, bySeg);
    }
    bySeg.set(sKey, new Set(sClaims.map((c) => c.node_id)));
  }

  const computeBusRunEngLengthMm = (r: CableRunClaim, route: readonly string[]): number => {
    let carrierLen = 0;
    for (const eId of route) {
      carrierLen += edgeById.get(eId)!.lengthMm;
    }
    const rawMm =
      carrierLen +
      tailLengthForEndMm(r.end_kinds.from, rules) +
      tailLengthForEndMm(r.end_kinds.to, rules) +
      r.external_tail_mm;
    return lEngMm(rawMm, rules);
  };

  const expandBusRunSubEdges = (
    r: CableRunClaim,
    route: readonly string[],
  ): ReadonlyArray<{ readonly id: string; readonly fromId: string; readonly toId: string; readonly engLengthMm: number }> => {
    const totalEngMm = computeBusRunEngLengthMm(r, route);
    if (r.via_node_ids.length === 0) {
      return [{ id: r.run_id, fromId: r.from_node_id, toId: r.to_node_id, engLengthMm: totalEngMm }];
    }
    const waypoints = [r.from_node_id, ...r.via_node_ids, r.to_node_id];
    const legCount = waypoints.length - 1;
    const baseLegMm = divFloorInt(totalEngMm, legCount);
    const remMm = totalEngMm - baseLegMm * legCount;
    const legs: Array<{ readonly id: string; readonly fromId: string; readonly toId: string; readonly engLengthMm: number }> = [];
    for (let i = 0; i < legCount; i += 1) {
      legs.push({
        id: `${r.run_id}__LEG_${String(i)}`,
        fromId: waypoints[i]!,
        toId: waypoints[i + 1]!,
        engLengthMm: baseLegMm + (i < remMm ? 1 : 0),
      });
    }
    return legs;
  };

  const solvedBusSegments: SolvedBusSegmentSummary[] = [];
  for (const [segCompositeKey, segClaims] of [...busClaimsByKey.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    const busKind = segClaims[0]!.bus_kind;
    const segmentKey = segClaims[0]!.segment_key;
    const segNodeIds = new Set<string>(segClaims.map((c) => c.node_id));
    const siblingMap = segmentNodesByBusKind.get(busKind)!;
    const exclusiveOtherNodes = new Set<string>();
    for (const [otherKey, otherSet] of siblingMap.entries()) {
      if (otherKey === segmentKey) continue;
      for (const nId of otherSet) {
        if (!segNodeIds.has(nId)) {
          exclusiveOtherNodes.add(nId);
        }
      }
    }

    const expectedCategory: ConduitCategory = busKind === 'DALI' ? 'DALI_BUS' : 'SELV_KNX';
    const candidateRuns = cableRunClaims.filter(
      (r) =>
        r.cancellation_status === 'ACTIVE' &&
        r.category === expectedCategory &&
        routeByRunId.has(r.run_id),
    );

    const matchingBusRuns: CableRunClaim[] = [];
    const explicitlyTagged = candidateRuns.filter((r) => r.bus_segment_key === segmentKey);
    const untaggedPool = candidateRuns.filter(
      (r) =>
        (r.bus_segment_key === undefined || r.bus_segment_key === null) &&
        !exclusiveOtherNodes.has(r.from_node_id) &&
        !exclusiveOtherNodes.has(r.to_node_id) &&
        r.via_node_ids.every((v) => !exclusiveOtherNodes.has(v)),
    );

    const matchedIds = new Set<string>();
    const reachableVertices = new Set<string>(segNodeIds);
    for (const r of explicitlyTagged) {
      matchingBusRuns.push(r);
      matchedIds.add(r.run_id);
      reachableVertices.add(r.from_node_id);
      reachableVertices.add(r.to_node_id);
      for (const v of r.via_node_ids) reachableVertices.add(v);
    }

    // BFS reachability across untagged junction-to-junction bus runs (when bus_segment_key was omitted)
    // without crossing shared multi-segment PSU anchors unless single-segment or direct member-to-member
    const sharedSiblingAnchors = new Set<string>();
    if (siblingMap.size > 1) {
      for (const [otherKey, otherSet] of siblingMap.entries()) {
        if (otherKey === segmentKey) continue;
        for (const nId of otherSet) {
          if (segNodeIds.has(nId)) sharedSiblingAnchors.add(nId);
        }
      }
    }

    let grew = true;
    while (grew) {
      grew = false;
      for (const r of untaggedPool) {
        if (matchedIds.has(r.run_id)) continue;
        const nodes = [r.from_node_id, ...r.via_node_ids, r.to_node_id];
        const touchesNonSharedReachable = nodes.some(
          (n) => reachableVertices.has(n) && !sharedSiblingAnchors.has(n),
        );
        const bothInSeg = segNodeIds.has(r.from_node_id) && segNodeIds.has(r.to_node_id);
        const singleSegmentTouch =
          siblingMap.size === 1 && nodes.some((n) => reachableVertices.has(n));
        if (bothInSeg || touchesNonSharedReachable || singleSegmentTouch) {
          matchingBusRuns.push(r);
          matchedIds.add(r.run_id);
          for (const n of nodes) reachableVertices.add(n);
          grew = true;
        }
      }
    }

    const allVerticesSet = new Set<string>(segNodeIds);
    for (const r of matchingBusRuns) {
      allVerticesSet.add(r.from_node_id);
      allVerticesSet.add(r.to_node_id);
      for (const v of r.via_node_ids) allVerticesSet.add(v);
    }
    const sortedSegVertices = [...allVerticesSet].sort(compareLex);

    if (busKind === 'DALI') {
      const verticesInput: DaliSegmentVertex[] = sortedSegVertices.map((id) => {
        const rm = nodeById.get(id)?.roomId;
        return rm !== undefined && rm !== null ? { id, room_id: rm } : { id };
      });
      const edgesInput: DaliSegmentEdge[] = [];
      for (const r of matchingBusRuns) {
        const route = routeByRunId.get(r.run_id)!;
        let sharesLv = false;
        for (const eId of route) {
          const e = edgeById.get(eId)!;
          if (e.kind === 'CONDUIT' || e.kind === 'DROP') {
            const runsOnE = getRunsOnEdge(eId);
            if (runsOnE.some((or) => or.cable_class === 'LV_POWER')) {
              sharesLv = true;
            }
          }
        }
        const rawCsa = r.conductors[0]?.csa_x10 ?? 15;
        const daliCsa: DaliCsaX10 = rawCsa === 10 ? 10 : 15;
        for (const sub of expandBusRunSubEdges(r, route)) {
          edgesInput.push({
            id: sub.id,
            from_vertex_id: sub.fromId,
            to_vertex_id: sub.toId,
            length_mm: sub.engLengthMm,
            csa_x10: daliCsa,
            shares_lv_conduit: sharesLv,
            insulation_rating_ok: true,
          });
        }
      }
      const devicesInput: DaliSegmentDevice[] = segClaims.map((c) => ({
        id: c.device_id,
        vertex_id: c.node_id,
        role: c.device_role,
        bus_current_ma: c.bus_current_ma,
        addresses_used: c.device_role === 'PSU' ? 0 : 1,
        manual_address: c.manual_address,
      }));

      const daliRes = validateDaliSegment({
        segment_key: segmentKey,
        vertices: verticesInput,
        edges: edgesInput,
        devices: devicesInput,
        dali_leg_max_mm: thresholds.daliLegMaxMm,
        dali_tree_depth_max: thresholds.daliTreeDepthMax,
      });

      for (const al of daliRes.alerts) {
        pushAlert(
          al.solver_alert_key,
          al.severity,
          al.blocking,
          segCompositeKey,
          al.detail,
        );
      }

      solvedBusSegments.push({
        busKind: 'DALI',
        segmentKey,
        deviceCount: daliRes.metrics.addresses_used,
        totalCurrentMa: daliRes.metrics.bus_current_ma,
        maxLengthMm: daliRes.metrics.max_path_length_mm,
        dropMv: daliRes.metrics.drop_mv,
        pass: daliRes.pass,
      });
    } else {
      // KNX
      const verticesInput: KnxSegmentVertex[] = sortedSegVertices.map((id) => ({ id }));
      const edgesInput: KnxSegmentEdge[] = [];
      for (const r of matchingBusRuns) {
        const route = routeByRunId.get(r.run_id)!;
        for (const sub of expandBusRunSubEdges(r, route)) {
          edgesInput.push({
            id: sub.id,
            from_vertex_id: sub.fromId,
            to_vertex_id: sub.toId,
            length_mm: sub.engLengthMm,
          });
        }
      }
      const devicesInput: KnxSegmentDevice[] = segClaims.map((c) => ({
        id: c.device_id,
        vertex_id: c.node_id,
        role: c.device_role === 'PSU' ? 'PSU' : 'DEVICE',
        bus_current_ma: c.bus_current_ma,
        ...(c.psu_rating_ma !== null ? { psu_rating_ma: c.psu_rating_ma } : {}),
      }));

      const knxRes = validateKnxSegment({
        segment_key: segmentKey,
        vertices: verticesInput,
        edges: edgesInput,
        devices: devicesInput,
      });

      for (const al of knxRes.alerts) {
        pushAlert(
          al.solver_alert_key,
          al.severity,
          al.blocking,
          segCompositeKey,
          al.detail,
        );
      }

      solvedBusSegments.push({
        busKind: 'KNX',
        segmentKey,
        deviceCount: knxRes.metrics.device_count,
        totalCurrentMa: knxRes.metrics.device_current_sum_ma,
        maxLengthMm: knxRes.metrics.total_length_mm,
        dropMv: 0,
        pass: knxRes.pass,
      });
    }
  }

  // S16: Assemble Raw BOM (L_eng, L_bom, single project-level CEIL to coils/packs, fittings, openings)
  interface BomAccumulator {
    readonly skuCode: string;
    readonly stage: InstallationStage;
    readonly uom: SolverCatalogUom;
    qty: number;
    readonly claimIds: Set<string>;
  }

  const bomMap = new Map<string, BomAccumulator>();
  const addBomQty = (
    skuCode: string,
    stage: InstallationStage,
    qty: number,
    claimIds: readonly string[],
    fallbackUom: SolverCatalogUom = 'PCS',
  ): void => {
    if (qty <= 0) return;
    assertSafeInt(qty, `addBomQty(${skuCode})`);
    const catRef = catalogBySku.get(skuCode);
    const resolvedStage = catRef?.stage ?? stage;
    const resolvedUom = catRef?.uom ?? fallbackUom;
    const key = `${resolvedStage}|${skuCode}`;
    let acc = bomMap.get(key);
    if (acc === undefined) {
      acc = {
        skuCode,
        stage: resolvedStage,
        uom: resolvedUom,
        qty: 0,
        claimIds: new Set<string>(),
      };
      bomMap.set(key, acc);
    }
    acc.qty += qty;
    for (const cid of claimIds) {
      if (cid.length > 0) {
        acc.claimIds.add(cid);
      }
    }
  };

  // S16.1 & S16.2: Solved Routes & Project-Wide Cable/Conductor Aggregation
  const solvedRoutes: SolvedRouteSummary[] = [];
  const cableLengthBucketMm = new Map<
    string,
    { readonly skuCode: string; totalBomMm: number; readonly claimIds: Set<string> }
  >();
  let totalBrownSleeves = 0;
  const sleeveClaimIds: string[] = [];
  let activeCablePullRuns = 0;
  const activeCablePullClaims: string[] = [];

  for (const run of cableRunClaims) {
    const route = routeByRunId.get(run.run_id);
    if (route === undefined) continue;

    let carrierLenMm = 0;
    for (const eId of route) {
      carrierLenMm += edgeById.get(eId)!.lengthMm;
    }
    const rawMm =
      carrierLenMm +
      tailLengthForEndMm(run.end_kinds.from, rules) +
      tailLengthForEndMm(run.end_kinds.to, rules) +
      run.external_tail_mm;
    const engMm = lEngMm(rawMm, rules);
    const bomCabMm = lBomCableMm(rawMm, rules);
    const declCsa = declaredRunCsa.get(run.run_id)!;
    const effCsa = effectiveRunCsa.get(run.run_id)!;

    solvedRoutes.push({
      runId: run.run_id,
      claimId: run.claim_id,
      fromNodeId: run.from_node_id,
      toNodeId: run.to_node_id,
      viaNodeIds: run.via_node_ids,
      edgeIds: route,
      totalCarrierLengthMm: carrierLenMm,
      lRawMm: rawMm,
      lEngMm: engMm,
      lBomCableMm: bomCabMm,
      declaredCsaX10: declCsa,
      effectiveCsaX10: effCsa,
      cancellationStatus: run.cancellation_status,
    });

    if (run.cancellation_status !== 'ACTIVE') continue;

    activeCablePullRuns += 1;
    activeCablePullClaims.push(run.claim_id);

    const { skuCode: baseCableSku, isMulticoreCable } = resolveCableSkuForRun(
      run.category,
      effCsa,
    );
    if (isMulticoreCable) {
      const bKey = `${baseCableSku}|MULTICORE`;
      let bucket = cableLengthBucketMm.get(bKey);
      if (bucket === undefined) {
        bucket = { skuCode: baseCableSku, totalBomMm: 0, claimIds: new Set() };
        cableLengthBucketMm.set(bKey, bucket);
      }
      bucket.totalBomMm += bomCabMm;
      bucket.claimIds.add(run.claim_id);
    } else {
      run.conductors.forEach((cond, condIdx) => {
        const condCsa = effectiveConductorCsa(cond.role, cond.csa_x10, effCsa);
        const { skuCode: wireSku } = resolveCableSkuForRun(run.category, condCsa);
        const color = bsColorForRole(cond.role);
        const coilColorKey = resolveWireCoilColorKey(cond.role, cond.tag_code, condIdx);
        // Group single-core wires by (skuCode, coilColorKey) before single project-level CEIL to coils (01 §9.1.3)
        const bKey = `${wireSku}|${coilColorKey}`;
        let bucket = cableLengthBucketMm.get(bKey);
        if (bucket === undefined) {
          bucket = { skuCode: wireSku, totalBomMm: 0, claimIds: new Set() };
          cableLengthBucketMm.set(bKey, bucket);
        }
        bucket.totalBomMm += bomCabMm;
        bucket.claimIds.add(run.claim_id);

        if (color === 'BLACK_SLEEVED_BROWN' || color === 'GREY_SLEEVED_BROWN') {
          totalBrownSleeves += 2; // 2 brown identification sleeves (one per termination end)
          sleeveClaimIds.push(run.claim_id);
        }
      });
    }
  }

  for (const [, bucket] of [...cableLengthBucketMm.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    const catRef = catalogBySku.get(bucket.skuCode);
    const packLen = catRef?.pack_length_mm ?? rules.waste_factors_bps.coil_length_mm;
    const coilQty =
      packLen === rules.waste_factors_bps.coil_length_mm
        ? coils(bucket.totalBomMm, rules)
        : divCeilInt(bucket.totalBomMm, packLen);
    addBomQty(bucket.skuCode, 'STAGE_3_CABLING', coilQty, [...bucket.claimIds]);
  }

  if (totalBrownSleeves > 0) {
    addBomQty('SLEEVE_BROWN_PVC_PCS', 'STAGE_3_CABLING', totalBrownSleeves, sleeveClaimIds);
  }
  if (activeCablePullRuns > 0) {
    addBomQty(
      'LABOR_CABLE_PULL_CIRCUIT',
      'STAGE_3_CABLING',
      activeCablePullRuns,
      activeCablePullClaims,
    );
  }

  // S16.3a: Conduits, Trays, Trunking & ContainmentAssembly Fittings
  const conduitBucketMm = new Map<
    string,
    { readonly skuCode: string; totalBomMm: number; readonly claimIds: Set<string> }
  >();
  const trayRawMmByAssembly = new Map<
    string,
    {
      readonly assembly: SolverContainmentAssemblyRef;
      totalRawMm: number;
      totalFasteners: number;
      dividerRawMm: number;
      totalBends: number;
      readonly junctionNodes: Set<string>;
      readonly claimIds: Set<string>;
    }
  >();

  // Vertex degree on tray/trunking network for tee fitting count
  const trayDegreeByVertex = new Map<string, number>();
  for (const edge of internalEdges) {
    if ((edge.kind === 'TRAY' || edge.kind === 'TRUNKING') && !edge.frozen) {
      trayDegreeByVertex.set(
        edge.fromNodeId,
        (trayDegreeByVertex.get(edge.fromNodeId) ?? 0) + 1,
      );
      trayDegreeByVertex.set(edge.toNodeId, (trayDegreeByVertex.get(edge.toNodeId) ?? 0) + 1);
    }
  }

  for (const edge of internalEdges) {
    if (edge.frozen) continue;
    const out = finalEdgeOutcomes.get(edge.id)!;
    const edgeClaimIds = getRunsOnEdge(edge.id).map((r) => r.claim_id);

    if (edge.kind === 'CONDUIT' || edge.kind === 'DROP') {
      if (edge.lengthMm <= 0) continue;
      const effDiam = out.effectiveDiameterMm ?? edge.declaredDiameterMm ?? 20;
      const declDiam = edge.declaredDiameterMm ?? effDiam;
      const effPar = out.effectiveParallelCount;
      const mat = edge.material ?? 'FLEX_CORRUGATED';
      const layer = edge.layer ?? 'FLOOR_RED';
      const ca =
        edge.containmentAssemblyCode !== null
          ? assemblyByCode.get(edge.containmentAssemblyCode)
          : undefined;

      const condSku = resolveConduitCarrierSku(
        mat,
        layer,
        effDiam,
        ca,
        declDiam,
      );
      const totalTubeRawMm = edge.lengthMm * effPar;
      const bomCondMm = lBomConduitMm(totalTubeRawMm, rules);

      let cBucket = conduitBucketMm.get(condSku);
      if (cBucket === undefined) {
        cBucket = { skuCode: condSku, totalBomMm: 0, claimIds: new Set() };
        conduitBucketMm.set(condSku, cBucket);
      }
      cBucket.totalBomMm += bomCondMm;
      for (const cid of edgeClaimIds) cBucket.claimIds.add(cid);

      const spacingMm = ca?.fastener_spacing_mm ?? 800;
      const fastenerSku = ca?.fittings.fastenerSku ?? 'CONDUIT_CLIP_SADDLE_PCS';
      addBomQty(
        fastenerSku,
        'STAGE_2_CONTAINMENT',
        (divCeilInt(edge.lengthMm, spacingMm) + 1) * effPar,
        edgeClaimIds,
      );

      const pieceLen = ca?.piece_length_mm ?? (mat === 'RIGID_PVC' ? 3000 : 50000);
      const couplerSku = ca?.fittings.couplerSku ?? null;
      if (couplerSku !== null && edge.lengthMm > pieceLen) {
        const couplersPerTube = divCeilInt(edge.lengthMm, pieceLen) - 1;
        addBomQty(
          couplerSku,
          'STAGE_2_CONTAINMENT',
          couplersPerTube * effPar,
          edgeClaimIds,
        );
      }

      if (pullBoxAutoAddedEdges.has(edge.id)) {
        const pbSku = ca?.fittings.pullBoxSku ?? 'PULL_BOX_100X100';
        addBomQty(pbSku, 'STAGE_2_CONTAINMENT', effPar, edgeClaimIds);
      }

      const laborSku =
        ca?.labor_sku_code ??
        (mat === 'RIGID_PVC' ? 'LABOR_CONDUIT_RIGID_PVC_M' : 'LABOR_CONDUIT_RUN_STEP');
      const laborMetersQty = divCeilInt(bomCondMm, 1000);
      addBomQty(laborSku, 'STAGE_2_CONTAINMENT', laborMetersQty, edgeClaimIds);
    } else if (edge.kind === 'TRAY' || edge.kind === 'TRUNKING') {
      if (edge.containmentAssemblyCode === null) continue;
      const ca = assemblyByCode.get(edge.containmentAssemblyCode);
      if (ca === undefined) continue;

      let tAcc = trayRawMmByAssembly.get(ca.assembly_code);
      if (tAcc === undefined) {
        tAcc = {
          assembly: ca,
          totalRawMm: 0,
          totalFasteners: 0,
          dividerRawMm: 0,
          totalBends: 0,
          junctionNodes: new Set(),
          claimIds: new Set(),
        };
        trayRawMmByAssembly.set(ca.assembly_code, tAcc);
      }
      tAcc.totalRawMm += edge.lengthMm;
      if (edge.lengthMm > 0) {
        tAcc.totalFasteners += divCeilInt(edge.lengthMm, ca.fastener_spacing_mm) + 1;
      }
      if (dividerRequiredEdges.has(edge.id)) {
        tAcc.dividerRawMm += edge.lengthMm;
      }
      tAcc.totalBends += edge.bends90Count;
      if ((trayDegreeByVertex.get(edge.fromNodeId) ?? 0) >= 3) {
        tAcc.junctionNodes.add(edge.fromNodeId);
      }
      if ((trayDegreeByVertex.get(edge.toNodeId) ?? 0) >= 3) {
        tAcc.junctionNodes.add(edge.toNodeId);
      }
      for (const cid of edgeClaimIds) tAcc.claimIds.add(cid);
    }
  }

  for (const [, cBucket] of [...conduitBucketMm.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    const catRef = catalogBySku.get(cBucket.skuCode);
    const packLen = catRef?.pack_length_mm ?? 50000;
    const packs = divCeilInt(cBucket.totalBomMm, packLen);
    addBomQty(cBucket.skuCode, 'STAGE_2_CONTAINMENT', packs, [...cBucket.claimIds]);
  }

  for (const [, tAcc] of [...trayRawMmByAssembly.entries()].sort((a, b) =>
    compareLex(a[0], b[0]),
  )) {
    const ca = tAcc.assembly;
    const cIds = [...tAcc.claimIds];
    const pieces = divCeilInt(tAcc.totalRawMm, ca.piece_length_mm);
    if (ca.carrier_sku_code !== null) {
      addBomQty(ca.carrier_sku_code, 'STAGE_2_CONTAINMENT', pieces, cIds);
    }
    if (ca.labor_sku_code !== null) {
      addBomQty(ca.labor_sku_code, 'STAGE_2_CONTAINMENT', pieces, cIds);
    }
    if (ca.fittings.fastenerSku !== null && tAcc.totalFasteners > 0) {
      addBomQty(ca.fittings.fastenerSku, 'STAGE_2_CONTAINMENT', tAcc.totalFasteners, cIds);
    }
    if (ca.fittings.couplerSku !== null && pieces > 1) {
      addBomQty(ca.fittings.couplerSku, 'STAGE_2_CONTAINMENT', pieces - 1, cIds, 'SET');
    }
    if (ca.fittings.bendSku !== null && tAcc.totalBends > 0) {
      addBomQty(ca.fittings.bendSku, 'STAGE_2_CONTAINMENT', tAcc.totalBends, cIds);
    }
    if (ca.fittings.teeSku !== null && tAcc.junctionNodes.size > 0) {
      addBomQty(ca.fittings.teeSku, 'STAGE_2_CONTAINMENT', tAcc.junctionNodes.size, cIds);
    }
    if (ca.fittings.dividerSku !== null && tAcc.dividerRawMm > 0) {
      const divCat = catalogBySku.get(ca.fittings.dividerSku);
      const divPackMm = divCat?.pack_length_mm ?? ca.piece_length_mm;
      const divPieces = divCeilInt(tAcc.dividerRawMm, divPackMm);
      addBomQty(ca.fittings.dividerSku, 'STAGE_2_CONTAINMENT', divPieces, cIds);
    }
  }

  // S16.3b: Paid DK_INHOUSE Openings (0 BOM items for BUILDER_BWIC!)
  const solvedOpenings: SolvedOpeningSummary[] = [];
  for (const oc of openingClaims) {
    solvedOpenings.push({
      openingId: oc.opening_id,
      claimId: oc.claim_id,
      floorId: oc.floor_id,
      kind: oc.kind,
      diameterMm: oc.diameter_mm,
      zCenterMm: oc.z_center_mm,
      executedBy: oc.executed_by,
      hostMaterial: oc.host_material,
      linkedNodeId: oc.linked_node_id,
    });
    if (oc.executed_by === 'DK_INHOUSE') {
      addBomQty('DRILL_CORE_CONSUMABLE_LE32', 'STAGE_2_CONTAINMENT', 1, [oc.claim_id]);
      addBomQty('LABOR_DRILL_DK_INHOUSE_LE32', 'STAGE_2_CONTAINMENT', 1, [oc.claim_id]);
    }
  }
  solvedOpenings.sort((a, b) => compareLex(a.openingId, b.openingId));

  // S16.3c: Box Extension Rings (EXT_RING_10MM + paired STAGE_1_BOXES labor)
  if (totalRingsAdded > 0) {
    addBomQty('EXT_RING_10MM', 'STAGE_1_BOXES', totalRingsAdded, ringSourceClaimIds);
    addBomQty('LABOR_EXT_RING_10MM', 'STAGE_1_BOXES', totalRingsAdded, ringSourceClaimIds);
  }

  // S16.3d: Auto-added Local Isolators
  for (const iso of solvedIsolators) {
    if (iso.action === 'AUTO_ADDED' && iso.skuCode !== null) {
      addBomQty(iso.skuCode, 'STAGE_5_SECOND_FIX', 1, [iso.claimId]);
      addBomQty('LABOR_SECOND_FIX_ACCESSORY', 'STAGE_5_SECOND_FIX', 1, [iso.claimId]);
    }
  }

  // S16.3e: Enclosure DIN Segregation Dividers & Shelly Plus DIN-Rail Brackets
  if (dinDividerSourceClaims.length > 0) {
    addBomQty(
      'DIN_SEGREGATION_DIVIDER',
      'STAGE_4_DB_ENCLOSURES',
      dinDividerSourceClaims.length,
      dinDividerSourceClaims,
    );
  }
  if (shellyBracketSourceClaims.length > 0) {
    addBomQty(
      'DIN_RAIL_BRACKET_SHELLY_PLUS',
      'STAGE_4_DB_ENCLOSURES',
      shellyBracketSourceClaims.length,
      shellyBracketSourceClaims,
    );
  }

  // S16.5: Canonical BOM sorting by (stage, sku_code, firstSourceClaimId)
  const bom: SolverRawBomItem[] = [...bomMap.values()].map((item) => ({
    sku_code: item.skuCode,
    qty: item.qty,
    uom: item.uom,
    stage: item.stage,
    source_claim_ids: [...item.claimIds].sort(compareLex),
  }));

  bom.sort((a, b) => {
    const stDiff = STAGE_RANK[a.stage] - STAGE_RANK[b.stage];
    if (stDiff !== 0) return stDiff;
    const skuCmp = compareLex(a.sku_code, b.sku_code);
    if (skuCmp !== 0) return skuCmp;
    return compareLex(a.source_claim_ids[0] ?? '', b.source_claim_ids[0] ?? '');
  });

  // S17: Canonical Alert Deduplication & Sorting (severity DESC, alert_key ASC, subject_id ASC)
  const seenAlertKeys = new Set<string>();
  const alerts: SolverAlert[] = [];
  for (const al of rawAlerts) {
    const dedupKey = `${al.alert_key}|${al.severity}|${al.blocking ? '1' : '0'}|${al.subject_id}|${al.detail}`;
    if (!seenAlertKeys.has(dedupKey)) {
      seenAlertKeys.add(dedupKey);
      alerts.push(al);
    }
  }

  alerts.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    const keyCmp = compareLex(a.alert_key, b.alert_key);
    if (keyCmp !== 0) return keyCmp;
    const subCmp = compareLex(a.subject_id, b.subject_id);
    if (subCmp !== 0) return subCmp;
    return compareLex(a.detail, b.detail);
  });

  solvedRoutes.sort((a, b) => compareLex(a.runId, b.runId));
  passThroughMarkers.sort((a, b) => {
    const rCmp = compareLex(a.runId, b.runId);
    if (rCmp !== 0) return rCmp;
    const rsCmp = compareLex(a.riserId, b.riserId);
    if (rsCmp !== 0) return rsCmp;
    return compareLex(a.floorId, b.floorId);
  });

  const explainIndex: Record<string, ExplainCalculationCard> = {};
  for (const k of [...finalExplainCards.keys()].sort(compareLex)) {
    explainIndex[k] = finalExplainCards.get(k)!;
  }

  const outputs: GraphSolveOutputs = {
    routes: solvedRoutes,
    computed_edges: computedEdges,
    computed_wires: computedWires,
    pass_through_markers: passThroughMarkers,
    boxes: solvedBoxes,
    boards: solvedBoards,
    enclosures_din: solvedEnclosuresDin,
    bus_segments: solvedBusSegments,
    isolators: solvedIsolators,
    openings: solvedOpenings,
    bom,
    explain_index: explainIndex,
  };

  // [INV-04] Zero-cents invariant check on solver output
  const zeroCentsViolations = findZeroCentsViolations(outputs);
  if (zeroCentsViolations.length > 0) {
    throw new Error(`ZERO_CENTS_VIOLATION [GraphSolveOutputs]: ${zeroCentsViolations.join(', ')}`);
  }

  const hasBlocking = alerts.some((a) => a.blocking);
  const hasWarn = alerts.some((a) => a.severity === 'WARN');
  const status: GraphSolveStatus = hasBlocking ? 'BLOCKED' : hasWarn ? 'WARN' : 'OK';

  const outputHash = computeSnapshotPayloadHash({
    alerts,
    outputs,
    status,
  });

  return {
    solveId,
    projectId: input.projectId,
    rulesVersionId: input.rulesVersionId,
    solverVersion: SOLVER_VERSION,
    inputHash,
    outputHash,
    status,
    alerts,
    outputs,
    metrics: {
      vertexCount: vertices.size,
      edgeCount: internalEdges.length,
      activeClaimCount: activeOnlyClaims.length,
      csaIterations,
      ripUpIterations,
    },
  };
}
