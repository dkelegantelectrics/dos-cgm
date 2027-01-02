// @invariant [INV-01], [INV-02], [INV-03], [INV-04], [INV-05], [INV-06], [INV-08], [INV-09]
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { canonicalJson, computeSnapshotPayloadHash } from '@dos-cgm/snapshots';
import { claimsFor, IDS, useDb, USERS } from './harness.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');

// Single shared PGlite instance with SAVEPOINT isolation to preserve < 15s budget
const h = useDb();

const APPEND_ONLY_22_TABLES = [
  'catalog_price_audit_log',
  'floor_calibrations',
  'graph_solves',
  'resource_claims',
  'node1_snapshots',
  'node2_snapshots',
  'qa_verdicts',
  'rework_advisor_panels',
  'ledger_transactions',
  'payroll_audit_log',
  'node3_snapshots',
  'node4_snapshots',
  'node4_audit_log',
  'supplier_price_baselines',
  'sales_invoice_payments',
  'employee_grade_history',
  'stage_admission_rules',
  'employer_burden_components',
  'role_permissions',
  'instrument_calibrations',
  'node5_snapshots',
  'hr_audit_log',
] as const;

describe('06 — Red-Team Stage 1D-P2 Regression Suite: Historical Freeze, Parent-Repointing, 35(I)/2007 Guards & Field Gates', () => {
  it('RT-S1-005: isolates TIME_ENTRY_SET by tenant/employee/state and enforces trg_daily_time_entries_freeze on CONFIRMED & period_frozen rows', async () => {
    const nowIso = new Date().toISOString();
    const otherPrjId = '01941f00-0000-7000-8000-000000006001';
    const otherDteId = '01941f00-0000-7000-8000-000000006002';
    const peerDteId = '01941f00-0000-7000-8000-000000006003';
    const confirmedDteId = '01941f00-0000-7000-8000-000000006004';

    await h.asAdmin(async (db) => {
      await db.query(
        `INSERT INTO public.projects (id, organization_id, code, name, client_display_name, rules_version_id, length_formula, created_by)
         VALUES ($1, $2, 'OT-DTE-01', 'Other Tenant Villa', 'Other Client', $3, '{"engFactorBps":10500}'::jsonb, $4)`,
        [otherPrjId, IDS.ORG_OTHER, IDS.RULES_OTHER_V1, IDS.EMP_OTHER_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.daily_time_entries
          (id, organization_id, employee_id, work_date, project_id, worked_minutes, blocked_wait_minutes, state, entered_by, period_key)
         VALUES
          ($1, $3, $4, '2026-11-15', $5, 480, 0, 'DRAFT', $4, '2026-11'),
          ($2, $6, $7, '2026-11-15', $8, 480, 0, 'SUBMITTED', $7, '2026-11')`,
        [
          otherDteId,
          peerDteId,
          IDS.ORG_OTHER,
          IDS.EMP_OTHER_DIRECTOR,
          otherPrjId,
          IDS.ORG_DK,
          IDS.EMP_AE,
          IDS.PRJ_CLASSIC,
        ],
      );
      await db.query(
        `INSERT INTO public.daily_time_entries
          (id, organization_id, employee_id, work_date, project_id, task_id, worked_minutes, blocked_wait_minutes, state, entered_by, confirmed_by, confirmed_at, period_key)
         VALUES ($1, $2, $3, '2026-11-16', $4, $5, 480, 30, 'CONFIRMED', $3, $6, now(), '2026-11')`,
        [confirmedDteId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC, IDS.TASK_1, IDS.EMP_SUPERVISOR],
      );
    });

    const makeSyncEnv = (envSuffix: string, mutSuffix: string, entityId: string, payload: Record<string, unknown>, kind = 'TIME_ENTRY_SET', entityType = 'daily_time_entry') => ({
      envelope_version: 1,
      envelope_id: `01941f00-0000-7000-8000-00000000${envSuffix}`,
      organization_id: IDS.ORG_DK,
      device_id: '01941f00-0000-7000-8000-000000006009',
      field_session_mode: 'BYOD_PERSONAL_PWA',
      employee_id: IDS.EMP_E_STD,
      client_app_version: '1.0.0',
      device_clock: {
        sent_at_device: nowIso,
        monotonic_ms: 1000,
        tz_offset_min: 120,
        server_clock_offset_ms: 0,
      },
      batch: [
        {
          client_mutation_id: `01941f00-0000-7000-8000-00000000${mutSuffix}`,
          seq: 1,
          kind,
          entity_type: entityType,
          entity_id: entityId,
          base_row_version: null,
          created_at_device: nowIso,
          payload,
        },
      ],
    });

    // 1. Cross-tenant project_id in TIME_ENTRY_SET & MEDIA_REGISTER -> PERMISSION_DENIED (42501)
    const crossPrjRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [
          JSON.stringify(
            makeSyncEnv('6010', '6011', '01941f00-0000-7000-8000-000000006012', {
              work_date: '2026-11-17',
              project_id: otherPrjId,
              worked_minutes: 480,
              blocked_wait_minutes: 0,
              state: 'DRAFT',
              period_key: '2026-11',
            }),
          ),
        ],
      ),
    );
    expect(crossPrjRes.rows[0]?.res.results[0]).toMatchObject({
      status: 'REJECTED',
      reject_code: 'PERMISSION_DENIED',
    });

    // 2. Client attempting state = 'CONFIRMED' -> INVALID_TIME_ENTRY_STATE
    const clientConfirmRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [
          JSON.stringify(
            makeSyncEnv('6013', '6014', '01941f00-0000-7000-8000-000000006015', {
              work_date: '2026-11-17',
              project_id: IDS.PRJ_CLASSIC,
              task_id: IDS.TASK_1,
              worked_minutes: 480,
              blocked_wait_minutes: 0,
              state: 'CONFIRMED',
              period_key: '2026-11',
            }),
          ),
        ],
      ),
    );
    expect(clientConfirmRes.rows[0]?.res.results[0]).toMatchObject({
      status: 'REJECTED',
      reject_code: 'INVALID_TIME_ENTRY_STATE',
    });

    // 3. Overwriting other-tenant / peer employee / own CONFIRMED row via ON CONFLICT (id) DO UPDATE is blocked
    for (const [idx, targetId, expectedCodes] of [
      ['6020', otherDteId, ['PERMISSION_DENIED', 'TIME_ENTRY_FROZEN_OR_FORBIDDEN']],
      ['6022', peerDteId, ['PERMISSION_DENIED', 'TIME_ENTRY_FROZEN_OR_FORBIDDEN']],
      ['6024', confirmedDteId, ['TIME_ENTRY_FROZEN_OR_FORBIDDEN', 'HISTORICAL_FREEZE']],
    ] as const) {
      const nextMut = String(Number(idx) + 1);
      const r = await h.asUser(USERS.eStd, (db) =>
        db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
          'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
          [
            JSON.stringify(
              makeSyncEnv(idx, nextMut, targetId, {
                work_date: '2026-11-16',
                project_id: IDS.PRJ_CLASSIC,
                task_id: IDS.TASK_1,
                worked_minutes: 1440,
                blocked_wait_minutes: 0,
                state: 'SUBMITTED',
                period_key: '2026-11',
              }),
            ),
          ],
        ),
      );
      expect(r.rows[0]?.res.results[0]?.status).toBe('REJECTED');
      expect(expectedCodes).toContain(r.rows[0]?.res.results[0]?.reject_code);
    }

    // Confirm none of the 3 rows were tampered with (still 480 minutes)
    const checkMins = await h.db.query<{ id: string; worked_minutes: number }>(
      'SELECT id, worked_minutes FROM public.daily_time_entries WHERE id IN ($1, $2, $3)',
      [otherDteId, peerDteId, confirmedDteId],
    );
    expect(checkMins.rows.map((r) => r.worked_minutes)).toEqual([480, 480, 480]);

    // 4. trg_daily_time_entries_freeze under authenticated SUPERVISOR/DIRECTOR:
    // blocks DELETE, blocks business edits on CONFIRMED, permits setting period_frozen = true once, then blocks ALL updates
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('DELETE FROM public.daily_time_entries WHERE id = $1', [confirmedDteId]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.supervisor, (db) =>
        db.query('UPDATE public.daily_time_entries SET worked_minutes = 540 WHERE id = $1', [
          confirmedDteId,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await h.asUser(USERS.director, (db) =>
      db.query('UPDATE public.daily_time_entries SET period_frozen = true WHERE id = $1', [
        confirmedDteId,
      ]),
    );

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('UPDATE public.daily_time_entries SET period_frozen = false WHERE id = $1', [
          confirmedDteId,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);
  });

  it('RT-S1-006: enforces historical freeze on LOCKED/PAID payroll_runs, payroll_entries, payroll_entry_tasks & CLOSED/SETTLED project_budgets (+ children)', async () => {
    const openRunId = '01941f00-0000-7000-8000-000000006101';
    const openEntryId = '01941f00-0000-7000-8000-000000006102';
    const activeBudget2Id = '01941f00-0000-7000-8000-000000006103';

    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.payroll_runs (id, organization_id, period_key, mode, status, rules_version_id, verification_cutoff_at)
         VALUES ($1, $2, '2026-12', 'SHADOW', 'OPEN', $3, '2027-01-04T18:00:00Z')`,
        [openRunId, IDS.ORG_DK, IDS.RULES_V1],
      );
      await db.query(
        `INSERT INTO public.payroll_entries
          (id, organization_id, payroll_run_id, employee_id, worked_minutes, worked_minutes_live, base_live_cents, base_worked_cents, piece_cents, gross_before_debt_cents, debt_recovery_cents, payable_cents, employer_burden_cents)
         VALUES ($1, $2, $3, $4, 480, 480, 10000, 10000, 10000, 10000, 0, 10000, 3000)`,
        [openEntryId, IDS.ORG_DK, openRunId, IDS.EMP_AE],
      );
      await db.query(
        `INSERT INTO public.project_budgets (id, organization_id, project_id, quote_version_id, rules_version_id, revenue_cents, status)
         VALUES ($1, $2, $3, $4, $5, 100000, 'ACTIVE')`,
        [activeBudget2Id, IDS.ORG_DK, IDS.PRJ_KNX, IDS.QV_CLASSIC_V1, IDS.RULES_V1],
      );
    });

    // 1. Cannot reopen, mutate rules/period, or delete LOCKED payroll_runs
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query("UPDATE public.payroll_runs SET status = 'OPEN' WHERE id = $1", [
          IDS.PAYROLL_RUN_LOCKED,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query("UPDATE public.payroll_runs SET period_key = '2026-10' WHERE id = $1", [
          IDS.PAYROLL_RUN_LOCKED,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('DELETE FROM public.payroll_runs WHERE id = $1', [IDS.PAYROLL_RUN_LOCKED]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // 2. Cannot INSERT into LOCKED run or repoint payroll_entries / payroll_entry_tasks to OPEN run
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.payroll_entries
            (organization_id, payroll_run_id, employee_id, worked_minutes, worked_minutes_live, base_live_cents, base_worked_cents, piece_cents, gross_before_debt_cents, debt_recovery_cents, payable_cents, employer_burden_cents)
           VALUES ($1, $2, $3, 480, 480, 10000, 10000, 10000, 10000, 0, 10000, 3000)`,
          [IDS.ORG_DK, IDS.PAYROLL_RUN_LOCKED, IDS.EMP_APR],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          'UPDATE public.payroll_entries SET payroll_run_id = $1, payable_cents = 999999, gross_before_debt_cents = 1004999 WHERE id = $2',
          [openRunId, IDS.PAYROLL_ENTRY_E_STD],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          "UPDATE public.payroll_entry_tasks SET payroll_entry_id = $1, piece_cents = 999999 WHERE id = '01941f00-0000-7000-8000-000000000816'",
          [openEntryId],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.payroll_entry_tasks
            (organization_id, payroll_entry_id, task_id, project_id, stage, task_origin_kind, norm_maturity_status, accepted_norm_minutes_tenths, split_bps, conditions_bps, piece_cents)
           VALUES ($1, $2, $3, $4, 'STAGE_1_BOXES', 'BASE_CONTRACT', 'LIVE_VALIDATED', 150, 10000, 10000, 5000)`,
          [IDS.ORG_DK, IDS.PAYROLL_ENTRY_E_STD, IDS.TASK_1, IDS.PRJ_CLASSIC],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // 3. LOCKED -> PAID (with payout_date) is allowed once, after which PAID is 100% immutable
    await h.asUser(USERS.director, (db) =>
      db.query(
        "UPDATE public.payroll_runs SET status = 'PAID', payout_date = '2026-12-06' WHERE id = $1",
        [IDS.PAYROLL_RUN_LOCKED],
      ),
    );
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query("UPDATE public.payroll_runs SET payout_date = '2026-12-07' WHERE id = $1", [
          IDS.PAYROLL_RUN_LOCKED,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // 4. CLOSED / SETTLED project_budgets and its 3 child tables are completely frozen
    const seededBudgetId = '01941f00-0000-7000-8000-000000000801';
    await h.asUser(USERS.director, (db) =>
      db.query(
        "UPDATE public.project_budgets SET status = 'CLOSED', eop_settlement_status = 'SETTLED', closed_at = now() WHERE id = $1",
        [seededBudgetId],
      ),
    );

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('UPDATE public.project_budgets SET revenue_cents = 999999 WHERE id = $1', [
          seededBudgetId,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('DELETE FROM public.project_budgets WHERE id = $1', [seededBudgetId]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    for (const q of [
      {
        sql: "UPDATE public.budget_pockets SET budget_id = $1 WHERE id = '01941f00-0000-7000-8000-000000000802'",
        params: [activeBudget2Id],
      },
      {
        sql: "UPDATE public.budget_pockets SET actual_cents = 999 WHERE id = '01941f00-0000-7000-8000-000000000802'",
        params: [],
      },
      {
        sql: "UPDATE public.budget_line_allocations SET budget_id = $1 WHERE id = '01941f00-0000-7000-8000-000000000803'",
        params: [activeBudget2Id],
      },
      {
        sql: "UPDATE public.budget_transfers SET budget_id = $1 WHERE id = '01941f00-0000-7000-8000-000000000804'",
        params: [activeBudget2Id],
      },
      {
        sql: `INSERT INTO public.budget_pockets (organization_id, budget_id, pocket, stage, planned_day0_cents, planned_cents, actual_cents)
              VALUES ($1, $2, 'P0_MATERIALS', null, 100, 100, 0)`,
        params: [IDS.ORG_DK, seededBudgetId],
      },
    ]) {
      await expect(
        h.asUser(USERS.director, (db) => db.query(q.sql, q.params)),
      ).rejects.toThrow(/HistoricalFreezeError/);
    }
  });

  it('RT-S1-007: blocks OLD->NEW parent-FK repointing and frozen-parent inserts/deletes across Node 1, Node 2 & Node 4 child tables', async () => {
    // Node 1: freeze QV_CLASSIC_V1 as SENT, create draft QV on QUOTE_KNX with a draft line
    const draftQv2 = '01941f00-0000-7000-8000-000000006201';
    const draftQl2 = '01941f00-0000-7000-8000-000000006202';
    const noTotalsQv = '01941f00-0000-7000-8000-000000006203';

    await h.asUser(USERS.director, async (db) => {
      await db.query(
        "UPDATE public.quote_versions SET status = 'SENT', frozen_by = $2 WHERE id = $1",
        [IDS.QV_CLASSIC_V1, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.quote_versions (id, organization_id, quote_id, version_no, status, rules_version_id, graph_solve_id, snapshot_hash, created_by)
         VALUES ($1, $2, $3, 2, 'DRAFT', $4, $5, repeat('a', 64), $6)`,
        [noTotalsQv, IDS.ORG_DK, IDS.QUOTE_CLASSIC, IDS.RULES_V1, IDS.SOLVE_OK, IDS.EMP_DIRECTOR],
      );
      await db.query(
        "UPDATE public.quote_versions SET status = 'SENT', frozen_by = $2 WHERE id = $1",
        [noTotalsQv, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.quote_versions (id, organization_id, quote_id, version_no, status, rules_version_id, created_by)
         VALUES ($1, $2, $3, 1, 'DRAFT', $4, $5)`,
        [draftQv2, IDS.ORG_DK, IDS.QUOTE_KNX, IDS.RULES_V1, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.quote_lines (id, organization_id, quote_version_id, line_no, stage, cost_class, sku_code, description, qty, is_manual)
         VALUES ($1, $2, $3, 50, 'STAGE_1_BOXES', 'MATERIAL_SUPPLY', 'DRAFT-SKU', 'Draft target line', 1, true)`,
        [draftQl2, IDS.ORG_DK, draftQv2],
      );
    });

    // Repointing quote_lines / overrides / adjustments / totals / line_prices / line_costs from frozen parent -> HistoricalFreezeError
    for (const [sql, params] of [
      ['UPDATE public.quote_lines SET quote_version_id = $1, line_no = 51 WHERE id = $2', [draftQv2, IDS.QL_MAT]],
      ['UPDATE public.quote_adjustments SET quote_version_id = $1 WHERE quote_version_id = $2', [draftQv2, IDS.QV_CLASSIC_V1]],
      ['UPDATE public.quote_version_overrides SET quote_version_id = $1 WHERE quote_version_id = $2', [draftQv2, IDS.QV_CLASSIC_V1]],
      ['UPDATE public.quote_version_cost_overrides SET quote_version_id = $1 WHERE quote_version_id = $2', [draftQv2, IDS.QV_CLASSIC_V1]],
      ['UPDATE public.quote_version_totals SET quote_version_id = $1 WHERE quote_version_id = $2', [draftQv2, IDS.QV_CLASSIC_V1]],
      ['UPDATE public.quote_line_prices SET quote_line_id = $1 WHERE quote_line_id = $2', [draftQl2, IDS.QL_MAT]],
      ['UPDATE public.quote_line_costs SET quote_line_id = $1 WHERE quote_line_id = $2', [draftQl2, IDS.QL_MAT]],
      [
        `INSERT INTO public.quote_version_totals (quote_version_id, organization_id, subtotal_cents, adjustments_cents, estimation_fee_cents, total_cents)
         VALUES ($1, $2, 100, 0, 0, 100)`,
        [noTotalsQv, IDS.ORG_DK],
      ],
    ] as const) {
      await expect(
        h.asUser(USERS.director, (db) => db.query(sql, [...params])),
      ).rejects.toThrow(/HistoricalFreezeError/);
    }

    // Node 2: checklist_templates DELETE & checklist_template_items / task_checklist_items parent repointing
    const activeTpl = '01941f00-0000-7000-8000-000000006210';
    const draftTpl = '01941f00-0000-7000-8000-000000006211';
    const tplItem1 = '01941f00-0000-7000-8000-000000006212';
    const lockedRun = '01941f00-0000-7000-8000-000000006213';
    const openRun = '01941f00-0000-7000-8000-000000006214';
    const lockedRunItem = '01941f00-0000-7000-8000-000000006215';

    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.checklist_templates
          (id, organization_id, template_key, version, kind, stage, applies_to, gate_code, signer_role, title_ru, title_en, status, created_by)
         VALUES
          ($1, $3, 'TPL_ACT_6210', 1, 'MILESTONE', 'STAGE_1_BOXES', 'PROJECT_STAGE', 'PRE_CLOSE_CONTAINMENT', 'SUPERVISOR', 'Активный', 'Active', 'DRAFT', $4),
          ($2, $3, 'TPL_DRF_6211', 1, 'MILESTONE', 'STAGE_1_BOXES', 'PROJECT_STAGE', 'PRE_CLOSE_CONTAINMENT', 'SUPERVISOR', 'Черновик', 'Draft', 'DRAFT', $4)`,
        [activeTpl, draftTpl, IDS.ORG_DK, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.checklist_template_items (id, organization_id, template_id, seq, item_key, text_ru, text_en)
         VALUES ($1, $2, $3, 1, 'CHK_1', 'Пункт 1', 'Item 1')`,
        [tplItem1, IDS.ORG_DK, activeTpl],
      );
      await db.query(
        "UPDATE public.checklist_templates SET status = 'ACTIVE', activated_at = now() WHERE id = $1",
        [activeTpl],
      );
    });

    await h.asUser(USERS.supervisor, async (db) => {
      await db.query(
        `INSERT INTO public.task_checklist_runs
          (id, organization_id, run_kind, project_id, stage, template_id, template_key, template_version, status)
         VALUES
          ($1, $3, 'MILESTONE', $4, 'STAGE_1_BOXES', $5, 'TPL_ACT_6210', 1, 'OPEN'),
          ($2, $3, 'MILESTONE', $4, 'STAGE_1_BOXES', $5, 'TPL_ACT_6210', 1, 'OPEN')`,
        [lockedRun, openRun, IDS.ORG_DK, IDS.PRJ_CLASSIC, activeTpl],
      );
      await db.query(
        `INSERT INTO public.task_checklist_items
          (id, organization_id, run_id, template_item_id, origin, seq, item_key, text_ru, text_en)
         VALUES ($1, $2, $3, $4, 'TEMPLATE', 1, 'CHK_1', 'Пункт 1', 'Item 1')`,
        [lockedRunItem, IDS.ORG_DK, lockedRun, tplItem1],
      );
      await db.query(
        'UPDATE public.task_checklist_runs SET locked_at = now() WHERE id = $1',
        [lockedRun],
      );
    });

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('UPDATE public.checklist_template_items SET template_id = $1 WHERE id = $2', [
          draftTpl,
          tplItem1,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.supervisor, (db) =>
        db.query('UPDATE public.task_checklist_items SET run_id = $1 WHERE id = $2', [
          openRun,
          lockedRunItem,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // Delete item on draft so FK wouldn't block if template delete were unguarded, or test active empty milestone template delete
    const emptyActiveTpl = '01941f00-0000-7000-8000-000000006219';
    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.checklist_templates
          (id, organization_id, template_key, version, kind, stage, applies_to, gate_code, signer_role, title_ru, title_en, status, activated_at, created_by)
         VALUES ($1, $2, 'TPL_ACT_EMPTY', 1, 'MILESTONE', 'STAGE_1_BOXES', 'PROJECT_STAGE', 'PRE_CLOSE_CONTAINMENT', 'SUPERVISOR', 'Пустой', 'Empty', 'ACTIVE', now(), $3)`,
        [emptyActiveTpl, IDS.ORG_DK, IDS.EMP_DIRECTOR],
      );
    });
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('DELETE FROM public.checklist_templates WHERE id = $1', [emptyActiveTpl]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // Node 4: sales_invoice_lines, purchase_invoice_lines, purchase_allocations, accounting_export_lines, billing_milestones
    const issuedSales2 = '01941f00-0000-7000-8000-000000006220';
    const exportBatchExported = '01941f00-0000-7000-8000-000000006221';
    const exportLine1 = '01941f00-0000-7000-8000-000000006222';
    const billSnap = '01941f00-0000-7000-8000-000000006223';
    const billPlanActive = '01941f00-0000-7000-8000-000000006224';
    const billPlanSup = '01941f00-0000-7000-8000-000000006225';
    const billSnap2 = '01941f00-0000-7000-8000-000000006226';
    const billMs1 = '01941f00-0000-7000-8000-000000006227';
    const billMs2 = '01941f00-0000-7000-8000-000000006228';
    const msSalesInv = '01941f00-0000-7000-8000-000000006229';

    await h.asUser(USERS.accountant, async (db) => {
      // Create second DRAFT sales invoice, issue SALES_INV_DRAFT, then attempt repointing line from ISSUED to DRAFT
      await db.query(
        `INSERT INTO public.sales_invoices
          (id, organization_id, kind, status, customer_id, project_id, project_code, rules_version_id, invoice_date, due_date, payment_terms, net_cents, vat_cents, gross_cents, created_by)
         VALUES ($1, $2, 'ESTIMATION_FEE', 'DRAFT', $3, $4, 'PRJ-LIM-CLASSIC', $5, '2026-11-25', '2026-12-10', 'NET_15', 30000, 5700, 35700, $6)`,
        [issuedSales2, IDS.ORG_DK, IDS.CUSTOMER_1, IDS.PRJ_CLASSIC, IDS.RULES_V1, IDS.EMP_ACCOUNTANT],
      );
      await db.query("SELECT public.rpc_n4_issue_sales_invoice($1, 'Issue for RT-S1-007')", [
        IDS.SALES_INV_DRAFT,
      ]);

      // Export batch with 1 QBO line (16 cells), transition DRAFT -> EXPORTED
      await db.query(
        `INSERT INTO public.accounting_export_batches
          (id, organization_id, format, status, period_key, rules_version_id, row_count, doc_count, created_by)
         VALUES ($1, $2, 'QBO_INVOICE_CSV', 'DRAFT', '2026-11', $3, 1, 1, $4)`,
        [exportBatchExported, IDS.ORG_DK, IDS.RULES_V1, IDS.EMP_ACCOUNTANT],
      );
      await db.query(
        `INSERT INTO public.accounting_export_lines
          (id, organization_id, export_batch_id, format, data_class, row_no, doc_ref, line_no, source_table, source_id, cells, row_sha256)
         VALUES ($1, $2, $3, 'QBO_INVOICE_CSV', 'SALES', 1, 'DK-2026-0001', 1, 'sales_invoices', $4,
                 array_fill('x'::text, array[16]), repeat('b', 64))`,
        [exportLine1, IDS.ORG_DK, exportBatchExported, IDS.SALES_INV_DRAFT],
      );
      await db.query(
        `UPDATE public.accounting_export_batches
            SET status = 'EXPORTED', external_accounting_hash = repeat('c', 64), exported_at = now(), exported_by = $2
          WHERE id = $1`,
        [exportBatchExported, IDS.EMP_ACCOUNTANT],
      );

      // Billing plans & milestones
      const s1 = await db.query<{ id: string }>(
        `SELECT public.rpc_n4_register_snapshot('CTR-03', 'INBOUND', 1, $1, $2, '2026-11', null, null, null, '{"m":1}'::jsonb, repeat('d', 64))::text AS id`,
        [IDS.RULES_V1, IDS.PRJ_CLASSIC],
      );
      const s2 = await db.query<{ id: string }>(
        `SELECT public.rpc_n4_register_snapshot('CTR-03', 'INBOUND', 1, $1, $2, '2026-12', null, null, null, '{"m":2}'::jsonb, repeat('e', 64))::text AS id`,
        [IDS.RULES_V1, IDS.PRJ_KNX],
      );
      expect(s1.rows[0]?.id).toBeTruthy();
      expect(s2.rows[0]?.id).toBeTruthy();
      await db.query(
        `INSERT INTO public.billing_plans (id, organization_id, project_id, project_code, customer_id, billing_snapshot_id, group_totals, status, created_by)
         VALUES
          ($1, $3, $4, 'PRJ-LIM-CLASSIC', $6, $7, '{"g":100000}'::jsonb, 'ACTIVE', $9),
          ($2, $3, $5, 'PRJ-LIM-KNX', $6, $8, '{"g":100000}'::jsonb, 'ACTIVE', $9)`,
        [
          billPlanActive,
          billPlanSup,
          IDS.ORG_DK,
          IDS.PRJ_CLASSIC,
          IDS.PRJ_KNX,
          IDS.CUSTOMER_1,
          s1.rows[0]!.id,
          s2.rows[0]!.id,
          IDS.EMP_ACCOUNTANT,
        ],
      );
      await db.query(
        `INSERT INTO public.billing_milestones (id, organization_id, plan_id, project_id, seq, milestone_code, bps, trigger_code, status, triggered_at)
         VALUES
          ($1, $3, $4, $6, 1, 'MS1_START', 4000, 'CONTRACT_SIGNED_START_CONFIRMED', 'ELIGIBLE', now()),
          ($2, $3, $5, $7, 1, 'MS1_START', 4000, 'CONTRACT_SIGNED_START_CONFIRMED', 'PLANNED', null)`,
        [billMs1, billMs2, IDS.ORG_DK, billPlanActive, billPlanSup, IDS.PRJ_CLASSIC, IDS.PRJ_KNX],
      );
      await db.query("UPDATE public.billing_plans SET status = 'SUPERSEDED' WHERE id = $1", [
        billPlanSup,
      ]);

      // Issue a milestone invoice linked to billMs1
      await db.query(
        `INSERT INTO public.sales_invoices
          (id, organization_id, kind, status, customer_id, project_id, project_code, plan_id, milestone_id, rules_version_id, invoice_date, due_date, payment_terms, net_cents, vat_cents, gross_cents, created_by)
         VALUES ($1, $2, 'MILESTONE', 'DRAFT', $3, $4, 'PRJ-LIM-CLASSIC', $5, $6, $7, '2026-11-26', '2026-12-11', 'NET_15', 40000, 7600, 47600, $8)`,
        [msSalesInv, IDS.ORG_DK, IDS.CUSTOMER_1, IDS.PRJ_CLASSIC, billPlanActive, billMs1, IDS.RULES_V1, IDS.EMP_ACCOUNTANT],
      );
      await db.query(
        `INSERT INTO public.sales_invoice_lines
          (organization_id, invoice_id, invoice_kind, line_no, item_class, description, quantity_milli, unit_price_cents, net_cents, vat_code, vat_bps, vat_cents, account_code)
         VALUES ($1, $2, 'MILESTONE', 1, 'INSTALLATION_WORKS', 'Milestone 1 (40%)', 1000, 40000, 40000, 'STANDARD_CY_19', 1900, 7600, '4000-STAGE')`,
        [IDS.ORG_DK, msSalesInv],
      );
      await db.query("SELECT public.rpc_n4_issue_sales_invoice($1, 'Issue MS1')", [msSalesInv]);
    });

    const draftQboBatch = '01941f00-0000-7000-8000-000000006230';
    await h.asUser(USERS.accountant, (db) =>
      db.query(
        `INSERT INTO public.accounting_export_batches (id, organization_id, format, status, period_key, rules_version_id, created_by)
         VALUES ($1, $2, 'QBO_INVOICE_CSV', 'DRAFT', '2026-12', $3, $4)`,
        [draftQboBatch, IDS.ORG_DK, IDS.RULES_V1, IDS.EMP_ACCOUNTANT],
      ),
    );

    void billSnap;
    void billSnap2;

    for (const [sql, params] of [
      // Detach sales_invoice_line from ISSUED invoice to DRAFT invoice
      [
        "UPDATE public.sales_invoice_lines SET invoice_id = $1 WHERE id = '01941f00-0000-7000-8000-000000000921'",
        [issuedSales2],
      ],
      // Detach purchase_invoice_line from APPROVED invoice (...0912) to PENDING_APPROVAL invoice (...0910)
      [
        "UPDATE public.purchase_invoice_lines SET purchase_invoice_id = $1, line_no = 99 WHERE id = '01941f00-0000-7000-8000-000000000913'",
        [IDS.PURCHASE_INV_1],
      ],
      // Repoint purchase_allocations.purchase_invoice_line_id
      [
        "UPDATE public.purchase_allocations SET purchase_invoice_line_id = $1 WHERE id = '01941f00-0000-7000-8000-000000000914'",
        [IDS.PURCHASE_LINE_1],
      ],
      // Detach accounting_export_lines from EXPORTED batch to DRAFT batch
      [
        'UPDATE public.accounting_export_lines SET export_batch_id = $1 WHERE id = $2',
        [draftQboBatch, exportLine1],
      ],
      // Mutate or delete billing_milestones under SUPERSEDED plan or linked ISSUED invoice
      ['UPDATE public.billing_milestones SET bps = 5000 WHERE id = $1', [billMs2]],
      ['DELETE FROM public.billing_milestones WHERE id = $1', [billMs2]],
      ['UPDATE public.billing_milestones SET plan_id = $1, seq = 2, milestone_code = \'MS2_MID\' WHERE id = $2', [billPlanActive, billMs2]],
      ['UPDATE public.billing_milestones SET bps = 5000 WHERE id = $1', [billMs1]],
    ] as const) {
      await expect(
        h.asUser(USERS.accountant, (db) => db.query(sql, [...params])),
      ).rejects.toThrow(/HistoricalFreezeError/);
    }
  });

  it('RT-S1-008: blocks physical DELETE on all 11 Node 5 HR/Asset tables and enforces Cyprus Law 35(I)/2007 consent on daily, hourly & monthly rate cuts', async () => {
    // Seed temporary rows for any Node 5 operational tables so DELETE targets real rows
    const shiftId = '01941f00-0000-7000-8000-000000006301';
    const escId = '01941f00-0000-7000-8000-000000006302';
    const pipId = '01941f00-0000-7000-8000-000000006303';
    const offId = '01941f00-0000-7000-8000-000000006304';
    const assetToolId = '01941f00-0000-7000-8000-000000006305';
    const assetVanId = '01941f00-0000-7000-8000-000000006306';
    const assetMftId = '01941f00-0000-7000-8000-000000006307';
    const assignId = '01941f00-0000-7000-8000-000000006308';
    const vehId = '01941f00-0000-7000-8000-000000006309';
    const instId = '01941f00-0000-7000-8000-000000006310';

    await h.asAdmin(async (db) => {
      await db.query(
        `INSERT INTO public.attendance_shifts (id, organization_id, employee_id, client_uuid, project_id, started_at, ended_at, status)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000006311', $4, now() - interval '2 hours', now() - interval '1 hour', 'CLOSED')`,
        [shiftId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC],
      );
      await db.query(
        `INSERT INTO public.performance_escalations (id, organization_id, employee_id, signals, state, benchmark_verdict)
         VALUES ($1, $2, $3, array['HIGH_REWORK_RATE']::public.escalation_signal[], 'SIGNAL_OPEN', 'NORM_CONFIRMED')`,
        [escId, IDS.ORG_DK, IDS.EMP_E_STD],
      );
      await db.query(
        `INSERT INTO public.pip_plans (id, organization_id, escalation_id, employee_id, supervising_ae_id, status, start_date, end_date, target_output_bps, target_rework_max_bps, objectives_text)
         VALUES ($1, $2, $3, $4, $5, 'PENDING_APPROVAL', '2027-01-10', '2027-02-10', 9000, 500, 'Improve Stage 1 alignment')`,
        [pipId, IDS.ORG_DK, escId, IDS.EMP_E_STD, IDS.EMP_AE],
      );
      await db.query(
        `INSERT INTO public.employee_offboardings (id, organization_id, employee_id, kind, status, planned_effective_date, reason, requested_by)
         VALUES ($1, $2, $3, 'RESIGNATION', 'PENDING_APPROVAL', '2027-03-01', 'Voluntary relocation notice', $4)`,
        [offId, IDS.ORG_DK, IDS.EMP_APR, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.assets (id, organization_id, asset_tag, asset_kind, serial_number, asset_status)
         VALUES
          ($1, $4, 'DK-TOOL-6305', 'POWER_TOOL', 'SN-6305', 'AVAILABLE'),
          ($2, $4, 'DK-VAN-6306', 'VEHICLE', 'SN-6306', 'AVAILABLE'),
          ($3, $4, 'DK-MFT-6307', 'TEST_INSTRUMENT', 'SN-6307', 'AVAILABLE')`,
        [assetToolId, assetVanId, assetMftId, IDS.ORG_DK],
      );
      await db.query(
        `INSERT INTO public.asset_assignments (id, organization_id, asset_id, employee_id, assigned_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [assignId, IDS.ORG_DK, assetToolId, IDS.EMP_E_STD, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.vehicles (id, organization_id, asset_id, asset_kind, plate_number, make, model)
         VALUES ($1, $2, $3, 'VEHICLE', 'KAA-630', 'Ford', 'Transit Custom')`,
        [vehId, IDS.ORG_DK, assetVanId],
      );
      await db.query(
        `INSERT INTO public.test_instruments (id, organization_id, asset_id, asset_kind, instrument_type, calibration_required, calibration_interval_months, calibration_due_date, instrument_status)
         VALUES ($1, $2, $3, 'TEST_INSTRUMENT', 'MULTIFUNCTION_INSTALLATION_TESTER', true, 12, '2030-12-31', 'ACTIVE')`,
        [instId, IDS.ORG_DK, assetMftId],
      );
    });

    const node5ProtectedDeletes: ReadonlyArray<readonly [string, string]> = [
      ['employee_comp_profiles', '01941f00-0000-7000-8000-000000000410'],
      ['employees', IDS.EMP_EE_NO_LIC],
      ['attendance_shifts', shiftId],
      ['performance_escalations', escId],
      ['pip_plans', pipId],
      ['employee_offboardings', offId],
      ['employee_licenses', IDS.LIC_EE_ETEK],
      ['assets', assetVanId],
      ['asset_assignments', assignId],
      ['vehicles', vehId],
      ['test_instruments', instId],
    ];

    for (const [tbl, rowId] of node5ProtectedDeletes) {
      await expect(
        h.asUser(USERS.director, (db) =>
          db.query(`DELETE FROM public.${tbl} WHERE id = $1`, [rowId]),
        ),
        `Expected physical DELETE on public.${tbl} to throw HistoricalFreezeError`,
      ).rejects.toThrow(/HistoricalFreezeError/);
    }

    // Cyprus Law 35(I)/2007 rate-cut guards:
    // 1) Whitespace employee_consent_ref = '   ' on base_daily_rate_cents cut (10000 -> 9000) -> ConsentRequired
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.employee_comp_profiles
            (organization_id, employee_id, pay_mode, base_daily_rate_cents, effective_from, approval_status, reason, employee_consent_ref, proposed_by, decided_by, decided_at)
           VALUES ($1, $2, 'PIECEWORK_WITH_BASE_FLOOR', 9000, '2026-06-01', 'APPROVED', 'Attempted daily rate cut with spaces', '   ', $3, $3, now())`,
          [IDS.ORG_DK, IDS.EMP_E_STD, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toThrow(/ConsentRequired/);

    // 2) Hourly rate cut on ITR (HOURLY_PLUS_QUALITY_BONUS: 2500 -> 2200) without consent -> ConsentRequired
    await h.asUser(USERS.director, (db) =>
      db.query(
        `INSERT INTO public.employee_comp_profiles
          (organization_id, employee_id, pay_mode, hourly_rate_cents, itr_quality_bonus_cap_bps, effective_from, approval_status, reason, proposed_by, decided_by, decided_at)
         VALUES ($1, $2, 'HOURLY_PLUS_QUALITY_BONUS', 2500, 2000, '2026-01-01', 'APPROVED', 'Initial EE hourly rate', $3, $3, now())`,
        [IDS.ORG_DK, IDS.EMP_EE, IDS.EMP_DIRECTOR],
      ),
    );
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.employee_comp_profiles
            (organization_id, employee_id, pay_mode, hourly_rate_cents, itr_quality_bonus_cap_bps, effective_from, approval_status, reason, employee_consent_ref, proposed_by, decided_by, decided_at)
           VALUES ($1, $2, 'HOURLY_PLUS_QUALITY_BONUS', 2200, 2000, '2026-06-01', 'APPROVED', 'Attempted hourly cut without consent', null, $3, $3, now())`,
          [IDS.ORG_DK, IDS.EMP_EE, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toThrow(/ConsentRequired/);

    // 3) Monthly fixed cut on MANAGEMENT_FIXED (ACCOUNTANT: 320000 -> 290000) without consent -> ConsentRequired; with valid consent -> succeeds
    await h.asUser(USERS.director, (db) =>
      db.query(
        `INSERT INTO public.employee_comp_profiles
          (organization_id, employee_id, pay_mode, monthly_fixed_cents, effective_from, approval_status, reason, proposed_by, decided_by, decided_at)
         VALUES ($1, $2, 'MANAGEMENT_FIXED', 320000, '2026-01-01', 'APPROVED', 'Initial Accountant monthly salary', $3, $3, now())`,
        [IDS.ORG_DK, IDS.EMP_ACCOUNTANT, IDS.EMP_DIRECTOR],
      ),
    );
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.employee_comp_profiles
            (organization_id, employee_id, pay_mode, monthly_fixed_cents, effective_from, approval_status, reason, employee_consent_ref, proposed_by, decided_by, decided_at)
           VALUES ($1, $2, 'MANAGEMENT_FIXED', 290000, '2026-06-01', 'APPROVED', 'Attempted monthly cut with 2-char ref', 'x ', $3, $3, now())`,
          [IDS.ORG_DK, IDS.EMP_ACCOUNTANT, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toThrow(/ConsentRequired/);

    await h.asUser(USERS.director, (db) =>
      db.query(
        `INSERT INTO public.employee_comp_profiles
          (organization_id, employee_id, pay_mode, monthly_fixed_cents, effective_from, approval_status, reason, employee_consent_ref, proposed_by, decided_by, decided_at)
         VALUES ($1, $2, 'MANAGEMENT_FIXED', 290000, '2026-06-01', 'APPROVED', 'Agreed reduced 4-day schedule', 'CONSENT-CY-2026-44', $3, $3, now())`,
        [IDS.ORG_DK, IDS.EMP_ACCOUNTANT, IDS.EMP_DIRECTOR],
      ),
    );
  });

  it('RT-S1-010: enforces STAND_DOWN clock-in/TASK_START fuse (including expired override), ShiftStartImmutable, live ON_SHIFT GPS & LATE_GALLERY_UPLOAD PONR HARD_BLOCK', async () => {
    const nowIso = new Date().toISOString();
    const openShiftId = '01941f00-0000-7000-8000-000000006401';
    const liveShiftAeId = '01941f00-0000-7000-8000-000000006402';

    // 1. Open an ON_SHIFT row for EMP_E_STD before STAND_DOWN_ACTIVE; verify ShiftStartImmutable on started_at backdating
    await h.asUser(USERS.eStd, (db) =>
      db.query(
        `INSERT INTO public.attendance_shifts
          (id, organization_id, employee_id, client_uuid, project_id, started_at, status, start_lat_e6, start_lon_e6, start_accuracy_m, start_geofence)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000006403', $4, now() - interval '30 minutes', 'ON_SHIFT', 34678600, 33041300, 8, 'INSIDE')`,
        [openShiftId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC],
      ),
    );

    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query(
          "UPDATE public.attendance_shifts SET started_at = started_at - interval '6 hours' WHERE id = $1",
          [openShiftId],
        ),
      ),
    ).rejects.toThrow(/ShiftStartImmutable/);

    // 2. Activate STAND_DOWN_ACTIVE on PRJ_CLASSIC: blocks new CLOCK_IN for EMP_AE, NEVER blocks closing openShiftId -> CLOSED
    await h.asUser(USERS.director, (db) =>
      db.query(
        "UPDATE public.projects SET stand_down_status = 'STAND_DOWN_ACTIVE', stand_down_reason = 'P0 burn gap > 1500 bps' WHERE id = $1",
        [IDS.PRJ_CLASSIC],
      ),
    );

    await expect(
      h.asUser(USERS.ae, (db) =>
        db.query(
          `INSERT INTO public.attendance_shifts
            (organization_id, employee_id, client_uuid, project_id, started_at, status)
           VALUES ($1, $2, '01941f00-0000-7000-8000-000000006404', $3, now(), 'ON_SHIFT')`,
          [IDS.ORG_DK, IDS.EMP_AE, IDS.PRJ_CLASSIC],
        ),
      ),
    ).rejects.toThrow(/STAND_DOWN_ACTIVE/);

    // Closing already-open shift succeeds even while STAND_DOWN_ACTIVE!
    await h.asUser(USERS.eStd, (db) =>
      db.query(
        "UPDATE public.attendance_shifts SET status = 'CLOSED', ended_at = now() WHERE id = $1",
        [openShiftId],
      ),
    );

    // 3. Expired STAND_DOWN_OVERRIDDEN still blocks both CLOCK_IN and TASK_START
    await h.asUser(USERS.director, (db) =>
      db.query(
        `UPDATE public.projects
            SET stand_down_status = 'STAND_DOWN_OVERRIDDEN',
                stand_down_overridden_by = $2,
                stand_down_override_until = now() - interval '5 minutes',
                stand_down_reason = 'Expired emergency override window'
          WHERE id = $1`,
        [IDS.PRJ_CLASSIC, IDS.EMP_DIRECTOR],
      ),
    );

    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query(
          `INSERT INTO public.attendance_shifts
            (organization_id, employee_id, client_uuid, project_id, started_at, status)
           VALUES ($1, $2, '01941f00-0000-7000-8000-000000006405', $3, now(), 'ON_SHIFT')`,
          [IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC],
        ),
      ),
    ).rejects.toThrow(/STAND_DOWN_ACTIVE/);

    const expiredTaskStartEnv = {
      envelope_version: 1,
      envelope_id: '01941f00-0000-7000-8000-000000006406',
      organization_id: IDS.ORG_DK,
      device_id: '01941f00-0000-7000-8000-000000006407',
      field_session_mode: 'BYOD_PERSONAL_PWA',
      employee_id: IDS.EMP_E_STD,
      client_app_version: '1.0.0',
      device_clock: {
        sent_at_device: nowIso,
        monotonic_ms: 3000,
        tz_offset_min: 120,
        server_clock_offset_ms: 0,
      },
      batch: [
        {
          client_mutation_id: '01941f00-0000-7000-8000-000000006408',
          seq: 1,
          kind: 'TASK_START',
          entity_type: 'field_task',
          entity_id: IDS.TASK_1,
          base_row_version: 1,
          created_at_device: nowIso,
          payload: {},
        },
      ],
    };
    const expiredStartRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(expiredTaskStartEnv)],
      ),
    );
    expect(expiredStartRes.rows[0]?.res.results[0]).toMatchObject({
      status: 'REJECTED',
      reject_code: 'STAND_DOWN_ACTIVE',
    });

    // Restore NORMAL_OPS and open a live shift for EMP_AE and a live shift for EMP_E_STD
    const liveShiftEStdId = '01941f00-0000-7000-8000-000000006409';
    await h.asUser(USERS.director, (db) =>
      db.query("UPDATE public.projects SET stand_down_status = 'NORMAL_OPS' WHERE id = $1", [
        IDS.PRJ_CLASSIC,
      ]),
    );
    await h.asUser(USERS.ae, (db) =>
      db.query(
        `INSERT INTO public.attendance_shifts (id, organization_id, employee_id, client_uuid, project_id, started_at, status)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000006410', $4, now() - interval '20 minutes', 'ON_SHIFT')`,
        [liveShiftAeId, IDS.ORG_DK, IDS.EMP_AE, IDS.PRJ_CLASSIC],
      ),
    );
    await h.asUser(USERS.eStd, (db) =>
      db.query(
        `INSERT INTO public.attendance_shifts (id, organization_id, employee_id, client_uuid, project_id, started_at, status)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000006411', $4, now() - interval '20 minutes', 'ON_SHIFT')`,
        [liveShiftEStdId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC],
      ),
    );

    // 4. GPS shift_id validation: rejects CLOSED shift (openShiftId), peer's shift (liveShiftAeId), and forged UUID
    for (const [idx, badShiftId] of [
      ['6420', openShiftId],
      ['6422', liveShiftAeId],
      ['6424', '01941f00-0000-7000-8000-000000006499'],
    ] as const) {
      const nextId = String(Number(idx) + 1);
      const env = {
        ...expiredTaskStartEnv,
        envelope_id: `01941f00-0000-7000-8000-00000000${idx}`,
        batch: [
          {
            client_mutation_id: `01941f00-0000-7000-8000-00000000${nextId}`,
            seq: 1,
            kind: 'MEDIA_REGISTER',
            entity_type: 'task_media_asset',
            entity_id: `01941f00-0000-7000-8000-00000001${idx}`,
            base_row_version: null,
            created_at_device: nowIso,
            shift_id: badShiftId,
            payload: {
              project_id: IDS.PRJ_CLASSIC,
              task_id: IDS.TASK_1,
              subject_type: 'TASK',
              subject_id: IDS.TASK_1,
              client_media_id: `01941f00-0000-7000-8000-00000002${idx}`,
              purpose: 'DOD_EVIDENCE',
              media_type: 'PHOTO',
              width_px: 2048,
              height_px: 1536,
              resolution_label: '2048x1536',
              size_bytes: 320000,
              sha256_checksum: 'a'.repeat(64),
              gps_captured: true,
              gps_lat_e7: 346786000,
              gps_lon_e7: 330413000,
              geofence_status: 'VERIFIED',
            },
          },
        ],
      };
      const gpsRes = await h.asUser(USERS.eStd, (db) =>
        db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
          'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
          [JSON.stringify(env)],
        ),
      );
      expect(gpsRes.rows[0]?.res.results[0]).toMatchObject({
        status: 'REJECTED',
        reject_code: 'GPS_REQUIRES_LIVE_ON_SHIFT',
      });
    }

    // 5. LATE_GALLERY_UPLOAD server-side computation & HARD_BLOCK on is_point_of_no_return = true
    await h.asAdmin((db) =>
      db.query('UPDATE public.field_tasks SET is_point_of_no_return = true WHERE id = $1', [
        IDS.TASK_1,
      ]),
    );

    const staleExifIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(); // 120m > 15m window
    const latePonrEnv = {
      ...expiredTaskStartEnv,
      envelope_id: '01941f00-0000-7000-8000-000000006430',
      batch: [
        {
          client_mutation_id: '01941f00-0000-7000-8000-000000006431',
          seq: 1,
          kind: 'MEDIA_REGISTER',
          entity_type: 'task_media_asset',
          entity_id: '01941f00-0000-7000-8000-000000006432',
          base_row_version: null,
          created_at_device: nowIso,
          shift_id: liveShiftEStdId,
          payload: {
            project_id: IDS.PRJ_CLASSIC,
            task_id: IDS.TASK_1,
            subject_type: 'TASK',
            subject_id: IDS.TASK_1,
            client_media_id: '01941f00-0000-7000-8000-000000006433',
            purpose: 'DOD_EVIDENCE',
            media_type: 'PHOTO',
            capture_source: 'FRESH_ON_SHIFT_GALLERY',
            capture_freshness_status: 'CAPTURE_FRESH_VERIFIED', // client lies!
            exif_datetime_original: staleExifIso,
            width_px: 2048,
            height_px: 1536,
            resolution_label: '2048x1536',
            size_bytes: 340000,
            sha256_checksum: 'b'.repeat(64),
            gps_captured: true,
            gps_lat_e7: 346786000,
            gps_lon_e7: 330413000,
            geofence_status: 'NO_EXIF',
          },
        },
      ],
    };

    const latePonrRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(latePonrEnv)],
      ),
    );
    expect(latePonrRes.rows[0]?.res.results[0]).toMatchObject({
      status: 'REJECTED',
      reject_code: 'LATE_GALLERY_UPLOAD_BLOCKED_ON_PONR',
    });

    // Explicit SUPERVISOR override (node2.supervisor_late_media_override='on' + qa.verdict.write + dos.change_reason >= 3) persists LATE_GALLERY_UPLOAD,
    // and tg_qa_verdicts_media_gate then blocks APPROVED without reason_text >= 3 and permits with reason_text >= 3
    const overriddenMediaId = '01941f00-0000-7000-8000-000000006435';
    const supShiftId = '01941f00-0000-7000-8000-000000006436';
    await h.asUser(USERS.supervisor, async (db) => {
      await db.query(
        `INSERT INTO public.attendance_shifts (id, organization_id, employee_id, client_uuid, project_id, started_at, status)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000006437', $4, now() - interval '15 minutes', 'ON_SHIFT')`,
        [supShiftId, IDS.ORG_DK, IDS.EMP_SUPERVISOR, IDS.PRJ_CLASSIC],
      );
      await db.query("SELECT set_config('node2.supervisor_late_media_override', 'on', true)");
      await db.query(
        "SELECT set_config('dos.change_reason', 'Basement concrete slab Faraday dead-zone verified by supervisor', true)",
      );
      const ovEnv = {
        ...latePonrEnv,
        envelope_id: '01941f00-0000-7000-8000-000000006438',
        employee_id: IDS.EMP_SUPERVISOR,
        batch: [
          {
            ...latePonrEnv.batch[0]!,
            client_mutation_id: '01941f00-0000-7000-8000-000000006439',
            entity_id: overriddenMediaId,
            shift_id: supShiftId,
            payload: {
              ...latePonrEnv.batch[0]!.payload,
              client_media_id: '01941f00-0000-7000-8000-000000006440',
            },
          },
        ],
      };
      const ovRes = await db.query<{ res: { results: Array<{ status: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(ovEnv)],
      );
      expect(ovRes.rows[0]?.res.results[0]?.status).toBe('APPLIED');
    });

    await h.asAdmin((db) =>
      db.query(
        `UPDATE public.task_media_assets
            SET state = 'R2_COMPLETE', r2_uploaded_at = now(), r2_object_key = 'org/' || $2::text || '/ponr.jpg'
          WHERE id = $1`,
        [overriddenMediaId, IDS.ORG_DK],
      ),
    );

    const storedFreshness = await h.db.query<{ s: string }>(
      'SELECT capture_freshness_status::text AS s FROM public.task_media_assets WHERE id = $1',
      [overriddenMediaId],
    );
    expect(storedFreshness.rows[0]?.s).toBe('LATE_GALLERY_UPLOAD');

    await expect(
      h.asUser(USERS.supervisor, (db) =>
        db.query(
          `INSERT INTO public.qa_verdicts
            (organization_id, task_id, verdict, reviewer_employee_id, reviewer_role, review_basis, photo_quality_score, accepted_qty_milli, reason_text)
           VALUES ($1, $2, 'APPROVED', $3, 'SUPERVISOR', 'PHOTO_REVIEW', 4, 1000, '  ')`,
          [IDS.ORG_DK, IDS.TASK_1, IDS.EMP_SUPERVISOR],
        ),
      ),
    ).rejects.toThrow(/LATE_GALLERY_UPLOAD_BLOCKED_ON_PONR/);

    await h.asUser(USERS.supervisor, (db) =>
      db.query(
        `INSERT INTO public.qa_verdicts
          (organization_id, task_id, verdict, reviewer_employee_id, reviewer_role, review_basis, photo_quality_score, accepted_qty_milli, reason_text)
         VALUES ($1, $2, 'APPROVED', $3, 'SUPERVISOR', 'PHOTO_REVIEW', 4, 1000, 'Verified basement pre-cover photo against physical conduit markers')`,
        [IDS.ORG_DK, IDS.TASK_1, IDS.EMP_SUPERVISOR],
      ),
    );
  });

  it('RT-S1-021: enforces SQL HITL reason >= 3 & automatic payroll_audit_log on Node 3 overrides, plus quote_versions solve/override/negative-contribution guards', async () => {
    // 1. Node 3 override tables reject empty/short reason (< 3) or missing decided_by on APPROVED/REJECTED
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.rework_cost_entries
            (organization_id, project_id, rework_id, cause, queue, fault_employee_id, assignee_employee_id, w_rework_minutes_tenths, conditions_bps, c_rework_cents, deducted_cents, debt_opened_cents, status, reason)
           VALUES ($1, $2, '01941f00-0000-7000-8000-000000006501', 'SELF_DEFECT', 'SELF_REWORK', $3, $3, 60, 10000, 2000, 2000, 0, 'APPROVED', '  ')`,
          [IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.EMP_E_STD],
        ),
      ),
    ).rejects.toThrow();

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.itr_quality_bonuses
            (organization_id, employee_id, period_key, itr_pay_cents, coefficient_bps, target_bps, bonus_cents, metrics, status, decided_by, reason)
           VALUES ($1, $2, '2026-12', 5000, 8000, 2000, 800, '{}'::jsonb, 'APPROVED', null, 'Valid reason without decided_by')`,
          [IDS.ORG_DK, IDS.EMP_EE],
        ),
      ),
    ).rejects.toThrow();

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.budget_transfers
            (organization_id, budget_id, from_pocket, to_pocket, stage, amount_cents, status, reason, decided_by)
           VALUES ($1, '01941f00-0000-7000-8000-000000000801', 'P3_BUFFER_AWP', 'P2_MOTIVATION', 'STAGE_1_BOXES', 500, 'APPROVED', 'ab', $2)`,
          [IDS.ORG_DK, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toThrow();

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.payroll_audit_log (organization_id, entity_type, entity_id, decision, actor_id, reason)
           VALUES ($1, 'manual_test', '01941f00-0000-7000-8000-000000006502', 'APPROVED', $2, ' ')`,
          [IDS.ORG_DK, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toThrow();

    // Valid APPROVED / REJECTED decisions on rework_cost_entries, itr_quality_bonuses, eop_bonus_runs, budget_transfers auto-log to payroll_audit_log
    const rwkEntryId = '01941f00-0000-7000-8000-000000006503';
    const itrBonusId = '01941f00-0000-7000-8000-000000006504';
    const btrId = '01941f00-0000-7000-8000-000000006505';
    const seededEopId = '01941f00-0000-7000-8000-000000000820';

    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.rework_cost_entries
          (id, organization_id, project_id, rework_id, cause, queue, fault_employee_id, assignee_employee_id, w_rework_minutes_tenths, conditions_bps, c_rework_cents, deducted_cents, debt_opened_cents, status, reason)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000006506', 'SELF_DEFECT', 'SELF_REWORK', $4, $4, 60, 10000, 2000, 2000, 0, 'APPROVED', 'Confirmed rework act #6503')`,
        [rwkEntryId, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.EMP_E_STD],
      );
      await db.query(
        `INSERT INTO public.itr_quality_bonuses
          (id, organization_id, employee_id, period_key, itr_pay_cents, coefficient_bps, target_bps, bonus_cents, metrics, status, decided_by, decided_at, reason)
         VALUES ($1, $2, $3, '2026-12', 5000, 9000, 2000, 900, '{}'::jsonb, 'REJECTED', $4, now(), 'Deferred pending protocol sign-off')`,
        [itrBonusId, IDS.ORG_DK, IDS.EMP_EE, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `UPDATE public.eop_bonus_runs
            SET status = 'APPROVED', decided_by = $2, decided_at = now(), reason = 'Final EoP buffer settlement approved'
          WHERE id = $1`,
        [seededEopId, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.budget_transfers
          (id, organization_id, budget_id, from_pocket, to_pocket, stage, amount_cents, status, reason, decided_by, decided_at)
         VALUES ($1, $2, '01941f00-0000-7000-8000-000000000801', 'P3_BUFFER_AWP', 'P2_MOTIVATION', 'STAGE_1_BOXES', 900, 'APPROVED', 'Calibration transfer approved', $3, now())`,
        [btrId, IDS.ORG_DK, IDS.EMP_DIRECTOR],
      );
    });

    const auditRows = await h.asUser(USERS.director, (db) =>
      db.query<{ entity_type: string; entity_id: string; decision: string }>(
        'SELECT entity_type, entity_id::text, decision::text FROM public.payroll_audit_log WHERE entity_id IN ($1, $2, $3, $4)',
        [rwkEntryId, itrBonusId, seededEopId, btrId],
      ),
    );
    expect(auditRows.rows).toHaveLength(4);
    expect(auditRows.rows.find((r) => r.entity_id === itrBonusId)?.decision).toBe('REJECTED');

    // 2. quote_versions: QuoteGraphSolveMismatch, 3-char override reason, and ESTIMATOR/EE forbidden from override_* or clearing has_negative_line_contribution
    const knxSolveId = '01941f00-0000-7000-8000-000000006510';
    await h.asUser(USERS.ee, (db) =>
      db.query(
        `INSERT INTO public.graph_solves (id, organization_id, project_id, input_hash, output_hash, solver_version, rules_version_id, status, alerts, outputs, created_by)
         VALUES ($1, $2, $3, repeat('1', 64), repeat('2', 64), '1.0.0', $4, 'OK', '[]'::jsonb, '{"bom":[]}'::jsonb, $5)`,
        [knxSolveId, IDS.ORG_DK, IDS.PRJ_KNX, IDS.RULES_V1, IDS.EMP_EE],
      ),
    );

    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query('UPDATE public.quote_versions SET graph_solve_id = $1 WHERE id = $2', [
          knxSolveId,
          IDS.QV_CLASSIC_V1,
        ]),
      ),
    ).rejects.toThrow(/QuoteGraphSolveMismatch/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          "UPDATE public.quote_versions SET negative_contribution_override_by = $2, negative_contribution_override_reason = 'x' WHERE id = $1",
          [IDS.QV_CLASSIC_V1, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toThrow();

    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query(
          "UPDATE public.quote_versions SET negative_contribution_override_by = $2, negative_contribution_override_reason = 'Estimator forged override' WHERE id = $1",
          [IDS.QV_CLASSIC_V1, IDS.EMP_ESTIMATOR],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await h.asUser(USERS.director, (db) =>
      db.query('UPDATE public.quote_versions SET has_negative_line_contribution = true WHERE id = $1', [
        IDS.QV_CLASSIC_V1,
      ]),
    );

    for (const actor of [USERS.estimator, USERS.ee]) {
      await expect(
        h.asUser(actor, (db) =>
          db.query(
            'UPDATE public.quote_versions SET has_negative_line_contribution = false WHERE id = $1',
            [IDS.QV_CLASSIC_V1],
          ),
        ),
      ).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('RT-S1-022: requires reason & audits trust_level / login_enabled updates, prevents SYSTEM_ENGINE spoofing, and preserves REJECTED in hr.audit_row', async () => {
    // 1. Updating trust_level without dos.change_reason >= 3 fails with ReasonRequired
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query("UPDATE public.employees SET trust_level = 'HIGH_TRUST_BENCHMARK' WHERE id = $1", [
          IDS.EMP_E_STD,
        ]),
      ),
    ).rejects.toThrow(/ReasonRequired/);

    // 2. Spoofing 'SYSTEM:...' reason (and even dos.system_engine = 'on') under authenticated logs HUMAN_ACTION, never SYSTEM_ENGINE
    await h.asUser(USERS.director, async (db) => {
      await db.query("SELECT set_config('dos.system_engine', 'on', true)");
      await db.query(
        "SELECT set_config('dos.change_reason', 'SYSTEM: spoofed benchmark promotion', true)",
      );
      await db.query(
        "UPDATE public.employees SET trust_level = 'HIGH_TRUST_BENCHMARK', login_enabled = false WHERE id = $1",
        [IDS.EMP_E_STD],
      );
    });

    const empAudits = await h.asUser(USERS.director, (db) =>
      db.query<{ entry_source: string; approval_status: string | null; reason: string }>(
        "SELECT entry_source, approval_status::text, reason FROM public.hr_audit_log WHERE subject_table = 'employees' AND subject_id = $1 AND action = 'UPDATE:employees'",
        [IDS.EMP_E_STD],
      ),
    );
    expect(empAudits.rows).toHaveLength(1);
    expect(empAudits.rows[0]?.entry_source).toBe('HUMAN_ACTION');
    expect(empAudits.rows[0]?.approval_status).toBe('APPROVED');

    // 3. Rejecting a PENDING_APPROVAL employee_comp_profiles row logs approval_status = 'REJECTED' (not 'APPROVED')
    const pendingCompId = '01941f00-0000-7000-8000-000000006601';
    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.employee_comp_profiles
          (id, organization_id, employee_id, pay_mode, base_daily_rate_cents, effective_from, approval_status, reason, proposed_by)
         VALUES ($1, $2, $3, 'PIECEWORK_WITH_BASE_FLOOR', 12000, '2027-01-01', 'PENDING_APPROVAL', 'Proposed Q1 rate bump', $4)`,
        [pendingCompId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.EMP_DIRECTOR],
      );
      await db.query("SELECT set_config('dos.change_reason', 'Deferred to Q2 budget review', true)");
      await db.query(
        "UPDATE public.employee_comp_profiles SET approval_status = 'REJECTED', decided_by = $2, decided_at = now() WHERE id = $1",
        [pendingCompId, IDS.EMP_DIRECTOR],
      );
    });

    const compAudits = await h.asUser(USERS.director, (db) =>
      db.query<{ approval_status: string; entry_source: string }>(
        "SELECT approval_status::text, entry_source FROM public.hr_audit_log WHERE subject_table = 'employee_comp_profiles' AND subject_id = $1 AND action = 'UPDATE:employee_comp_profiles'",
        [pendingCompId],
      ),
    );
    expect(compAudits.rows[0]).toEqual({
      approval_status: 'REJECTED',
      entry_source: 'HUMAN_ACTION',
    });
  });

  it('RT-S1-023b: freezes all 15 Node 1 route-graph tables once project leaves OPEN while permitting canonical operational lifecycle transitions', async () => {
    const nSrc = '01941f00-0000-7000-8000-000000006701';
    const nSock = '01941f00-0000-7000-8000-000000006702';
    const edge1 = '01941f00-0000-7000-8000-000000006703';
    const wire1 = '01941f00-0000-7000-8000-000000006704';
    const opening1 = '01941f00-0000-7000-8000-000000006705';
    const drv1 = '01941f00-0000-7000-8000-000000006706';
    const stair1 = '01941f00-0000-7000-8000-000000006707';

    // Populate graph while PRJ_CLASSIC is still OPEN
    await h.asUser(USERS.ee, async (db) => {
      await db.query(
        `INSERT INTO public.plan_nodes (id, organization_id, project_id, floor_id, tab, kind, pos_x_px, pos_y_px, z_top_mm)
         VALUES
          ($1, $3, $4, $5, 'SOCKETS_DEDICATED_POWER', 'DB_ANCHOR', 100, 100, 1600),
          ($2, $3, $4, $5, 'SOCKETS_DEDICATED_POWER', 'SOCKET_OUTLET', 250, 100, 350)`,
        [nSrc, nSock, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF],
      );
      await db.query(
        `INSERT INTO public.conduit_edges (id, organization_id, project_id, floor_id, layer, conduit_category, diameter_mm, from_node_id, to_node_id, pull_status)
         VALUES ($1, $2, $3, $4, 'FLOOR_RED', 'POWER_230V', 20, $5, $6, 'PLANNED')`,
        [edge1, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF, nSrc, nSock],
      );
      await db.query(
        `INSERT INTO public.conduit_wires (id, organization_id, project_id, conduit_edge_id, owner_node_id, tag_code, role, cable_class, csa_x10, bs_color)
         VALUES ($1, $2, $3, $4, $5, 'L1-67', 'PERM_LIVE', 'LV_POWER', 25, 'BROWN')`,
        [wire1, IDS.ORG_DK, IDS.PRJ_CLASSIC, edge1, nSock],
      );
      await db.query(
        `INSERT INTO public.openings (id, organization_id, project_id, floor_id, kind, diameter_mm, z_center_mm, pos_x_px, pos_y_px, host_material, executed_by, status)
         VALUES ($1, $2, $3, $4, 'CONDUIT_PASSAGE', 50, 2600, 180, 100, 'REINFORCED_CONCRETE', 'BUILDER_BWIC', 'PLANNED')`,
        [opening1, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF],
      );
      await db.query(
        `INSERT INTO public.led_drivers (id, organization_id, project_id, floor_id, plan_node_id, kind, mounting_zone, output_voltage_dc, control_protocol, computed_total_strip_mw, selected_driver_rating_w, ip_rating)
         VALUES ($1, $2, $3, $4, $5, 'STAIRCASE_UNIT', 'LOCAL_SERVICE_HATCH', 24, 'STAIR_CASCADE_SENSOR', 40000, 100, 'IP20')`,
        [drv1, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF, nSrc],
      );
      await db.query(
        `INSERT INTO public.staircase_units (id, organization_id, project_id, led_driver_id, anchor_floor_id, step_count, step_strip_length_mm, tread_mm, riser_mm, watts_per_meter_x10, distribution, collector_box_node_id)
         VALUES ($1, $2, $3, $4, $5, 16, 900, 280, 175, 96, 'FLEX_D16_FAN', $6)`,
        [stair1, IDS.ORG_DK, IDS.PRJ_CLASSIC, drv1, IDS.FLOOR_GF, nSrc],
      );
    });

    // Repointing project_id is forbidden even while OPEN
    await expect(
      h.asUser(USERS.ee, (db) =>
        db.query('UPDATE public.floors SET project_id = $1 WHERE id = $2', [
          IDS.PRJ_KNX,
          IDS.FLOOR_GF,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // Approve quote -> PRJ_CLASSIC becomes SIGNED (and PRJ_KNX becomes SIGNING_LOCKED)
    await h.asUser(USERS.director, (db) =>
      db.query("UPDATE public.quote_versions SET status = 'APPROVED', frozen_by = $2 WHERE id = $1", [
        IDS.QV_CLASSIC_V1,
        IDS.EMP_DIRECTOR,
      ]),
    );

    // 1. Geometry INSERT / UPDATE / DELETE on SIGNED (and SIGNING_LOCKED) project are blocked with HistoricalFreezeError
    await expect(
      h.asUser(USERS.ee, (db) =>
        db.query(
          `INSERT INTO public.rooms (organization_id, project_id, floor_id, dict_key, wall_type, ceiling_type, ceiling_height_mm)
           VALUES ($1, $2, $3, 'KITCHEN', 'MASONRY', 'PLASTER', 3000)`,
          [IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.ee, (db) =>
        db.query('UPDATE public.plan_nodes SET pos_x_px = 999 WHERE id = $1', [nSock]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.ee, (db) =>
        db.query('DELETE FROM public.openings WHERE id = $1', [opening1]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // EE cannot spoof set_config('dos.allow_signed_as_built', 'on', true)
    await expect(
      h.asUser(USERS.ee, async (db) => {
        await db.query("SELECT set_config('dos.allow_signed_as_built', 'on', true)");
        await db.query('UPDATE public.plan_nodes SET pos_x_px = 888 WHERE id = $1', [nSock]);
      }),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // 2. Canonical operational lifecycle updates succeed on SIGNED project
    await h.asUser(USERS.ee, async (db) => {
      await db.query("UPDATE public.conduit_edges SET pull_status = 'PULLED' WHERE id = $1", [edge1]);
      await db.query("UPDATE public.openings SET status = 'BUILDER_HOLE_READY' WHERE id = $1", [
        opening1,
      ]);
      await db.query(
        'UPDATE public.staircase_units SET steps_flex_pulled = 16, steps_strip_installed = 8 WHERE id = $1',
        [stair1],
      );
      await db.query(
        "UPDATE public.plan_nodes SET cancellation_status = 'ABANDONED_IN_PLACE' WHERE id = $1",
        [nSock],
      );
    });

    const wireCheck = await h.asUser(USERS.ee, (db) =>
      db.query<{ conductor_disposition: string }>(
        'SELECT conductor_disposition::text FROM public.conduit_wires WHERE id = $1',
        [wire1],
      ),
    );
    expect(wireCheck.rows[0]?.conductor_disposition).toBe('RETAINED_DEAD_ISOLATED');
  });

  it('RT-S1-027-SQL & RT-S1-035-SQL: aligns payslip_self gross-bonus/HELD identity and matches node2.canonical_json byte-for-byte with @dos-cgm/snapshots', async () => {
    // 1. RT-S1-027-SQL: TV-01 EMP_EM_1 shape (base=42500, avail_bonus=5500, rework_deduct=1440, gross=46560, payable=46560) + extra HELD ledger tx
    const runId = '01941f00-0000-7000-8000-000000006801';
    const entryId = '01941f00-0000-7000-8000-000000006802';

    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.payroll_runs (id, organization_id, period_key, mode, status, rules_version_id, verification_cutoff_at)
         VALUES ($1, $2, '2026-12', 'LIVE', 'OPEN', $3, '2027-01-04T18:00:00Z')`,
        [runId, IDS.ORG_DK, IDS.RULES_V1],
      );
      await db.query(
        `INSERT INTO public.payroll_entries
          (id, organization_id, payroll_run_id, employee_id, worked_minutes, worked_minutes_live,
           base_live_cents, base_worked_cents, piece_cents, held_excess_cents, avail_excess_cents,
           rework_deduct_cents, gross_before_debt_cents, debt_recovery_cents, payable_cents, employer_burden_cents)
         VALUES ($1, $2, $3, $4, 4800, 4800, 42500, 42500, 50000, 2000, 5500, 1440, 46560, 0, 46560, 13968)`,
        [entryId, IDS.ORG_DK, runId, IDS.EMP_EM],
      );
      await db.query(
        `INSERT INTO public.ledger_transactions
          (organization_id, employee_id, project_id, period_key, bucket, tx_type, amount_cents, source_ref, rules_version_id, created_by)
         VALUES
          ($1, $2, $3, '2026-12', 'HELD', 'PIECE_EXCESS_HELD', 2000, 'RUN-2026-12', $4, $5),
          ($1, $2, $3, '2026-12', 'HELD', 'ZERO_DEFECT_BONUS', 750, 'ZDB-2026-12', $4, $5)`,
        [IDS.ORG_DK, IDS.EMP_EM, IDS.PRJ_CLASSIC, IDS.RULES_V1, IDS.EMP_DIRECTOR],
      );
      await db.query(
        "UPDATE public.payroll_runs SET status = 'LOCKED', approved_by = $2, approved_at = now() WHERE id = $1",
        [runId, IDS.EMP_DIRECTOR],
      );
    });

    const emByod = claimsFor(IDS.EMP_EM, 'EM', { field_session_mode: 'BYOD_PERSONAL_PWA' });
    const slipRes = await h.asUser(emByod, (db) =>
      db.query<{
        guaranteed_hourly_pay_cents: string;
        stage_bonus_waiting_signoff_cents: string;
        approved_bonus_to_pay_cents: string;
        rework_cost_deducted_from_bonus_cents: string;
        payable_cents: string;
      }>(
        `SELECT
           guaranteed_hourly_pay_cents::text,
           stage_bonus_waiting_signoff_cents::text,
           approved_bonus_to_pay_cents::text,
           rework_cost_deducted_from_bonus_cents::text,
           payable_cents::text
         FROM public.payslip_self
         WHERE period_key = '2026-12'`,
      ),
    );
    expect(slipRes.rows).toHaveLength(1);
    const slip = slipRes.rows[0]!;
    expect(slip.stage_bonus_waiting_signoff_cents).toBe('2750'); // 2000 + 750 in HELD
    expect(slip.approved_bonus_to_pay_cents).toBe('5500'); // gross before 1440 rework deduction
    expect(slip.rework_cost_deducted_from_bonus_cents).toBe('1440');
    expect(
      BigInt(slip.guaranteed_hourly_pay_cents) +
        BigInt(slip.approved_bonus_to_pay_cents) -
        BigInt(slip.rework_cost_deducted_from_bonus_cents),
    ).toBe(BigInt(slip.payable_cents));

    // 2. RT-S1-035-SQL: node2.canonical_json & SHA-256 match @dos-cgm/snapshots canonicalJson & computeSnapshotPayloadHash
    const samplePayload = {
      zz_last: true,
      a_short: 42,
      aa_longer_key: [
        { b: 'line1\nline2"quote"\\slash', a: null, c: false },
        0,
        -15,
        '135000',
      ],
      ab_nested: { z: [], m: {}, a: 'Кипр Stage 1D' },
    };
    const expectedCanonical = canonicalJson(samplePayload);
    const expectedHash = computeSnapshotPayloadHash(samplePayload);

    const sqlCanon = await h.db.query<{ canon: string; sha256_hex: string }>(
      `SELECT
         node2.canonical_json($1::jsonb) AS canon,
         encode(extensions.digest(convert_to(node2.canonical_json($1::jsonb), 'UTF8'), 'sha256'), 'hex') AS sha256_hex`,
      [JSON.stringify(samplePayload)],
    );
    expect(sqlCanon.rows[0]?.canon).toBe(expectedCanonical);
    expect(sqlCanon.rows[0]?.sha256_hex).toBe(expectedHash);
  });

  it('RT-S1-033b: verifies 04 uses zero asAdmin calls, seeds & freezes 22/22 append-only tables under authenticated, and validates all views', async () => {
    // 1. Static guard on 04-operational-gates.spec.ts: zero h.asAdmin calls
    const gate04Src = readFileSync(
      resolve(ROOT, 'packages/db-tests/src/04-operational-gates.spec.ts'),
      'utf8',
    );
    expect(gate04Src).not.toContain('asAdmin');

    // 2. Non-vacuous runtime loop over all 22 append-only tables & all views under SET LOCAL ROLE authenticated (DIRECTOR)
    expect(APPEND_ONLY_22_TABLES).toHaveLength(22);
    const viewsRes = await h.db.query<{ nspname: string; relname: string }>(`
      SELECT n.nspname, c.relname
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'v'
        AND n.nspname IN ('public', 'engineering_view', 'client_view')
      ORDER BY n.nspname, c.relname
    `);
    expect(viewsRes.rows.length).toBeGreaterThanOrEqual(28);

    await h.asUser(USERS.director, async (db) => {
      for (const tbl of APPEND_ONLY_22_TABLES) {
        const cntRes = await db.query<{ cnt: number }>(
          `SELECT count(*)::int AS cnt FROM public.${tbl}`,
        );
        expect(
          cntRes.rows[0]?.cnt ?? 0,
          `Vacuous append-only seed: DIRECTOR saw 0 rows on public.${tbl}`,
        ).toBeGreaterThanOrEqual(1);

        await db.exec('SAVEPOINT sp_ao_upd');
        await expect(
          db.query(`UPDATE public.${tbl} SET organization_id = organization_id`),
          `Expected UPDATE on append-only public.${tbl} to throw HistoricalFreezeError`,
        ).rejects.toThrow(/HistoricalFreezeError/);
        await db.exec('ROLLBACK TO SAVEPOINT sp_ao_upd; RELEASE SAVEPOINT sp_ao_upd');

        await db.exec('SAVEPOINT sp_ao_del');
        await expect(
          db.query(`DELETE FROM public.${tbl}`),
          `Expected DELETE on append-only public.${tbl} to throw HistoricalFreezeError`,
        ).rejects.toThrow(/HistoricalFreezeError/);
        await db.exec('ROLLBACK TO SAVEPOINT sp_ao_del; RELEASE SAVEPOINT sp_ao_del');
      }

      for (const v of viewsRes.rows) {
        const qualified = `${v.nspname}.${v.relname}`;
        const sel = await db.query<{ cnt: number; writable: boolean }>(
          `SELECT
             (SELECT count(*)::int FROM ${qualified}) AS cnt,
             (
               pg_catalog.has_table_privilege('authenticated', $1::regclass, 'INSERT')
               OR pg_catalog.has_table_privilege('authenticated', $1::regclass, 'UPDATE')
               OR pg_catalog.has_table_privilege('authenticated', $1::regclass, 'DELETE')
               OR pg_catalog.has_table_privilege('authenticated', $1::regclass, 'TRUNCATE')
             ) AS writable`,
          [qualified],
        );
        expect(typeof sel.rows[0]?.cnt).toBe('number');
        expect(sel.rows[0]?.writable, `View ${qualified} must be strictly read-only`).toBe(false);

        await db.exec('SAVEPOINT sp_view_del');
        await expect(db.query(`DELETE FROM ${qualified}`)).rejects.toThrow();
        await db.exec('ROLLBACK TO SAVEPOINT sp_view_del; RELEASE SAVEPOINT sp_view_del');
      }
    });
  });
});
