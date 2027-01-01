// @invariant [INV-01], [INV-03], [INV-04]
// @contract [CTR-01], [CTR-02], [CTR-03], [CTR-04], [CTR-05], [CTR-06], [CTR-07], [CTR-08]

export const SNAPSHOT_SCHEMA_VERSION_V1 = 1 as const;

export type ContractId =
  | 'CTR-01'
  | 'CTR-02'
  | 'CTR-03'
  | 'CTR-04'
  | 'CTR-05'
  | 'CTR-06'
  | 'CTR-07'
  | 'CTR-08';

export type InstallationStage =
  | 'STAGE_1_BOXES'
  | 'STAGE_2_CONTAINMENT'
  | 'STAGE_3_CABLING'
  | 'STAGE_4_DB_ENCLOSURES'
  | 'STAGE_5_SECOND_FIX'
  | 'STAGE_6_TESTING_EAC';

export type CostClass = 'MATERIAL_SUPPLY' | 'FIELD_LABOR' | 'ENGINEERING_SERVICE';

export type EmployeeRole =
  | 'Apr'
  | 'EM'
  | 'E'
  | 'AE'
  | 'EE'
  | 'ESTIMATOR'
  | 'SUPERVISOR'
  | 'DIRECTOR'
  | 'ACCOUNTANT';

export interface SnapshotEnvelope<TContract extends ContractId, TPayload> {
  readonly snapshot_id: string;
  readonly organization_id: string;
  readonly contract_id: TContract;
  readonly snapshot_schema_version: typeof SNAPSHOT_SCHEMA_VERSION_V1;
  readonly rules_version_id: string;
  readonly payload_hash: string;
  readonly payload: TPayload;
  readonly created_at: string;
}
