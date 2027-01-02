// @invariant [INV-01], [INV-03], [INV-06], [INV-08]
// @contract [CTR-02], [CTR-06], [CTR-08]
// @contract-role [CTR-02], [CTR-06], [CTR-08] consumer
import {
  INSTALLATION_STAGES,
  type ApprovalStatus,
  type BudgetAllocationLine,
  type BudgetAllocationSnapshot,
  type CancellationStatus,
  type CostClass,
  type EmployeeRole,
  type InstallationStage,
  type RulesParameters,
  type SignalSeverity,
} from '@dos-cgm/snapshots';
import { floorBps, roundHalfUpPos } from './math.js';
import {
  assertDirectorApproval,
  resolveDirectorApprovalMeta,
  type DirectorApprovalMeta,
} from './rules.js';

export const POCKET_KEYS = [
  'P0_MATERIALS',
  'P1_BWP',
  'P2_MOTIVATION',
  'P3_BUFFER_AWP',
  'P4_TAXES',
  'P5_ENG_SUPERVISION',
  'P6_COMPANY_EXPENSES',
  'P7_MARGIN',
] as const;

export type PocketKey = (typeof POCKET_KEYS)[number];

export interface PocketVector {
  readonly P0_MATERIALS: bigint;
  readonly P1_BWP: bigint;
  readonly P2_MOTIVATION: bigint;
  readonly P3_BUFFER_AWP: bigint;
  readonly P4_TAXES: bigint;
  readonly P5_ENG_SUPERVISION: bigint;
  readonly P6_COMPANY_EXPENSES: bigint;
  readonly P7_MARGIN: bigint;
}

export type MotivationByStage = Readonly<Record<InstallationStage, bigint>>;

export interface EngineSignal {
  readonly code: string;
  readonly severity: SignalSeverity;
  readonly detail: string;
}

export interface DirectorLineOverride {
  readonly approvedByDirector?: boolean | undefined;
  readonly approvedByEmployeeId?: string | undefined;
  readonly approved_by_employee_id?: string | undefined;
  readonly actorRole?: EmployeeRole | undefined;
  readonly actor_role?: EmployeeRole | undefined;
  readonly status?: ApprovalStatus | undefined;
  readonly reason: string;
}

export interface CamelQuoteLinePocketInput {
  readonly lineId: string;
  readonly costClass: CostClass;
  readonly stage: InstallationStage | null;
  readonly clientPriceCents: bigint;
  readonly materialPurchaseCents: bigint;
  readonly seededNormMinutesTenths: number;
  readonly clientSupplied?: boolean | undefined;
  readonly cancellationStatus?: CancellationStatus | undefined;
}

export type QuoteLinePocketInput = CamelQuoteLinePocketInput | BudgetAllocationLine;

export interface LinePocketAllocationResult {
  readonly lineId: string;
  readonly costClass: CostClass;
  readonly stage: InstallationStage | null;
  readonly clientPriceCents: bigint;
  readonly materialPurchaseCents: bigint;
  readonly seededNormMinutesTenths: number;
  readonly clientSupplied: boolean;
  readonly normLaborValueCents: bigint;
  readonly pockets: PocketVector;
  readonly blocksQuoteFreeze: boolean;
  readonly directorOverrideReason: string | null;
  readonly signals: readonly EngineSignal[];
}

export interface ProjectBudgetState {
  readonly projectId: string;
  readonly quoteVersionId: string;
  readonly grossLinesCents: bigint;
  readonly discountCents: bigint;
  readonly netRevenueCents: bigint;
  readonly pockets: PocketVector;
  readonly motivationByStage: MotivationByStage;
  readonly lineAllocations: readonly LinePocketAllocationResult[];
  readonly blocksQuoteFreeze: boolean;
  readonly signals: readonly EngineSignal[];
}

