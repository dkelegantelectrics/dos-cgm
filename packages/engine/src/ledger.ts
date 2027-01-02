// @invariant [INV-01], [INV-03], [INV-05], [INV-06]
// @contract [CTR-04], [CTR-06], [CTR-08]
import type { ApprovalStatus } from '@dos-cgm/snapshots';

export const LEDGER_BUCKETS = ['AVAILABLE', 'HELD', 'DEBT'] as const;
export type LedgerBucket = (typeof LEDGER_BUCKETS)[number];

export const LEDGER_TX_TYPES = [
  'BASE_ACCRUAL',
  'PIECE_EXCESS_AVAILABLE',
  'PIECE_EXCESS_HELD',
  'HOLD_RELEASE',
  'ESCROW_RELEASE',
  'ZERO_DEFECT_BONUS',
  'REWORK_DEDUCT',
  'REWORK_FUNDING_CREDIT',
  'BONUS_DEBT_OPEN',
  'BONUS_DEBT_RECOVERY',
  'DEBT_WRITE_OFF',
  'CALIBRATION_GRANT',
  'OVERTIME_APPROVED',
  'EOP_BONUS',
  'PAYOUT',
  'ADJUSTMENT_APPROVED',
] as const;

export type LedgerTxType = (typeof LEDGER_TX_TYPES)[number];

const PERIOD_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface EmployeeBucketBalances {
  readonly AVAILABLE: bigint;
  readonly HELD: bigint;
  readonly DEBT: bigint;
}

export interface LedgerTransaction {
  readonly id: string;
  readonly organizationId: string;
  readonly employeeId: string;
  readonly projectId: string | null;
  readonly originProjectId: string | null;
  readonly periodKey: string;
  readonly bucket: LedgerBucket;
  readonly txType: LedgerTxType;
  readonly amountCents: bigint;
  readonly sourceRef: string;
  readonly rulesVersionId: string;
  readonly reversesTransactionId: string | null;
  readonly status: ApprovalStatus;
  readonly reason: string | null;
}

export interface LedgerTransactionInput {
  readonly id: string;
  readonly organizationId?: string | undefined;
  readonly employeeId: string;
  readonly projectId?: string | null | undefined;
  readonly originProjectId?: string | null | undefined;
  readonly periodKey: string;
  readonly bucket: LedgerBucket;
  readonly txType: LedgerTxType;
  readonly amountCents: bigint;
  readonly sourceRef: string;
  readonly rulesVersionId: string;
  readonly reversesTransactionId?: string | null | undefined;
  readonly status?: ApprovalStatus | undefined;
  readonly reason?: string | null | undefined;
}

export interface LedgerState {
  readonly transactions: readonly LedgerTransaction[];
  readonly balancesByEmployee: ReadonlyMap<string, EmployeeBucketBalances>;
  readonly lockedPeriods: ReadonlySet<string>;
}

export class LedgerBucketInvariantError extends Error {
  readonly employeeId: string;
  readonly bucket: LedgerBucket;
  readonly resultingBalanceCents: bigint;
  readonly transactionId: string;

  constructor(params: {
    readonly employeeId: string;
    readonly bucket: LedgerBucket;
    readonly resultingBalanceCents: bigint;
    readonly transactionId: string;
  }) {
    super(
      `LEDGER_BUCKET_INVARIANT_VIOLATION: employee=${params.employeeId} bucket=${params.bucket} balance=${params.resultingBalanceCents.toString()} tx=${params.transactionId}`,
    );
    this.name = 'LedgerBucketInvariantError';
    this.employeeId = params.employeeId;
    this.bucket = params.bucket;
    this.resultingBalanceCents = params.resultingBalanceCents;
    this.transactionId = params.transactionId;
  }
}

export function createZeroBucketBalances(): EmployeeBucketBalances {
  return {
    AVAILABLE: 0n,
    HELD: 0n,
    DEBT: 0n,
  };
}

export function createEmptyLedgerState(): LedgerState {
  return {
    transactions: [],
    balancesByEmployee: new Map<string, EmployeeBucketBalances>(),
    lockedPeriods: new Set<string>(),
  };
}

export function getEmployeeBucketBalances(
  state: LedgerState,
  employeeId: string,
): EmployeeBucketBalances {
  return state.balancesByEmployee.get(employeeId) ?? createZeroBucketBalances();
}

