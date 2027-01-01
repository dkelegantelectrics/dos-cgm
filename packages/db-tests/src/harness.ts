// @invariant [INV-02]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import type { EmployeeRole } from '@dos-cgm/snapshots';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');

export type FieldSessionMode =
  | 'BYOD_PERSONAL_PWA'
  | 'BORROWED_DEVICE_SESSION'
  | 'BENCH_DRAWING_VIEWER';

export interface Claims {
  readonly sub: string;
  readonly organization_id: string;
  readonly role: EmployeeRole;
  readonly iat: number;
  readonly field_session_mode?: FieldSessionMode;
}

export const IDS = {
  ORG_DK: '01941f00-0000-7000-8000-000000000001',
  ORG_OTHER: '01941f00-0000-7000-8000-000000000002',
  EMP_DIRECTOR: '01941f00-0000-7000-8000-000000000101',
  EMP_ACCOUNTANT: '01941f00-0000-7000-8000-000000000102',
  EMP_ESTIMATOR: '01941f00-0000-7000-8000-000000000103',
  EMP_SUPERVISOR: '01941f00-0000-7000-8000-000000000104',
  EMP_EE: '01941f00-0000-7000-8000-000000000105',
  EMP_AE: '01941f00-0000-7000-8000-000000000106',
  EMP_E_STD: '01941f00-0000-7000-8000-000000000107',
  EMP_E_BENCH: '01941f00-0000-7000-8000-000000000108',
  EMP_EM: '01941f00-0000-7000-8000-000000000109',
  EMP_APR: '01941f00-0000-7000-8000-000000000110',
  EMP_EE_NO_LIC: '01941f00-0000-7000-8000-000000000111',
  EMP_OTHER_DIRECTOR: '01941f00-0000-7000-8000-000000000201',
  RULES_V1: '01941f00-0000-7000-8000-000000000301',
  RULES_OTHER_V1: '01941f00-0000-7000-8000-000000000302',
  LIC_EE_ETEK: '01941f00-0000-7000-8000-000000000401',
  CAT_EXT_RING: '01941f00-0000-7000-8000-000000000501',
  CAT_LAB_BOX: '01941f00-0000-7000-8000-000000000502',
  CAT_EST_FEE: '01941f00-0000-7000-8000-000000000503',
  CAT_AUDIT_1: '01941f00-0000-7000-8000-000000000509',
  PRJ_GROUP: '01941f00-0000-7000-8000-000000000600',
  PRJ_CLASSIC: '01941f00-0000-7000-8000-000000000601',
  PRJ_KNX: '01941f00-0000-7000-8000-000000000602',
  FLOOR_GF: '01941f00-0000-7000-8000-000000000610',
  SOLVE_OK: '01941f00-0000-7000-8000-000000000620',
  SOLVE_BLOCKED: '01941f00-0000-7000-8000-000000000621',
  QUOTE_CLASSIC: '01941f00-0000-7000-8000-000000000630',
  QUOTE_KNX: '01941f00-0000-7000-8000-000000000631',
  QV_CLASSIC_V1: '01941f00-0000-7000-8000-000000000640',
  QL_MAT: '01941f00-0000-7000-8000-000000000651',
  QL_LAB: '01941f00-0000-7000-8000-000000000652',
  QL_ENG: '01941f00-0000-7000-8000-000000000653',
  N2_SNAP_CTR01: '01941f00-0000-7000-8000-000000000711',
  N2_SNAP_CTR07: '01941f00-0000-7000-8000-000000000712',
  TASK_1: '01941f00-0000-7000-8000-000000000721',
  PAYROLL_RUN_LOCKED: '01941f00-0000-7000-8000-000000000810',
  PAYROLL_ENTRY_E_STD: '01941f00-0000-7000-8000-000000000811',
  CUSTOMER_1: '01941f00-0000-7000-8000-000000000901',
  SUPPLIER_1: '01941f00-0000-7000-8000-000000000902',
  PURCHASE_INV_1: '01941f00-0000-7000-8000-000000000910',
  PURCHASE_LINE_1: '01941f00-0000-7000-8000-000000000911',
  SALES_INV_DRAFT: '01941f00-0000-7000-8000-000000000920',
} as const;

export const BASE_IAT = 1_800_000_000;