export function createZeroPocketVector(): PocketVector {
  return {
    P0_MATERIALS: 0n,
    P1_BWP: 0n,
    P2_MOTIVATION: 0n,
    P3_BUFFER_AWP: 0n,
    P4_TAXES: 0n,
    P5_ENG_SUPERVISION: 0n,
    P6_COMPANY_EXPENSES: 0n,
    P7_MARGIN: 0n,
  };
}

export function createZeroMotivationByStage(): Record<InstallationStage, bigint> {
  return {
    STAGE_1_BOXES: 0n,
    STAGE_2_CONTAINMENT: 0n,
    STAGE_3_CABLING: 0n,
    STAGE_4_DB_ENCLOSURES: 0n,
    STAGE_5_SECOND_FIX: 0n,
    STAGE_6_TESTING_EAC: 0n,
  };
}

export function sumPocketVector(p: PocketVector): bigint {
  return (
    p.P0_MATERIALS +
    p.P1_BWP +
    p.P2_MOTIVATION +
    p.P3_BUFFER_AWP +
    p.P4_TAXES +
    p.P5_ENG_SUPERVISION +
    p.P6_COMPANY_EXPENSES +
    p.P7_MARGIN
  );
}

export function addPocketVectors(a: PocketVector, b: PocketVector): PocketVector {
  return {
    P0_MATERIALS: a.P0_MATERIALS + b.P0_MATERIALS,
    P1_BWP: a.P1_BWP + b.P1_BWP,
    P2_MOTIVATION: a.P2_MOTIVATION + b.P2_MOTIVATION,
    P3_BUFFER_AWP: a.P3_BUFFER_AWP + b.P3_BUFFER_AWP,
    P4_TAXES: a.P4_TAXES + b.P4_TAXES,
    P5_ENG_SUPERVISION: a.P5_ENG_SUPERVISION + b.P5_ENG_SUPERVISION,
    P6_COMPANY_EXPENSES: a.P6_COMPANY_EXPENSES + b.P6_COMPANY_EXPENSES,
    P7_MARGIN: a.P7_MARGIN + b.P7_MARGIN,
  };
}

interface NormalizedQuoteLine {
  readonly lineId: string;
  readonly costClass: CostClass;
  readonly stage: InstallationStage | null;
  readonly clientPriceCents: bigint;
  readonly materialPurchaseCents: bigint;
  readonly seededNormMinutesTenths: number;
  readonly clientSupplied: boolean;
  readonly cancellationStatus: CancellationStatus;
}

function normalizeLineInput(line: QuoteLinePocketInput): NormalizedQuoteLine {
  if ('line_id' in line) {
    return {
      lineId: line.line_id,
      costClass: line.cost_class,
      stage: line.stage,
      clientPriceCents: line.client_price_cents,
      materialPurchaseCents: line.material_purchase_cents,
      seededNormMinutesTenths: line.seeded_norm_minutes_tenths,
      clientSupplied: line.client_supplied,
      cancellationStatus: line.cancellation_status ?? 'ACTIVE',
    };
  }
  return {
    lineId: line.lineId,
    costClass: line.costClass,
    stage: line.stage,
    clientPriceCents: line.clientPriceCents,
    materialPurchaseCents: line.materialPurchaseCents,
    seededNormMinutesTenths: line.seededNormMinutesTenths,
    clientSupplied: line.clientSupplied ?? false,
    cancellationStatus: line.cancellationStatus ?? 'ACTIVE',
  };
}

function isValidDirectorOverride(override?: DirectorLineOverride): override is DirectorLineOverride {
  if (override === undefined) {
    return false;
  }
  if (typeof override.reason !== 'string' || override.reason.trim().length < 3) {
    return false;
  }
  if (override.approvedByDirector === false) {
    return false;
  }
  const role = override.actorRole ?? override.actor_role;
  if (role !== undefined && role !== 'DIRECTOR') {
    return false;
  }
  if (override.status !== undefined && override.status !== 'APPROVED') {
    return false;
  }
  const empId = override.approvedByEmployeeId ?? override.approved_by_employee_id;
  if (empId !== undefined && empId.trim().length === 0) {
    return false;
  }
  return (
    override.approvedByDirector === true ||
    (role === 'DIRECTOR' && (override.status === undefined || override.status === 'APPROVED'))
  );
}

