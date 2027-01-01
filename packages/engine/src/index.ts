// @invariant [INV-01], [INV-08]
// Stage 1A minimal typed stub. Business math (0+7 Pockets, Cyprus Monthly Payroll, TV-01..TV-07)
// lands in Stage 1B; Unified Graph Solver & compileBom land in Stage 1C.

import type { CostClass, InstallationStage } from '@dos-cgm/snapshots';

export type Cents = bigint;
export type BasisPoints = number;
export type NormMinutesTenths = number;

export type PocketKey =
  | 'P0_MATERIALS'
  | 'P1_BWP'
  | 'P2_MOTIVATION'
  | 'P3_BUFFER_AWP'
  | 'P4_TAXES'
  | 'P5_ENG_SUPERVISION'
  | 'P6_COMPANY_EXPENSES'
  | 'P7_MARGIN';

export interface EngineLineStub {
  readonly line_id: string;
  readonly cost_class: CostClass;
  readonly stage: InstallationStage | null;
  readonly client_price_cents: Cents;
  readonly material_purchase_cents: Cents;
  readonly norm_minutes_tenths: NormMinutesTenths;
}