export function getEmployeeBucketBalance(
  state: LedgerState,
  employeeId: string,
  bucket: LedgerBucket,
): bigint {
  return getEmployeeBucketBalances(state, employeeId)[bucket];
}

function assertValidPeriodKey(periodKey: string): void {
  if (!PERIOD_KEY_RE.test(periodKey)) {
    throw new Error(`INVALID_PERIOD_KEY:${periodKey}`);
  }
}

function validateTxSignAndRules(tx: LedgerTransaction): void {
  if (tx.id.trim().length === 0) {
    throw new Error('LEDGER_TX_ID_REQUIRED');
  }
  if (tx.employeeId.trim().length === 0) {
    throw new Error('LEDGER_EMPLOYEE_ID_REQUIRED');
  }
  if (tx.sourceRef.trim().length === 0) {
    throw new Error('LEDGER_SOURCE_REF_REQUIRED');
  }
  if (tx.rulesVersionId.trim().length === 0) {
    throw new Error('LEDGER_RULES_VERSION_REQUIRED');
  }
  assertValidPeriodKey(tx.periodKey);

  if (tx.bucket === 'DEBT' && tx.amountCents === 0n) {
    throw new Error(`LEDGER_ZERO_DEBT_TX_FORBIDDEN:${tx.id}`);
  }

  // Reversing (storno) entries intentionally invert the sign of the original transaction
  if (tx.reversesTransactionId !== null) {
    if (tx.reason === null || tx.reason.trim().length < 3) {
      throw new Error(`LEDGER_REVERSAL_REASON_REQUIRED:${tx.id}`);
    }
    return;
  }

  if (tx.txType === 'ADJUSTMENT_APPROVED') {
    if (tx.reason === null || tx.reason.trim().length < 3) {
      throw new Error(`LEDGER_ADJUSTMENT_REASON_REQUIRED:${tx.id}`);
    }
    return;
  }

  // Base protection & bucket routing invariants (03 §4.2, §4.3, [INV-05]):
  switch (tx.txType) {
    case 'BASE_ACCRUAL':
    case 'PIECE_EXCESS_AVAILABLE':
    case 'OVERTIME_APPROVED':
    case 'EOP_BONUS':
      if (tx.bucket !== 'AVAILABLE' || tx.amountCents < 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'PIECE_EXCESS_HELD':
      if (tx.bucket !== 'HELD' || tx.amountCents < 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'HOLD_RELEASE':
    case 'ESCROW_RELEASE':
      if (
        !(
          (tx.bucket === 'HELD' && tx.amountCents < 0n) ||
          (tx.bucket === 'AVAILABLE' && tx.amountCents > 0n)
        )
      ) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'ZERO_DEFECT_BONUS':
      if (
        !(
          (tx.bucket === 'HELD' && tx.amountCents !== 0n) ||
          (tx.bucket === 'AVAILABLE' && tx.amountCents >= 0n)
        )
      ) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'REWORK_DEDUCT':
      // Strictly HELD bucket only — never touches AVAILABLE base pay ([INV-05], 03 §4.3 #2)
      if (tx.bucket !== 'HELD' || tx.amountCents > 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'REWORK_FUNDING_CREDIT':
      if (tx.amountCents < 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'BONUS_DEBT_OPEN':
      if (tx.bucket !== 'DEBT' || tx.amountCents >= 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      if (tx.originProjectId === null || tx.originProjectId.trim().length === 0) {
        throw new Error(`LEDGER_DEBT_ORIGIN_PROJECT_REQUIRED:${tx.id}`);
      }
      break;
    case 'BONUS_DEBT_RECOVERY':
      if (
        !(
          (tx.bucket === 'AVAILABLE' && tx.amountCents < 0n) ||
          (tx.bucket === 'DEBT' && tx.amountCents > 0n)
        )
      ) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'DEBT_WRITE_OFF':
      if (tx.bucket !== 'DEBT' || tx.amountCents <= 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
    case 'CALIBRATION_GRANT':
      break;
    case 'PAYOUT':
      if (tx.bucket !== 'AVAILABLE' || tx.amountCents > 0n) {
        throw new Error(`LEDGER_INVALID_BUCKET_OR_SIGN:${tx.txType}:${tx.id}`);
      }
      break;
  }
}

function assertEmployeeBucketInvariants(
  employeeId: string,
  balances: EmployeeBucketBalances,
  txId: string,
): void {
  if (balances.AVAILABLE < 0n) {
    throw new LedgerBucketInvariantError({
      employeeId,
      bucket: 'AVAILABLE',
      resultingBalanceCents: balances.AVAILABLE,
      transactionId: txId,
    });
  }
  if (balances.HELD < 0n) {
    throw new LedgerBucketInvariantError({
      employeeId,
      bucket: 'HELD',
      resultingBalanceCents: balances.HELD,
      transactionId: txId,
    });
  }
  if (balances.DEBT > 0n) {
    throw new LedgerBucketInvariantError({
      employeeId,
      bucket: 'DEBT',
      resultingBalanceCents: balances.DEBT,
      transactionId: txId,
    });
  }
}

function collectActiveReworkDeductKeys(
  transactions: readonly LedgerTransaction[],
): Map<string, string> {
  const byTxId = new Map<string, string>();
  const activeByKey = new Map<string, string>();

  for (const t of transactions) {
    if (t.status !== 'APPROVED') {
      continue;
    }
    if (t.reversesTransactionId !== null) {
      const reversedKey = byTxId.get(t.reversesTransactionId);
      if (reversedKey !== undefined) {
        activeByKey.delete(reversedKey);
      }
      continue;
    }
    if (t.txType === 'REWORK_DEDUCT' && t.amountCents < 0n) {
      const key = `${t.employeeId}::${t.sourceRef.trim()}`;
      byTxId.set(t.id, key);
      activeByKey.set(key, t.id);
    }
  }
  return activeByKey;
}

export function hasActiveReworkDeductInLedger(
  state: LedgerState | undefined,
  employeeId: string,
  sourceRef: string,
): boolean {
  if (state === undefined) {
    return false;
  }
  const active = collectActiveReworkDeductKeys(state.transactions);
  return active.has(`${employeeId}::${sourceRef.trim()}`);
}

/**
 * Append-only sub-ledger state transition (`03 §4`, `[INV-01]`, `[INV-03]`, `[INV-05]`):
 * - Rejects duplicate IDs (no UPDATE / DELETE);
 * - Rejects duplicate `REWORK_DEDUCT` postings on the same `(employeeId, sourceRef)` (`DUPLICATE_REWORK_DEDUCT`);
 * - Rejects postings into frozen/locked periods (`HistoricalFreezeError`);
 * - Verifies `AVAILABLE >= 0n`, `HELD >= 0n`, and `DEBT <= 0n` after every single transaction.
 */
// @invariant [INV-01], [INV-03], [INV-05]
export function appendLedgerTransactions(
  state: LedgerState,
  txInputs: readonly LedgerTransactionInput[],
): LedgerState {
  if (txInputs.length === 0) {
    return state;
  }

  const seenIds = new Set<string>(state.transactions.map((t) => t.id));
  const byId = new Map<string, LedgerTransaction>(state.transactions.map((t) => [t.id, t]));
  const activeReworkDeducts = collectActiveReworkDeductKeys(state.transactions);
  const nextTransactions = [...state.transactions];
  const nextBalances = new Map<string, EmployeeBucketBalances>(state.balancesByEmployee);

  for (const raw of txInputs) {
    const isUnreversedApprovedReworkDeduct =
      raw.txType === 'REWORK_DEDUCT' &&
      (raw.reversesTransactionId === undefined || raw.reversesTransactionId === null) &&
      (raw.status ?? 'APPROVED') === 'APPROVED' &&
      raw.amountCents < 0n;

    if (isUnreversedApprovedReworkDeduct) {
      const rwkKey = `${raw.employeeId}::${raw.sourceRef.trim()}`;
      if (activeReworkDeducts.has(rwkKey)) {
        throw new Error(
          `DUPLICATE_REWORK_DEDUCT: employee=${raw.employeeId} sourceRef=${raw.sourceRef}`,
        );
      }
    }

    if (seenIds.has(raw.id)) {
      throw new Error(`LEDGER_APPEND_ONLY_DUPLICATE_ID:${raw.id}`);
    }
    if (state.lockedPeriods.has(raw.periodKey)) {
      throw new Error(`HistoricalFreezeError: period ${raw.periodKey} is LOCKED`);
    }

    const tx: LedgerTransaction = {
      id: raw.id,
      organizationId: raw.organizationId ?? 'ORG_DEFAULT',
      employeeId: raw.employeeId,
      projectId: raw.projectId ?? null,
      originProjectId: raw.originProjectId ?? null,
      periodKey: raw.periodKey,
      bucket: raw.bucket,
      txType: raw.txType,
      amountCents: raw.amountCents,
      sourceRef: raw.sourceRef,
      rulesVersionId: raw.rulesVersionId,
      reversesTransactionId: raw.reversesTransactionId ?? null,
      status: raw.status ?? 'APPROVED',
      reason: raw.reason ?? null,
    };

    validateTxSignAndRules(tx);

    if (tx.reversesTransactionId !== null) {
      const target = byId.get(tx.reversesTransactionId);
      if (target === undefined) {
        throw new Error(`LEDGER_REVERSAL_TARGET_NOT_FOUND:${tx.reversesTransactionId}`);
      }
      if (
        target.employeeId !== tx.employeeId ||
        target.bucket !== tx.bucket ||
        target.amountCents !== -tx.amountCents
      ) {
        throw new Error(`LEDGER_REVERSAL_MISMATCH:${tx.id}`);
      }
    }

    seenIds.add(tx.id);
    byId.set(tx.id, tx);
    nextTransactions.push(tx);

    if (tx.status === 'APPROVED') {
      if (tx.reversesTransactionId !== null) {
        const reversed = byId.get(tx.reversesTransactionId);
        if (reversed?.txType === 'REWORK_DEDUCT') {
          activeReworkDeducts.delete(
            `${reversed.employeeId}::${reversed.sourceRef.trim()}`,
          );
        }
      } else if (tx.txType === 'REWORK_DEDUCT' && tx.amountCents < 0n) {
        activeReworkDeducts.set(`${tx.employeeId}::${tx.sourceRef.trim()}`, tx.id);
      }

      const prev = nextBalances.get(tx.employeeId) ?? createZeroBucketBalances();
      const updated: EmployeeBucketBalances = {
        AVAILABLE:
          tx.bucket === 'AVAILABLE' ? prev.AVAILABLE + tx.amountCents : prev.AVAILABLE,
        HELD: tx.bucket === 'HELD' ? prev.HELD + tx.amountCents : prev.HELD,
        DEBT: tx.bucket === 'DEBT' ? prev.DEBT + tx.amountCents : prev.DEBT,
      };
      assertEmployeeBucketInvariants(tx.employeeId, updated, tx.id);
      nextBalances.set(tx.employeeId, updated);
    }
  }

  return {
    transactions: nextTransactions,
    balancesByEmployee: nextBalances,
    lockedPeriods: state.lockedPeriods,
  };
}

/**
 * Freezes a closed (`LOCKED` / `PAID`) accrual period against future mutations (`[INV-03]`).
 */
// @invariant [INV-03]
export function lockLedgerPeriod(state: LedgerState, periodKey: string): LedgerState {
  assertValidPeriodKey(periodKey);
  const nextLocked = new Set<string>(state.lockedPeriods);
  nextLocked.add(periodKey);
  return {
    transactions: state.transactions,
    balancesByEmployee: state.balancesByEmployee,
    lockedPeriods: nextLocked,
  };
}

export interface CreateReversalInput {
  readonly targetTransactionId: string;
  readonly reversalTransactionId: string;
  readonly periodKey: string;
  readonly sourceRef: string;
  readonly rulesVersionId: string;
  readonly reason: string;
}

/**
 * Appends an immutable compensating storno entry (`reversesTransactionId`) without mutating
 * or deleting historical ledger rows (`03 §4.1`, `[INV-03]`, `[INV-06]`).
 */
// @invariant [INV-03], [INV-06]
export function appendReversingLedgerTransaction(
  state: LedgerState,
  input: CreateReversalInput,
): LedgerState {
  const target = state.transactions.find((t) => t.id === input.targetTransactionId);
  if (target === undefined) {
    throw new Error(`LEDGER_REVERSAL_TARGET_NOT_FOUND:${input.targetTransactionId}`);
  }
  return appendLedgerTransactions(state, [
    {
      id: input.reversalTransactionId,
      organizationId: target.organizationId,
      employeeId: target.employeeId,
      projectId: target.projectId,
      originProjectId: target.originProjectId,
      periodKey: input.periodKey,
      bucket: target.bucket,
      txType: target.txType,
      amountCents: -target.amountCents,
      sourceRef: input.sourceRef,
      rulesVersionId: input.rulesVersionId,
      reversesTransactionId: target.id,
      status: 'APPROVED',
      reason: input.reason,
    },
  ]);
}

export interface ReleaseMilestoneHoldInput {
  readonly txIdPrefix: string;
  readonly organizationId?: string | undefined;
  readonly employeeId: string;
  readonly projectId: string;
  readonly accrualPeriodKey: string;
  readonly releasePeriodKey: string;
  readonly amountCents: bigint;
  readonly sourceRef: string;
  readonly rulesVersionId: string;
}

export interface ReleaseMilestoneHoldResult {
  readonly nextState: LedgerState;
  readonly releaseTxType: 'HOLD_RELEASE' | 'ESCROW_RELEASE';
  readonly releasedCents: bigint;
  readonly isIntraPeriodHoldRelease: boolean;
  readonly isPriorPeriodEscrowRelease: boolean;
  readonly transactions: readonly LedgerTransactionInput[];
}

/**
 * Releases Contour B milestone escrow (`03 §3.2, §3.3, §4.2`, `Rule A`):
 * - `releasePeriodKey === accrualPeriodKey` -> `HOLD_RELEASE` inside the open accrual month;
 * - `releasePeriodKey > accrualPeriodKey` -> `ESCROW_RELEASE` paid additively above `max(B_m, P_{m,avail})`.
 */
// @invariant [INV-01], [INV-03], [INV-05]
export function releaseMilestoneHold(
  state: LedgerState,
  input: ReleaseMilestoneHoldInput,
): ReleaseMilestoneHoldResult {
  assertValidPeriodKey(input.accrualPeriodKey);
  assertValidPeriodKey(input.releasePeriodKey);

  if (input.releasePeriodKey < input.accrualPeriodKey) {
    throw new Error(
      `INVALID_RELEASE_PERIOD_BEFORE_ACCRUAL:${input.releasePeriodKey}<${input.accrualPeriodKey}`,
    );
  }
  if (input.amountCents < 0n) {
    throw new RangeError('RELEASE_AMOUNT_MUST_BE_NON_NEGATIVE');
  }

  const isIntraPeriod = input.releasePeriodKey === input.accrualPeriodKey;
  const releaseTxType: 'HOLD_RELEASE' | 'ESCROW_RELEASE' = isIntraPeriod
    ? 'HOLD_RELEASE'
    : 'ESCROW_RELEASE';

  if (input.amountCents === 0n) {
    return {
      nextState: state,
      releaseTxType,
      releasedCents: 0n,
      isIntraPeriodHoldRelease: isIntraPeriod,
      isPriorPeriodEscrowRelease: !isIntraPeriod,
      transactions: [],
    };
  }

  const txs: readonly LedgerTransactionInput[] = [
    {
      id: `${input.txIdPrefix}-HELD`,
      organizationId: input.organizationId,
      employeeId: input.employeeId,
      projectId: input.projectId,
      periodKey: input.releasePeriodKey,
      bucket: 'HELD',
      txType: releaseTxType,
      amountCents: -input.amountCents,
      sourceRef: input.sourceRef,
      rulesVersionId: input.rulesVersionId,
    },
    {
      id: `${input.txIdPrefix}-AVAIL`,
      organizationId: input.organizationId,
      employeeId: input.employeeId,
      projectId: input.projectId,
      periodKey: input.releasePeriodKey,
      bucket: 'AVAILABLE',
      txType: releaseTxType,
      amountCents: input.amountCents,
      sourceRef: input.sourceRef,
      rulesVersionId: input.rulesVersionId,
    },
  ];

  const nextState = appendLedgerTransactions(state, txs);
  return {
    nextState,
    releaseTxType,
    releasedCents: input.amountCents,
    isIntraPeriodHoldRelease: isIntraPeriod,
    isPriorPeriodEscrowRelease: !isIntraPeriod,
    transactions: txs,
  };
}