function extractEmbeddedLineOverride(rawLine: QuoteLinePocketInput): DirectorLineOverride | undefined {
  if ('line_id' in rawLine) {
    const emb = rawLine.negative_contribution_override;
    if (emb !== undefined && emb !== null) {
      return {
        approvedByDirector: emb.actor_role === 'DIRECTOR' && emb.status === 'APPROVED',
        approvedByEmployeeId: emb.approved_by_employee_id,
        actorRole: emb.actor_role,
        status: emb.status,
        reason: emb.reason,
      };
    }
  }
  return undefined;
}

/**
 * Allocates a single quote line into `0. Materials + 7 Operational Pockets` (03 §2.4, [INV-01], [INV-08]).
 * Enforces `NEGATIVE_LINE_CONTRIBUTION` hard block whenever `Rest < 0n` unless explicitly overridden by `DIRECTOR`.
 */
// @contract [CTR-02], [CTR-08]
// @invariant [INV-01], [INV-06], [INV-08]
export function allocateQuoteLineToPockets(
  rawLine: QuoteLinePocketInput,
  rules: RulesParameters,
  directorOverride?: DirectorLineOverride,
): LinePocketAllocationResult {
  const line = normalizeLineInput(rawLine);
  const effectiveDirectorOverride = directorOverride ?? extractEmbeddedLineOverride(rawLine);

  if (line.clientPriceCents < 0n) {
    throw new RangeError(`NEGATIVE_CLIENT_PRICE:${line.lineId}`);
  }
  if (line.materialPurchaseCents < 0n) {
    throw new RangeError(`NEGATIVE_MATERIAL_PURCHASE:${line.lineId}`);
  }
  if (
    !Number.isSafeInteger(line.seededNormMinutesTenths) ||
    line.seededNormMinutesTenths < 0
  ) {
    throw new RangeError(`INVALID_NORM_MINUTES_TENTHS:${line.lineId}`);
  }

  const C = line.clientPriceCents;
  let V = 0n;
  let P0 = 0n;
  let P1 = 0n;
  let P2 = 0n;
  let P3 = 0n;
  let P4 = 0n;
  let P5 = 0n;
  let rest = 0n;
  let positiveRestP6Bps = rules.overhead_to_p6_bps;

  if (line.costClass === 'FIELD_LABOR') {
    if (line.stage === null) {
      throw new Error(`FIELD_LABOR_STAGE_REQUIRED:${line.lineId}`);
    }
    if (line.materialPurchaseCents !== 0n) {
      throw new Error(`FIELD_LABOR_MATERIAL_PURCHASE_FORBIDDEN:${line.lineId}`);
    }
    if (line.clientSupplied) {
      throw new Error(`FIELD_LABOR_CANNOT_BE_CLIENT_SUPPLIED:${line.lineId}`);
    }

    V = roundHalfUpPos(BigInt(line.seededNormMinutesTenths) * rules.standard_hour_rate_cents, 600n);
    P1 = floorBps(V, rules.bwp_share_of_norm_bps);
    P2 = floorBps(V, rules.motivation_share_of_norm_bps);
    P3 = floorBps(V, rules.buffer_bps);
    P5 = floorBps(V, rules.supervision_bps);
    P4 = floorBps(P1 + P2 + P5, rules.employer_burden_bps);
    rest = C - (P1 + P2 + P3 + P4 + P5);
    positiveRestP6Bps = rules.overhead_to_p6_bps;
  } else if (line.costClass === 'ENGINEERING_SERVICE') {
    if (line.seededNormMinutesTenths !== 0) {
      throw new Error(`ENGINEERING_SERVICE_NORM_FORBIDDEN:${line.lineId}`);
    }
    if (line.materialPurchaseCents !== 0n) {
      throw new Error(`ENGINEERING_SERVICE_MATERIAL_FORBIDDEN:${line.lineId}`);
    }
    if (line.clientSupplied) {
      throw new Error(`ENGINEERING_SERVICE_CANNOT_BE_CLIENT_SUPPLIED:${line.lineId}`);
    }

    P5 = floorBps(C, rules.eng_service_p5_bps);
    P4 = floorBps(P5, rules.employer_burden_bps);
    rest = C - P4 - P5;
    positiveRestP6Bps = rules.overhead_to_p6_bps;
  } else {
    // MATERIAL_SUPPLY
    if (line.seededNormMinutesTenths !== 0) {
      throw new Error(`MATERIAL_SUPPLY_NORM_FORBIDDEN:${line.lineId}`);
    }
    if (line.clientSupplied) {
      if (line.clientPriceCents !== 0n || line.materialPurchaseCents !== 0n) {
        throw new Error(`CLIENT_SUPPLIED_MUST_HAVE_ZERO_CENTS:${line.lineId}`);
      }
      return {
        lineId: line.lineId,
        costClass: line.costClass,
        stage: line.stage,
        clientPriceCents: 0n,
        materialPurchaseCents: 0n,
        seededNormMinutesTenths: 0,
        clientSupplied: true,
        normLaborValueCents: 0n,
        pockets: createZeroPocketVector(),
        blocksQuoteFreeze: false,
        directorOverrideReason: null,
        signals: [],
      };
    }

    P0 = line.materialPurchaseCents;
    rest = C - P0;
    positiveRestP6Bps = rules.markup_to_p6_bps;
  }

  let P6 = 0n;
  let P7 = 0n;
  let blocksQuoteFreeze = false;
  let directorOverrideReason: string | null = null;
  const signals: EngineSignal[] = [];

  if (rest < 0n) {
    P6 = 0n;
    P7 = rest;
    if (isValidDirectorOverride(effectiveDirectorOverride)) {
      blocksQuoteFreeze = false;
      directorOverrideReason = effectiveDirectorOverride.reason.trim();
    } else {
      blocksQuoteFreeze = true;
      signals.push({
        code: 'NEGATIVE_LINE_CONTRIBUTION',
        severity: 'HARD_BLOCK',
        detail: `Line '${line.lineId}' (${line.costClass}) has negative residual Rest=${rest.toString()} cents`,
      });
    }
  } else {
    P6 = floorBps(rest, positiveRestP6Bps);
    P7 = rest - P6;
  }

  const pockets: PocketVector = {
    P0_MATERIALS: P0,
    P1_BWP: P1,
    P2_MOTIVATION: P2,
    P3_BUFFER_AWP: P3,
    P4_TAXES: P4,
    P5_ENG_SUPERVISION: P5,
    P6_COMPANY_EXPENSES: P6,
    P7_MARGIN: P7,
  };

  if (sumPocketVector(pockets) !== C) {
    throw new Error(`BUDGET_NOT_BALANCED: line '${line.lineId}' sum !== clientPriceCents`);
  }

  return {
    lineId: line.lineId,
    costClass: line.costClass,
    stage: line.stage,
    clientPriceCents: C,
    materialPurchaseCents: line.materialPurchaseCents,
    seededNormMinutesTenths: line.seededNormMinutesTenths,
    clientSupplied: line.clientSupplied,
    normLaborValueCents: V,
    pockets,
    blocksQuoteFreeze,
    directorOverrideReason,
    signals,
  };
}

