// @invariant [INV-01], [INV-06], [INV-08]
import { z } from 'zod';

export const SNAPSHOT_SCHEMA_VERSION_V1 = 1 as const;

export const CONTRACT_IDS = [
  'CTR-01',
  'CTR-02',
  'CTR-03',
  'CTR-04',
  'CTR-05',
  'CTR-06',
  'CTR-07',
  'CTR-08',
] as const;
export const ContractIdSchema = z.enum(CONTRACT_IDS);
export type ContractId = z.infer<typeof ContractIdSchema>;

export const INSTALLATION_STAGES = [
  'STAGE_1_BOXES',
  'STAGE_2_CONTAINMENT',
  'STAGE_3_CABLING',
  'STAGE_4_DB_ENCLOSURES',
  'STAGE_5_SECOND_FIX',
  'STAGE_6_TESTING_EAC',
] as const;
export const InstallationStageSchema = z.enum(INSTALLATION_STAGES);
export type InstallationStage = z.infer<typeof InstallationStageSchema>;

export const TASK_ORIGIN_KINDS = [
  'BASE_CONTRACT',
  'EXTRA_WORK',
  'CLIENT_RECOVERY',
  'REWORK',
  'WARRANTY_DLP',
] as const;
export const TaskOriginKindSchema = z.enum(TASK_ORIGIN_KINDS);
export type TaskOriginKind = z.infer<typeof TaskOriginKindSchema>;

export const COST_CLASSES = [
  'MATERIAL_SUPPLY',
  'FIELD_LABOR',
  'ENGINEERING_SERVICE',
] as const;
export const CostClassSchema = z.enum(COST_CLASSES);
export type CostClass = z.infer<typeof CostClassSchema>;

export const APPROVAL_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
] as const;
export const ApprovalStatusSchema = z.enum(APPROVAL_STATUSES);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const EMPLOYEE_ROLES = [
  'Apr',
  'EM',
  'E',
  'AE',
  'EE',
  'ESTIMATOR',
  'SUPERVISOR',
  'DIRECTOR',
  'ACCOUNTANT',
] as const;
export const EmployeeRoleSchema = z.enum(EMPLOYEE_ROLES);
export type EmployeeRole = z.infer<typeof EmployeeRoleSchema>;

export const CY_VAT_CODES = [
  'ART_11B_REVERSE_CHARGE',
  'STANDARD_CY_19',
  'REDUCED_CY_5',
] as const;
export const CyVatCodeSchema = z.enum(CY_VAT_CODES);
export type CyVatCode = z.infer<typeof CyVatCodeSchema>;

export const CANCELLATION_STATUSES = [
  'ACTIVE',
  'CANCELLED_PRE_START',
  'ABANDONED_IN_PLACE',
] as const;
export const CancellationStatusSchema = z.enum(CANCELLATION_STATUSES);
export type CancellationStatus = z.infer<typeof CancellationStatusSchema>;

export const SIGNAL_SEVERITIES = [
  'HARD_BLOCK',
  'DECISION_SIGNAL',
  'SILENT_LEDGER_TAG',
] as const;
export const SignalSeveritySchema = z.enum(SIGNAL_SEVERITIES);
export type SignalSeverity = z.infer<typeof SignalSeveritySchema>;

export const NORM_MATURITY_STATUSES = ['SHADOW_RUN', 'LIVE_VALIDATED'] as const;
export const NormMaturityStatusSchema = z.enum(NORM_MATURITY_STATUSES);
export type NormMaturityStatus = z.infer<typeof NormMaturityStatusSchema>;

export const EMPLOYEE_TRUST_LEVELS = [
  'STANDARD_TRUST',
  'VERIFIED_TRUST',
  'HIGH_TRUST_BENCHMARK',
] as const;
export const EmployeeTrustLevelSchema = z.enum(EMPLOYEE_TRUST_LEVELS);
export type EmployeeTrustLevel = z.infer<typeof EmployeeTrustLevelSchema>;

export const PROJECT_STAND_DOWN_STATUSES = [
  'NORMAL_OPS',
  'SYNC_STALE_WARNING',
  'STAND_DOWN_ACTIVE',
  'STAND_DOWN_OVERRIDDEN',
] as const;
export const ProjectStandDownStatusSchema = z.enum(PROJECT_STAND_DOWN_STATUSES);
export type ProjectStandDownStatus = z.infer<typeof ProjectStandDownStatusSchema>;

export const NonEmptyStringSchema = z.string().trim().min(1);

// @invariant [INV-01]
// Safe JS integer schema: rejects floats, NaN, Infinity, and integers outside [MIN_SAFE_INTEGER, MAX_SAFE_INTEGER].
export const SafeIntSchema = z.number().int().safe();

// @invariant [INV-01]
// Strict integer cent codec: accepts bigint, safe integer number (from PostgreSQL jsonb, excluding -0),
// or canonical base-10 integer string ("0", "135000", "-450"); rejects "-0", leading zeros, "+100", floats, NaN, Infinity.
export const CentsBigIntSchema: z.ZodType<bigint, z.ZodTypeDef, unknown> = z
  .unknown()
  .superRefine((val, ctx) => {
    if (typeof val === 'bigint') return;
    if (typeof val === 'number' && Number.isSafeInteger(val) && !Object.is(val, -0)) return;
    if (typeof val === 'string' && /^(?:0|-?[1-9]\d*)$/.test(val)) return;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        'Expected integer bigint, safe integer number (not -0), or canonical base-10 integer string for *_cents',
    });
  })
  .transform((val): bigint => {
    if (typeof val === 'bigint') return val;
    if (typeof val === 'number') return BigInt(val);
    return BigInt(val as string);
  });

export const NonNegativeCentsBigIntSchema = CentsBigIntSchema.refine((v) => v >= 0n, {
  message: 'Expected non-negative *_cents >= 0n',
});

export const PositiveCentsBigIntSchema = CentsBigIntSchema.refine((v) => v > 0n, {
  message: 'Expected positive *_cents > 0n',
});

export const Bps0To10000Schema = SafeIntSchema.min(0).max(10000);
