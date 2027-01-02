// @invariant [INV-02], [INV-04], [INV-09]
import { describe, expect, it } from 'vitest';
import { BASE_IAT, claimsFor, IDS, useDb, USERS } from './harness.js';

const h = useDb();

describe('02 — Multi-Tenant RLS, 0-Second Kill-Switch & Financial Isolation', () => {
  it('enforces cross-tenant isolation: org_other DIRECTOR sees 0 rows of org_dk (even with spoofed JWT org_id)', async () => {
    const spoofedOtherDirector = claimsFor(IDS.EMP_OTHER_DIRECTOR, 'DIRECTOR', {
      organization_id: IDS.ORG_DK,
    });

    for (const claims of [USERS.otherDirector, spoofedOtherDirector]) {
      await h.asUser(claims, async (db) => {
        for (const tbl of [
          'projects',
          'quotes',
          'quote_versions',
          'catalog_items',
          'catalog_price_audit_log',
          'field_tasks',
          'project_budgets',
          'payroll_runs',
          'payroll_entries',
          'customers',
          'suppliers',
          'purchase_invoices',
          'sales_invoices',
        ]) {
          const r = await db.query(`SELECT id FROM public.${tbl}`);
          expect(r.rows, `Expected 0 rows on ${tbl}`).toHaveLength(0);
        }
      });
    }
  });

  it('enforces 0-second kill-switch (iat < access_revoked_before, iat >= access_revoked_before, infinity, monotonic, LastDirectorProtected)', async () => {
    const cutoff = BASE_IAT + 120;
    await h.db.query(
      "SELECT set_config('dos.change_reason', 'Lost smartphone emergency revoke', true)",
    );
    await h.db.query(
      'UPDATE public.employees SET access_revoked_before = to_timestamp($1) WHERE id = $2',
      [cutoff, IDS.EMP_ESTIMATOR],
    );

    // Token issued BEFORE access_revoked_before -> 0 rows
    const staleClaims = claimsFor(IDS.EMP_ESTIMATOR, 'ESTIMATOR', { iat: cutoff - 1 });
    await h.asUser(staleClaims, async (db) => {
      const r = await db.query('SELECT id FROM public.projects');
      expect(r.rows).toHaveLength(0);
    });

    // Token issued AT/AFTER access_revoked_before -> live again
    const freshClaims = claimsFor(IDS.EMP_ESTIMATOR, 'ESTIMATOR', { iat: cutoff });
    await h.asUser(freshClaims, async (db) => {
      const r = await db.query('SELECT id FROM public.projects');
      expect(r.rows.length).toBeGreaterThan(0);
    });

    // KillSwitchMonotonic: cannot decrease or clear access_revoked_before directly
    await expect(
      h.asUser(USERS.director, async (db) => {
        await db.query("SELECT set_config('dos.change_reason', 'Attempted rollback', true)");
        await db.query(
          'UPDATE public.employees SET access_revoked_before = to_timestamp($1) WHERE id = $2',
          [cutoff - 60, IDS.EMP_ESTIMATOR],
        );
      }),
    ).rejects.toThrow(/KillSwitchMonotonic/);

    // Permanent 'infinity' blocks all tokens regardless of future iat
    await h.asUser(USERS.director, async (db) => {
      await db.query('SELECT hr.revoke_access($1, $2, true, false)', [
        IDS.EMP_ESTIMATOR,
        'Permanent termination',
      ]);
    });
    const farFutureClaims = claimsFor(IDS.EMP_ESTIMATOR, 'ESTIMATOR', {
      iat: BASE_IAT + 500_000_000,
    });
    await h.asUser(farFutureClaims, async (db) => {
      const r = await db.query('SELECT id FROM public.projects');
      expect(r.rows).toHaveLength(0);
    });

    // LastDirectorProtected: cannot revoke/demote/archive the sole active DIRECTOR of org_dk
    await expect(
      h.asUser(USERS.director, async (db) => {
        await db.query('SELECT hr.revoke_access($1, $2, true, false)', [
          IDS.EMP_DIRECTOR,
          'Self lock attempt',
        ]);
      }),
    ).rejects.toThrow(/LastDirectorProtected/);
  });

  it('enforces [INV-04] zero-cents isolation: Apr, EM, E, AE, EE, SUPERVISOR see 0 rows across 100% of *_cents base tables', async () => {
    const centsTablesRes = await h.db.query<{ table_name: string }>(`
      SELECT DISTINCT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND c.column_name LIKE '%\\_cents' ESCAPE '\\'
      ORDER BY c.table_name
    `);
    const centsTables = centsTablesRes.rows.map((r) => r.table_name);
    expect(centsTables.length).toBeGreaterThanOrEqual(35);

    // Non-vacuousness gate (RT-S1-033): DIRECTOR must see >= 1 row in every *_cents table before 0-row assertions
    await h.asUser(USERS.director, async (db) => {
      for (const tbl of centsTables) {
        if (tbl === 'rework_advisor_scores') {
          const econ = await db.query<{ cnt: number }>(
            "SELECT count(*)::int AS cnt FROM public.fn_rework_economics('01941f00-0000-7000-8000-000000000899')",
          );
          expect(
            econ.rows[0]?.cnt ?? 0,
            `Vacuous seed on rework_advisor_scores via fn_rework_economics`,
          ).toBeGreaterThanOrEqual(1);
        } else {
          const res = await db.query<{ cnt: number }>(
            `SELECT count(*)::int AS cnt FROM public.${tbl}`,
          );
          expect(
            res.rows[0]?.cnt ?? 0,
            `Vacuous seed: DIRECTOR saw 0 rows on *_cents table ${tbl}`,
          ).toBeGreaterThanOrEqual(1);
        }
      }
    });

    const nonFinancialUsers = [
      USERS.apr,
      USERS.em,
      USERS.eStd,
      USERS.ae,
      USERS.ee,
      USERS.supervisor,
    ];

    for (const u of nonFinancialUsers) {
      for (const tbl of centsTables) {
        if (tbl === 'rework_advisor_scores') {
          await expect(
            h.asUser(u, (db) => db.query(`SELECT count(*)::int AS cnt FROM public.${tbl}`)),
          ).rejects.toThrow(/permission denied/);
        } else {
          const res = await h.asUser(u, (db) =>
            db.query<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM public.${tbl}`),
          );
          expect(res.rows[0]?.cnt, `Role ${u.role} leaked rows on ${tbl}`).toBe(0);
        }
      }
    }
  });

  it('enforces ESTIMATOR & ACCOUNTANT financial boundaries (Block A two-table override isolation & Node 3/4 isolation)', async () => {
    await h.asUser(USERS.estimator, async (db) => {
      // ESTIMATOR reads & updates draft client price/norm overrides (quote_version_overrides)
      const clientOv = await db.query<{ override_unit_price_cents: string }>(
        'SELECT override_unit_price_cents::text FROM public.quote_version_overrides WHERE quote_version_id = $1',
        [IDS.QV_CLASSIC_V1],
      );
      expect(clientOv.rows).toHaveLength(1);
      expect(clientOv.rows[0]?.override_unit_price_cents).toBe('195');

      await db.query(
        'UPDATE public.quote_version_overrides SET override_unit_price_cents = 210 WHERE quote_version_id = $1',
        [IDS.QV_CLASSIC_V1],
      );

      // ESTIMATOR gets strictly 0 rows on purchase cost overrides, purchase costs, catalog audit, Node 3 payroll & Node 4 invoices
      for (const forbiddenTbl of [
        'quote_version_cost_overrides',
        'quote_line_costs',
        'catalog_item_costs',
        'catalog_price_audit_log',
        'quote_adjustments',
        'project_budgets',
        'budget_pockets',
        'payroll_runs',
        'payroll_entries',
        'ledger_transactions',
        'bonus_debt_ledger',
        'shadow_run_observations',
        'employee_comp_profiles',
        'employer_burden_components',
        'customers',
        'suppliers',
        'purchase_invoices',
        'sales_invoices',
        'payslip_self',
      ]) {
        const r = await db.query(`SELECT * FROM public.${forbiddenTbl}`);
        expect(r.rows, `ESTIMATOR must see 0 rows on ${forbiddenTbl}`).toHaveLength(0);
      }
    });

    // ACCOUNTANT reads summary pockets/active rules/cost overrides, but 0 rows on comp_profiles, bonus_debt, shadow_run
    await h.asUser(USERS.accountant, async (db) => {
      const budgets = await db.query('SELECT id FROM public.project_budgets');
      expect(budgets.rows).toHaveLength(1);
      const activeRules = await db.query('SELECT id FROM public.rules_versions');
      expect(activeRules.rows).toHaveLength(1);
      const costOv = await db.query('SELECT id FROM public.quote_version_cost_overrides');
      expect(costOv.rows).toHaveLength(1);

      for (const compTbl of [
        'employee_comp_profiles',
        'bonus_debt_ledger',
        'shadow_run_observations',
      ]) {
        const r = await db.query(`SELECT id FROM public.${compTbl}`);
        expect(r.rows, `ACCOUNTANT must see 0 rows on ${compTbl}`).toHaveLength(0);
      }
    });
  });

  it('restricts payslip_self to BYOD_PERSONAL_PWA (0 rows in BORROWED_DEVICE_SESSION / BENCH_DRAWING_VIEWER) and exposes zero *_cents in engineering_view / worker_*_v', async () => {
    const byodClaims = claimsFor(IDS.EMP_E_STD, 'E', {
      field_session_mode: 'BYOD_PERSONAL_PWA',
    });
    const borrowedClaims = claimsFor(IDS.EMP_E_STD, 'E', {
      field_session_mode: 'BORROWED_DEVICE_SESSION',
    });
    const benchClaims = claimsFor(IDS.EMP_E_STD, 'E', {
      field_session_mode: 'BENCH_DRAWING_VIEWER',
    });

    const byodSlip = await h.asUser(byodClaims, (db) =>
      db.query<{
        payable_cents: string | number;
        guaranteed_hourly_pay_cents: string | number;
        rework_balance_carried_max_50pct_cents: string | number;
      }>('SELECT * FROM public.payslip_self'),
    );
    expect(byodSlip.rows).toHaveLength(1);
    expect(String(byodSlip.rows[0]?.guaranteed_hourly_pay_cents)).toBe('200000');
    expect(String(byodSlip.rows[0]?.payable_cents)).toBe('225000');
    expect(String(byodSlip.rows[0]?.rework_balance_carried_max_50pct_cents)).toBe('5000');

    for (const restrictedMode of [borrowedClaims, benchClaims]) {
      const r = await h.asUser(restrictedMode, (db) => db.query('SELECT * FROM public.payslip_self'));
      expect(r.rows).toHaveLength(0);
    }

    // Zero *_cents columns across engineering_view.*, worker_*_v, engineering_tasks_v, qa_queue_v, rework_advisor_ranks
    const viewCents = await h.db.query<{ table_schema: string; table_name: string; column_name: string }>(`
      SELECT table_schema, table_name, column_name
      FROM information_schema.columns
      WHERE (
        table_schema = 'engineering_view'
        OR (
          table_schema = 'public'
          AND (
            table_name LIKE 'worker\\_%\\_v' ESCAPE '\\'
            OR table_name IN (
              'engineering_tasks_v',
              'qa_queue_v',
              'engineering_rework_panel_v',
              'live_pull_list_v',
              'conduit_pull_summary_v',
              'rework_advisor_ranks',
              'v_employee_roster',
              'v_itr_roster'
            )
          )
        )
      )
      AND column_name LIKE '%\\_cents' ESCAPE '\\'
    `);
    expect(viewCents.rows).toEqual([]);

    // rework_advisor_ranks works for SUPERVISOR without exposing money
    const ranks = await h.asUser(USERS.supervisor, (db) =>
      db.query<{ rank: number }>('SELECT rank FROM public.rework_advisor_ranks'),
    );
    expect(ranks.rows).toHaveLength(1);
    expect(ranks.rows[0]?.rank).toBe(1);
  });
});