export interface BuildProjectBudgetOptions {
  readonly lineOverrides?:
    | ReadonlyMap<string, DirectorLineOverride>
    | Readonly<Record<string, DirectorLineOverride>>
    | undefined;
  readonly negativeContributionOverrides?:
    | ReadonlyMap<string, DirectorLineOverride>
    | Readonly<Record<string, DirectorLineOverride>>
    | undefined;
}

function lookupOverrideSource(
  source:
    | ReadonlyMap<string, DirectorLineOverride>
    | Readonly<Record<string, DirectorLineOverride>>
    | undefined,
  lineId: string,
): DirectorLineOverride | undefined {
  if (source === undefined) {
    return undefined;
  }
  if (source instanceof Map) {
    return source.get(lineId);
  }
  const rec = source as Readonly<Record<string, DirectorLineOverride>>;
  return rec[lineId];
}

function lookupLineOverride(
  opts: BuildProjectBudgetOptions | undefined,
  lineId: string,
): DirectorLineOverride | undefined {
  return (
    lookupOverrideSource(opts?.lineOverrides, lineId) ??
    lookupOverrideSource(opts?.negativeContributionOverrides, lineId)
  );
}

export function assertProjectBudgetBalanced(state: ProjectBudgetState): void {
  const pocketSum = sumPocketVector(state.pockets);
  if (pocketSum !== state.netRevenueCents) {
    throw new Error(
      `BUDGET_NOT_BALANCED: pockets sum ${pocketSum.toString()} !== netRevenueCents ${state.netRevenueCents.toString()}`,
    );
  }
  let stageMotivationSum = 0n;
  for (const st of INSTALLATION_STAGES) {
    stageMotivationSum += state.motivationByStage[st];
  }
  if (stageMotivationSum !== state.pockets.P2_MOTIVATION) {
    throw new Error(
      `MOTIVATION_STAGE_SUBPOCKETS_IMBALANCED: stage sum ${stageMotivationSum.toString()} !== P2 ${state.pockets.P2_MOTIVATION.toString()}`,
    );
  }
}