export function claimsFor(
  sub: string,
  role: EmployeeRole,
  opts?: {
    readonly organization_id?: string;
    readonly iat?: number;
    readonly field_session_mode?: FieldSessionMode;
  },
): Claims {
  const base: Claims = {
    sub,
    organization_id: opts?.organization_id ?? IDS.ORG_DK,
    role,
    iat: opts?.iat ?? BASE_IAT,
    ...(opts?.field_session_mode !== undefined
      ? { field_session_mode: opts.field_session_mode }
      : {}),
  };
  return base;
}

export const USERS = {
  director: claimsFor(IDS.EMP_DIRECTOR, 'DIRECTOR'),
  accountant: claimsFor(IDS.EMP_ACCOUNTANT, 'ACCOUNTANT'),
  estimator: claimsFor(IDS.EMP_ESTIMATOR, 'ESTIMATOR'),
  supervisor: claimsFor(IDS.EMP_SUPERVISOR, 'SUPERVISOR'),
  ee: claimsFor(IDS.EMP_EE, 'EE'),
  eeNoLic: claimsFor(IDS.EMP_EE_NO_LIC, 'EE'),
  ae: claimsFor(IDS.EMP_AE, 'AE'),
  eStd: claimsFor(IDS.EMP_E_STD, 'E'),
  eBench: claimsFor(IDS.EMP_E_BENCH, 'E'),
  em: claimsFor(IDS.EMP_EM, 'EM'),
  apr: claimsFor(IDS.EMP_APR, 'Apr'),
  otherDirector: claimsFor(IDS.EMP_OTHER_DIRECTOR, 'DIRECTOR', {
    organization_id: IDS.ORG_OTHER,
  }),
} as const;

export function useDb() {
  const state: { db: PGlite | null; spSeq: number } = { db: null, spSeq: 0 };

  beforeAll(async () => {
    const db = new PGlite();
    const shimSql = readFileSync(resolve(ROOT, 'supabase/tests/0000_pglite_auth_shim.sql'), 'utf8');
    const migrationSql = readFileSync(
      resolve(ROOT, 'supabase/migrations/0001_initial_schema.sql'),
      'utf8',
    );
    const seedSql = readFileSync(resolve(ROOT, 'packages/db-tests/seed/base.sql'), 'utf8');

    await db.exec(shimSql);
    await db.exec(migrationSql);
    await db.exec(seedSql);
    await db.exec('BEGIN');
    state.db = db;
  });

  beforeEach(async () => {
    state.spSeq = 0;
    await state.db!.exec('SAVEPOINT t; SET CONSTRAINTS ALL DEFERRED');
  });

  afterEach(async () => {
    await state.db!.exec('ROLLBACK TO SAVEPOINT t; RELEASE SAVEPOINT t');
  });

  afterAll(async () => {
    if (state.db) {
      await state.db.exec('ROLLBACK');
      await state.db.close();
      state.db = null;
    }
  });

  return {
    get db(): PGlite {
      if (!state.db) {
        throw new Error('PGlite instance is not initialized');
      }
      return state.db;
    },

    async flushDeferredConstraints(targetDb?: PGlite): Promise<void> {
      const db = targetDb ?? state.db!;
      await db.exec('SET CONSTRAINTS ALL IMMEDIATE');
      await db.exec('SET CONSTRAINTS ALL DEFERRED');
    },

    async asAdmin<T>(fn: (db: PGlite) => Promise<T>): Promise<T> {
      const db = state.db!;
      const sp = `adm_${++state.spSeq}`;
      await db.exec(`SAVEPOINT ${sp}`);
      try {
        const out = await fn(db);
        await db.exec(`RELEASE SAVEPOINT ${sp}`);
        return out;
      } catch (err) {
        await db.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
        throw err;
      }
    },

    async asUser<T>(claims: Claims, fn: (db: PGlite) => Promise<T>): Promise<T> {
      const db = state.db!;
      const sp = `u_${++state.spSeq}`;
      await db.exec(`SAVEPOINT ${sp}`);
      try {
        await db.exec('SET LOCAL ROLE authenticated');
        await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
          JSON.stringify(claims),
        ]);
        const roleInfo = await db.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
          'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
        );
        const r = roleInfo.rows[0];
        expect(r?.rolsuper).toBe(false);
        expect(r?.rolbypassrls).toBe(false);

        const out = await fn(db);
        await db.exec(`RELEASE SAVEPOINT ${sp}`);
        await db.exec('RESET ROLE');
        await db.query("SELECT set_config('request.jwt.claims', '', true)");
        return out;
      } catch (err) {
        await db.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
        throw err;
      }
    },
  };
}