/**
 * Builds the `0 + 7 Pockets` project budget state from `[CTR-02]` `BudgetAllocationSnapshot`,
 * isolating `P2_MOTIVATION` 1:1 by `installation_stage` and deducting `DIRECTOR_DISCOUNT`
 * strictly from `P7_MARGIN` (03 §2.4–2.7).
 */
// @contract [CTR-02], [CTR-08]
// @invariant [INV-01], [INV-06], [INV-08]
export function buildProjectBudgetFromSnapshot(
  snapshot: BudgetAllocationSnapshot,
  rules: RulesParameters,
  opts?: BuildProjectBudgetOptions,
): ProjectBudgetState {
  let pockets = createZeroPocketVector();
  const motivationByStage = createZeroMotivationByStage();
  const lineAllocations: LinePocketAllocationResult[] = [];
  const signals: EngineSignal[] = [];
  let grossLinesCents = 0n;
  let blocksQuoteFreeze = false;

  for (const line of snapshot.lines) {
    if (line.cancellation_status === 'CANCELLED_PRE_START') {
      continue;
    }
    const override = lookupLineOverride(opts, line.line_id);
    const allocated = allocateQuoteLineToPockets(line, rules, override);
    lineAllocations.push(allocated);
    grossLinesCents += allocated.clientPriceCents;
    pockets = addPocketVectors(pockets, allocated.pockets);

    if (allocated.pockets.P2_MOTIVATION !== 0n) {
      if (allocated.stage === null) {
        throw new Error(`MOTIVATION_WITHOUT_STAGE:${allocated.lineId}`);
      }
      motivationByStage[allocated.stage] += allocated.pockets.P2_MOTIVATION;
    }
    if (allocated.blocksQuoteFreeze) {
      blocksQuoteFreeze = true;
    }
    signals.push(...allocated.signals);
  }

  let discountCents = 0n;
  for (const adj of snapshot.adjustments) {
    if (adj.amount_cents < 0n) {
      throw new RangeError('NEGATIVE_DISCOUNT_AMOUNT');
    }
    if (adj.amount_cents > 0n && adj.reason.trim().length < 3) {
      throw new Error('DIRECTOR_DISCOUNT_REASON_REQUIRED');
    }
    discountCents += adj.amount_cents;
  }

  const preDiscountMarginCents = pockets.P7_MARGIN;
  if (discountCents > 0n) {
    pockets = {
      ...pockets,
      P7_MARGIN: pockets.P7_MARGIN - discountCents,
    };
    if (discountCents > preDiscountMarginCents || pockets.P7_MARGIN < 0n) {
      blocksQuoteFreeze = true;
      signals.push({
        code: 'DISCOUNT_EXCEEDS_PROJECT_MARGIN',
        severity: 'HARD_BLOCK',
        detail: `DIRECTOR_DISCOUNT ${discountCents.toString()} cents exceeds pre-discount P7_MARGIN ${preDiscountMarginCents.toString()} cents (resulting P7_MARGIN=${pockets.P7_MARGIN.toString()} cents)`,
      });
    }
  }

  const netRevenueCents = grossLinesCents - discountCents;
  const state: ProjectBudgetState = {
    projectId: snapshot.project_id,
    quoteVersionId: snapshot.quote_version_id,
    grossLinesCents,
    discountCents,
    netRevenueCents,
    pockets,
    motivationByStage,
    lineAllocations,
    blocksQuoteFreeze,
    signals,
  };

  assertProjectBudgetBalanced(state);
  return state;
}

/**
 * Appends approved variation (`EXTRA_WORK`) or `CLIENT_RECOVERY` lines onto an active project budget
 * using the exact line formulas of 03 §2.4 & §2.8 while preserving global cent conservation.
 */
// @invariant [INV-01], [INV-08]
export function appendApprovedLinesToBudget(
  budgetState: ProjectBudgetState,
  lines: readonly QuoteLinePocketInput[],
  rules: RulesParameters,
  opts?: BuildProjectBudgetOptions,
): ProjectBudgetState {
  let pockets = budgetState.pockets;
  const motivationByStage: Record<InstallationStage, bigint> = {
    ...budgetState.motivationByStage,
  };
  const lineAllocations = [...budgetState.lineAllocations];
  const signals = [...budgetState.signals];
  let grossLinesCents = budgetState.grossLinesCents;
  let blocksQuoteFreeze = budgetState.blocksQuoteFreeze;

  for (const rawLine of lines) {
    const norm = normalizeLineInput(rawLine);
    if (norm.cancellationStatus === 'CANCELLED_PRE_START') {
      continue;
    }
    const override = lookupLineOverride(opts, norm.lineId);
    const allocated = allocateQuoteLineToPockets(norm, rules, override);
    lineAllocations.push(allocated);
    grossLinesCents += allocated.clientPriceCents;
    pockets = addPocketVectors(pockets, allocated.pockets);

    if (allocated.pockets.P2_MOTIVATION !== 0n) {
      if (allocated.stage === null) {
        throw new Error(`MOTIVATION_WITHOUT_STAGE:${allocated.lineId}`);
      }
      motivationByStage[allocated.stage] += allocated.pockets.P2_MOTIVATION;
    }
    if (allocated.blocksQuoteFreeze) {
      blocksQuoteFreeze = true;
    }
    signals.push(...allocated.signals);
  }

  const nextState: ProjectBudgetState = {
    ...budgetState,
    grossLinesCents,
    netRevenueCents: grossLinesCents - budgetState.discountCents,
    pockets,
    motivationByStage,
    lineAllocations,
    blocksQuoteFreeze,
    signals,
  };

  assertProjectBudgetBalanced(nextState);
  return nextState;
}

export interface CalibrationGrantInput {
  readonly stage: InstallationStage;
  readonly grantNormMinutesTenths: number;
  readonly amountCents: bigint;
  readonly approvedByDirector?: boolean | undefined;
  readonly approvedByRole?: EmployeeRole | undefined;
  readonly approvalStatus?: ApprovalStatus | undefined;
  readonly directorApproval?: DirectorApprovalMeta | undefined;
  readonly reason: string;
}

/**
 * Transfers `amountCents` from `P3_BUFFER_AWP` to `P2_MOTIVATION[stage]` upon explicit `DIRECTOR`
 * approval without altering `netRevenueCents` (03 §2.8, [INV-06]).
 */
// @invariant [INV-01], [INV-06], [INV-08]
export function applyCalibrationGrant(
  budgetState: ProjectBudgetState,
  grant: CalibrationGrantInput,
): ProjectBudgetState {
  assertDirectorApproval(
    resolveDirectorApprovalMeta({
      directorApproval: grant.directorApproval,
      status: grant.approvalStatus,
      actorRole: grant.approvedByRole,
      reason: grant.reason,
      approvedFlag: grant.approvedByDirector,
    }),
    'CALIBRATION_GRANT_DIRECTOR_APPROVAL_REQUIRED',
  );
  if (
    !Number.isSafeInteger(grant.grantNormMinutesTenths) ||
    grant.grantNormMinutesTenths <= 0
  ) {
    throw new RangeError('CALIBRATION_GRANT_NORM_MUST_BE_POSITIVE');
  }
  if (grant.amountCents <= 0n) {
    throw new RangeError('CALIBRATION_GRANT_AMOUNT_MUST_BE_POSITIVE');
  }
  if (grant.amountCents > budgetState.pockets.P3_BUFFER_AWP) {
    throw new Error('CALIBRATION_GRANT_EXCEEDS_BUFFER');
  }

  const nextPockets: PocketVector = {
    ...budgetState.pockets,
    P2_MOTIVATION: budgetState.pockets.P2_MOTIVATION + grant.amountCents,
    P3_BUFFER_AWP: budgetState.pockets.P3_BUFFER_AWP - grant.amountCents,
  };

  const nextMotivationByStage: Record<InstallationStage, bigint> = {
    ...budgetState.motivationByStage,
    [grant.stage]: budgetState.motivationByStage[grant.stage] + grant.amountCents,
  };

  const nextState: ProjectBudgetState = {
    ...budgetState,
    pockets: nextPockets,
    motivationByStage: nextMotivationByStage,
  };

  assertProjectBudgetBalanced(nextState);
  return nextState;
}

export type CorporateAndPostProjectCostInput =
  | {
      readonly kind: 'WARRANTY_DLP';
      readonly originProjectId: string;
      readonly periodKey: string;
      readonly directLaborCents: bigint;
      readonly materialCents: bigint;
    }
  | {
      readonly kind: 'STANDARD_CONTRIBUTION';
      readonly employeeId: string;
      readonly employeeRole?: EmployeeRole | undefined;
      readonly periodKey: string;
      readonly amountCents: bigint;
      readonly approvalStatus: ApprovalStatus;
      readonly approvedByRole: EmployeeRole;
      readonly reason: string;
    }
  | {
      readonly kind: 'LEARNING_INCENTIVE';
      readonly employeeId: string;
      readonly employeeRole: EmployeeRole;
      readonly learningIncentiveEligible: boolean;
      readonly periodKey: string;
      readonly amountCents: bigint;
      readonly approvalStatus: ApprovalStatus;
      readonly approvedByRole: EmployeeRole;
      readonly reason: string;
    };

export interface CorporateCostRoutingResult {
  readonly kind: CorporateAndPostProjectCostInput['kind'];
  readonly targetCorporatePocket: 'P6_COMPANY_EXPENSES' | 'P7_MARGIN';
  readonly directAmountCents: bigint;
  readonly employerBurdenCents: bigint;
  readonly materialCents: bigint;
  readonly totalCorporateChargeCents: bigint;
  readonly originProjectBudgetMutationCents: 0n;
  readonly projectMotivationMutationCents: 0n;
  readonly projectBufferMutationCents: 0n;
  readonly signals: readonly EngineSignal[];
}

/**
 * Routes post-project `WARRANTY_DLP` costs directly to current-period corporate `P7_MARGIN`
 * (`0` cents mutation on `originProjectId`, `[INV-03]`) and Stage 7 `STANDARD_CONTRIBUTION` /
 * `LEARNING_INCENTIVE` (`Apr`/`EM`) strictly to corporate `P6_COMPANY_EXPENSES` (03 §2.8, [INV-06]).
 */
// @contract [CTR-06], [CTR-08]
// @invariant [INV-01], [INV-03], [INV-06], [INV-08]
export function routeCorporateAndPostProjectCosts(
  input: CorporateAndPostProjectCostInput,
  rules: RulesParameters,
): CorporateCostRoutingResult {
  if (input.kind === 'WARRANTY_DLP') {
    if (input.originProjectId.trim().length === 0) {
      throw new Error('WARRANTY_ORIGIN_PROJECT_REQUIRED');
    }
    if (input.directLaborCents < 0n || input.materialCents < 0n) {
      throw new RangeError('WARRANTY_NEGATIVE_COST_FORBIDDEN');
    }
    if (input.directLaborCents + input.materialCents === 0n) {
      throw new RangeError('WARRANTY_ZERO_COST_FORBIDDEN');
    }

    const employerBurdenCents = floorBps(input.directLaborCents, rules.employer_burden_bps);
    const totalCorporateChargeCents =
      input.directLaborCents + employerBurdenCents + input.materialCents;

    return {
      kind: 'WARRANTY_DLP',
      targetCorporatePocket: 'P7_MARGIN',
      directAmountCents: input.directLaborCents,
      employerBurdenCents,
      materialCents: input.materialCents,
      totalCorporateChargeCents,
      originProjectBudgetMutationCents: 0n,
      projectMotivationMutationCents: 0n,
      projectBufferMutationCents: 0n,
      signals: [
        {
          code: 'POST_PROJECT_WARRANTY_COST',
          severity: 'SILENT_LEDGER_TAG',
          detail: `originProjectId=${input.originProjectId.trim()} totalCents=${totalCorporateChargeCents.toString()}`,
        },
      ],
    };
  }

  // Human-in-the-Loop gate ([INV-06]): DIRECTOR + APPROVED + mandatory reason
  if (
    input.approvalStatus !== 'APPROVED' ||
    input.approvedByRole !== 'DIRECTOR' ||
    input.reason.trim().length < 3
  ) {
    throw new Error('DIRECTOR_APPROVAL_AND_REASON_REQUIRED');
  }
  if (input.amountCents <= 0n) {
    throw new RangeError('CORPORATE_AWARD_AMOUNT_MUST_BE_POSITIVE');
  }

  if (input.kind === 'LEARNING_INCENTIVE') {
    const eligibleRole = input.employeeRole === 'Apr' || input.employeeRole === 'EM';
    if (!eligibleRole || !input.learningIncentiveEligible) {
      throw new Error('LEARNING_INCENTIVE_INELIGIBLE_ROLE');
    }
  }

  const employerBurdenCents = floorBps(input.amountCents, rules.employer_burden_bps);

  return {
    kind: input.kind,
    targetCorporatePocket: 'P6_COMPANY_EXPENSES',
    directAmountCents: input.amountCents,
    employerBurdenCents,
    materialCents: 0n,
    totalCorporateChargeCents: input.amountCents + employerBurdenCents,
    originProjectBudgetMutationCents: 0n,
    projectMotivationMutationCents: 0n,
    projectBufferMutationCents: 0n,
    signals: [],
  };
}
