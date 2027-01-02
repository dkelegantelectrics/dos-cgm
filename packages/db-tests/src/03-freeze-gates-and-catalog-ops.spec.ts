// @invariant [INV-03], [INV-05], [INV-08]
import { describe, expect, it } from 'vitest';
import { IDS, useDb, USERS } from './harness.js';

const h = useDb();

describe('03 — Freeze Gates, Signing Lock FSM, Block A Catalog Ops & Cross-Node Integrity', () => {
  it('enforces rules_versions lifecycle (DRAFT -> ACTIVE -> RETIRED) and blocks any mutation after ACTIVE', async () => {
    const draftRuleId = '01941f00-0000-7000-8000-000000001001';
    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.rules_versions (id, organization_id, version_label, status, effective_from, parameters)
         VALUES ($1, $2, 'v2.0-draft', 'DRAFT', '2027-02-01', '{"standard_hour_rate_cents":2100}'::jsonb)`,
        [draftRuleId, IDS.ORG_DK],
      );
    });

    // Direct DRAFT -> RETIRED is forbidden
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          "UPDATE public.rules_versions SET status = 'RETIRED', retired_at = now() WHERE id = $1",
          [draftRuleId],
        ),
      ),
    ).rejects.toThrow(/RulesTransitionError/);

    // DRAFT -> ACTIVE succeeds
    await h.asUser(USERS.director, (db) =>
      db.query(
        `UPDATE public.rules_versions
            SET status = 'ACTIVE', activated_by = $2, activated_at = now(), reason = 'Activate Q1 2027 tariffs'
          WHERE id = $1`,
        [draftRuleId, IDS.EMP_DIRECTOR],
      ),
    );

    // Mutating parameters or deleting after ACTIVE throws HistoricalFreezeError
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `UPDATE public.rules_versions SET parameters = '{"standard_hour_rate_cents":9999}'::jsonb WHERE id = $1`,
          [draftRuleId],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('DELETE FROM public.rules_versions WHERE id = $1', [draftRuleId]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // ACTIVE -> RETIRED succeeds, then any further mutation throws HistoricalFreezeError
    await h.asUser(USERS.director, (db) =>
      db.query(
        "UPDATE public.rules_versions SET status = 'RETIRED', retired_at = now() WHERE id = $1",
        [draftRuleId],
      ),
    );

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query("UPDATE public.rules_versions SET reason = 'tamper' WHERE id = $1", [draftRuleId]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);
  });

  it('enforces quote_versions freeze gates, NEGATIVE_LINE_CONTRIBUTION, DIRECTOR-only approval, sibling SIGNING_LOCKED & no dangling QUOTE_APPROVED', async () => {
    // 1. BLOCKED graph_solve prevents freezing
    await h.asUser(USERS.estimator, (db) =>
      db.query('UPDATE public.quote_versions SET graph_solve_id = $1 WHERE id = $2', [
        IDS.SOLVE_BLOCKED,
        IDS.QV_CLASSIC_V1,
      ]),
    );
    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query(
          "UPDATE public.quote_versions SET status = 'SENT', frozen_by = $2 WHERE id = $1",
          [IDS.QV_CLASSIC_V1, IDS.EMP_ESTIMATOR],
        ),
      ),
    ).rejects.toThrow(/QuoteFreezeBlocked/);

    // Restore OK solve and test NEGATIVE_LINE_CONTRIBUTION HARD_BLOCK
    await h.asUser(USERS.estimator, (db) =>
      db.query(
        'UPDATE public.quote_versions SET graph_solve_id = $1, has_negative_line_contribution = true WHERE id = $2',
        [IDS.SOLVE_OK, IDS.QV_CLASSIC_V1],
      ),
    );
    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query(
          "UPDATE public.quote_versions SET status = 'SENT', frozen_by = $2 WHERE id = $1",
          [IDS.QV_CLASSIC_V1, IDS.EMP_ESTIMATOR],
        ),
      ),
    ).rejects.toThrow(/NEGATIVE_LINE_CONTRIBUTION/);

    // Clear negative contribution flag (requires DIRECTOR quote.price.write per RT-S1-021); EE cannot approve quote
    await h.asUser(USERS.director, (db) =>
      db.query(
        'UPDATE public.quote_versions SET has_negative_line_contribution = false WHERE id = $1',
        [IDS.QV_CLASSIC_V1],
      ),
    );
    await expect(
      h.asUser(USERS.ee, (db) =>
        db.query(
          "UPDATE public.quote_versions SET status = 'APPROVED', frozen_by = $2 WHERE id = $1",
          [IDS.QV_CLASSIC_V1, IDS.EMP_EE],
        ),
      ),
    ).rejects.toThrow();

    // Dangling QUOTE_APPROVED on projects is rejected on SET CONSTRAINTS ALL IMMEDIATE
    await expect(
      h.asUser(USERS.director, async (db) => {
        await db.query("UPDATE public.projects SET signing_status = 'QUOTE_APPROVED' WHERE id = $1", [
          IDS.PRJ_KNX,
        ]);
        await h.flushDeferredConstraints(db);
      }),
    ).rejects.toThrow(/SigningTransitionError/);

    // DIRECTOR approves quote_versions -> signs PRJ_CLASSIC & locks sibling PRJ_KNX in project_group_id
    await h.asUser(USERS.director, async (db) => {
      await db.query(
        "UPDATE public.quote_versions SET status = 'APPROVED', frozen_by = $2 WHERE id = $1",
        [IDS.QV_CLASSIC_V1, IDS.EMP_DIRECTOR],
      );
      await h.flushDeferredConstraints(db);
    });

    const prjStates = await h.asUser(USERS.director, (db) =>
      db.query<{ id: string; signing_status: string; locked_from_status: string | null }>(
        'SELECT id, signing_status::text, locked_from_status::text FROM public.projects WHERE project_group_id = $1 ORDER BY code',
        [IDS.PRJ_GROUP],
      ),
    );
    const classic = prjStates.rows.find((r) => r.id === IDS.PRJ_CLASSIC);
    const knx = prjStates.rows.find((r) => r.id === IDS.PRJ_KNX);
    expect(classic?.signing_status).toBe('SIGNED');
    expect(knx?.signing_status).toBe('SIGNING_LOCKED');
    expect(knx?.locked_from_status).toBe('OPEN');

    // Frozen quote version rejects edits to quote_lines, quote_line_prices, quote_version_overrides, quote_version_cost_overrides
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('UPDATE public.quote_lines SET qty = 99 WHERE id = $1', [IDS.QL_MAT]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('UPDATE public.quote_line_prices SET unit_price_cents = 999 WHERE quote_line_id = $1', [
          IDS.QL_MAT,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          'UPDATE public.quote_version_overrides SET override_unit_price_cents = 999 WHERE quote_version_id = $1',
          [IDS.QV_CLASSIC_V1],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          'UPDATE public.quote_version_cost_overrides SET override_material_purchase_cents = 999 WHERE quote_version_id = $1',
          [IDS.QV_CLASSIC_V1],
        ),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);
  });

  it('executes Block A manual lines across all 3 cost_class values, compile-safe overrides, Master Catalog updates & 1-click SKU promotion', async () => {
    // 1. Manual lines work for all 3 cost_class values while enforcing single-class purity [INV-08]
    await h.asUser(USERS.estimator, async (db) => {
      await db.query(
        `INSERT INTO public.quote_lines
          (id, organization_id, quote_version_id, line_no, stage, cost_class, sku_code, description, qty, uom, is_manual, norm_minutes_tenths)
         VALUES
          ('01941f00-0000-7000-8000-000000001101', $1, $2, 10, 'STAGE_2_CONTAINMENT', 'MATERIAL_SUPPLY', 'MAN-TRAY-BRK', 'Custom stainless tray bracket', 4, 'PCS', true, 0),
          ('01941f00-0000-7000-8000-000000001102', $1, $2, 11, 'STAGE_5_SECOND_FIX', 'FIELD_LABOR', 'MAN-BESPOKE-CHAND', 'Bespoke atrium chandelier rigging', 1, 'PCS', true, 900),
          ('01941f00-0000-7000-8000-000000001103', $1, $2, 12, null, 'ENGINEERING_SERVICE', 'MAN-KNX-COMMISSION', 'Custom KNX DALI gateway scene table', 1, 'LOT', true, 0)`,
        [IDS.ORG_DK, IDS.QV_CLASSIC_V1],
      );
    });

    // Mixed cost_class violation: norm_minutes_tenths > 0 on MATERIAL_SUPPLY fails CHECK
    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query(
          `INSERT INTO public.quote_lines
            (organization_id, quote_version_id, line_no, stage, cost_class, sku_code, description, qty, is_manual, norm_minutes_tenths)
           VALUES ($1, $2, 13, 'STAGE_1_BOXES', 'MATERIAL_SUPPLY', 'BAD-MIX', 'Invalid mixed line', 1, true, 120)`,
          [IDS.ORG_DK, IDS.QV_CLASSIC_V1],
        ),
      ),
    ).rejects.toThrow();

    // 2. ESTIMATOR saves draft override (p_also_update_master = false), but is denied p_also_update_master = true
    await h.asUser(USERS.estimator, async (db) => {
      await db.query(
        `SELECT public.rpc_n1_apply_line_override_and_optional_master(
          p_quote_line_id => $1,
          p_override_target_key => 'LINE:LAB_BOX_1G',
          p_override_unit_price_cents => 920,
          p_override_norm_minutes_tenths => 180,
          p_also_update_master => false,
          p_reason => 'Stone wall chasing adjustment'
        )`,
        [IDS.QL_LAB],
      );
    });

    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query(
          `SELECT public.rpc_n1_apply_line_override_and_optional_master(
            p_quote_line_id => $1,
            p_override_target_key => 'LINE:LAB_BOX_1G',
            p_override_unit_price_cents => 950,
            p_also_update_master => true,
            p_reason => 'Unauthorized master update'
          )`,
          [IDS.QL_LAB],
        ),
      ),
    ).rejects.toThrow(/PermissionDenied/);

    // 3. Freeze v1 as SENT, create draft v2 on PRJ_KNX, DIRECTOR updates Master Catalog without mutating frozen v1
    await h.asUser(USERS.estimator, (db) =>
      db.query(
        "UPDATE public.quote_versions SET status = 'SENT', frozen_by = $2 WHERE id = $1",
        [IDS.QV_CLASSIC_V1, IDS.EMP_ESTIMATOR],
      ),
    );

    const qv2Id = '01941f00-0000-7000-8000-000000001120';
    const ql2MatId = '01941f00-0000-7000-8000-000000001121';
    const ql2ManualId = '01941f00-0000-7000-8000-000000001122';
    await h.asUser(USERS.director, async (db) => {
      await db.query(
        `INSERT INTO public.quote_versions (id, organization_id, quote_id, version_no, status, rules_version_id, created_by)
         VALUES ($1, $2, $3, 1, 'DRAFT', $4, $5)`,
        [qv2Id, IDS.ORG_DK, IDS.QUOTE_KNX, IDS.RULES_V1, IDS.EMP_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.quote_lines
          (id, organization_id, quote_version_id, line_no, stage, cost_class, catalog_item_id, sku_code, description, qty, uom, is_manual)
         VALUES
          ($1, $3, $4, 1, 'STAGE_1_BOXES', 'MATERIAL_SUPPLY', $5, 'EXT_RING_10MM', 'Modular Backbox Extension Ring 10mm', 10, 'PCS', false),
          ($2, $3, $4, 2, 'STAGE_4_DB_ENCLOSURES', 'MATERIAL_SUPPLY', null, 'DIN_RAIL_BRACKET_SHELLY_PLUS', 'Shelly Plus DIN Rail Bracket', 6, 'PCS', true)`,
        [ql2MatId, ql2ManualId, IDS.ORG_DK, qv2Id, IDS.CAT_EXT_RING],
      );
      await db.query(
        `INSERT INTO public.quote_line_prices (quote_line_id, organization_id, client_supplied, cost_class, unit_price_cents, line_total_cents)
         VALUES ($1, $3, false, 'MATERIAL_SUPPLY', 180, 1800),
                ($2, $3, false, 'MATERIAL_SUPPLY', 350, 2100)`,
        [ql2MatId, ql2ManualId, IDS.ORG_DK],
      );
      await db.query(
        `INSERT INTO public.quote_line_costs (quote_line_id, organization_id, client_supplied, cost_class, material_purchase_cents)
         VALUES ($1, $3, false, 'MATERIAL_SUPPLY', 110),
                ($2, $3, false, 'MATERIAL_SUPPLY', 190)`,
        [ql2MatId, ql2ManualId, IDS.ORG_DK],
      );

      // DIRECTOR updates Master Catalog from quote line
      await db.query(
        `SELECT public.rpc_n1_apply_line_override_and_optional_master(
          p_quote_line_id => $1,
          p_override_target_key => 'LINE:EXT_RING_10MM',
          p_override_unit_price_cents => 220,
          p_override_material_purchase_cents => 130,
          p_also_update_master => true,
          p_reason => 'Kafkas supplier Q1 tariff revision'
        )`,
        [ql2MatId],
      );
    });

    // Frozen v1 line price & cost remain completely unchanged (180 / 110)
    const frozenPrices = await h.asUser(USERS.director, (db) =>
      db.query<{ unit_price_cents: string; material_purchase_cents: string }>(
        `SELECT lp.unit_price_cents::text, lc.material_purchase_cents::text
           FROM public.quote_line_prices lp
           JOIN public.quote_line_costs lc ON lc.quote_line_id = lp.quote_line_id
          WHERE lp.quote_line_id = $1`,
        [IDS.QL_MAT],
      ),
    );
    expect(frozenPrices.rows[0]).toEqual({
      unit_price_cents: '180',
      material_purchase_cents: '110',
    });

    // Master catalog and immutable catalog_price_audit_log reflect new price (220 / 130)
    const auditRes = await h.asUser(USERS.director, (db) =>
      db.query<{
        action_kind: string;
        old_client_price_cents: string;
        new_client_price_cents: string;
        new_material_purchase_cents: string;
      }>(
        `SELECT action_kind, old_client_price_cents::text, new_client_price_cents::text, new_material_purchase_cents::text
           FROM public.catalog_price_audit_log
          WHERE action_kind = 'MASTER_UPDATE_FROM_QUOTE'`,
      ),
    );
    expect(auditRes.rows).toHaveLength(1);
    expect(auditRes.rows[0]?.old_client_price_cents).toBe('180');
    expect(auditRes.rows[0]?.new_client_price_cents).toBe('220');
    expect(auditRes.rows[0]?.new_material_purchase_cents).toBe('130');

    // catalog_price_audit_log is strictly append-only
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query("UPDATE public.catalog_price_audit_log SET reason = 'tamper'"),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // 4. + Save to Catalog (PROMOTE_MANUAL_LINE) & + New SKU (NEW_SKU) create SHADOW_RUN SKUs and audit rows
    const promotedCatId = await h.asUser(USERS.director, async (db) => {
      const r1 = await db.query<{ id: string }>(
        `SELECT public.rpc_n1_promote_manual_line_to_catalog(
          p_sku_code => 'DIN_RAIL_BRACKET_SHELLY_PLUS',
          p_name => 'Shelly Plus DIN Rail Mount Bracket',
          p_cost_class => 'MATERIAL_SUPPLY',
          p_stage => 'STAGE_4_DB_ENCLOSURES',
          p_uom => 'PCS',
          p_client_price_cents => 350,
          p_purchase_cost_cents => 190,
          p_quote_line_id => $1,
          p_reason => 'Promote Shelly DIN bracket from KNX villa draft'
        )::text AS id`,
        [ql2ManualId],
      );
      await db.query(
        `SELECT public.rpc_n1_promote_manual_line_to_catalog(
          p_sku_code => 'LAB_DALI_ADDR_NODE',
          p_name => 'Address & Test Single DALI Ballast',
          p_cost_class => 'FIELD_LABOR',
          p_stage => 'STAGE_6_TESTING_EAC',
          p_uom => 'PCS',
          p_client_price_cents => 1200,
          p_norm_minutes_tenths => 120,
          p_reason => 'Add DALI ballast addressing norm in SHADOW_RUN'
        )`,
      );
      return r1.rows[0]?.id;
    });

    const catCheck = await h.asUser(USERS.director, (db) =>
      db.query<{ norm_maturity_status: string; linked_cat_id: string }>(
        `SELECT ci.norm_maturity_status::text, ql.catalog_item_id::text AS linked_cat_id
           FROM public.catalog_items ci
           JOIN public.quote_lines ql ON ql.id = $2
          WHERE ci.id = $1`,
        [promotedCatId, ql2ManualId],
      ),
    );
    expect(catCheck.rows[0]?.norm_maturity_status).toBe('SHADOW_RUN');
    expect(catCheck.rows[0]?.linked_cat_id).toBe(promotedCatId);

    const promoAudits = await h.asUser(USERS.director, (db) =>
      db.query<{ action_kind: string }>(
        `SELECT action_kind FROM public.catalog_price_audit_log
          WHERE action_kind IN ('PROMOTE_MANUAL_LINE', 'NEW_SKU')
            AND sku_code IN ('DIN_RAIL_BRACKET_SHELLY_PLUS', 'LAB_DALI_ADDR_NODE')`,
      ),
    );
    expect(promoAudits.rows.map((r) => r.action_kind).sort()).toEqual([
      'NEW_SKU',
      'PROMOTE_MANUAL_LINE',
    ]);
  });

  it('enforces fn_plan_nodes_cancellation (PURGED_UNPULLED vs RETAINED_DEAD_ISOLATED), [CTR-01] zero-cents guard, payroll freeze/floor & Node 4 invoice/allocation gates', async () => {
    // 1. fn_plan_nodes_cancellation two-branch conductor_disposition
    const nSrc = '01941f00-0000-7000-8000-000000001201';
    const nA = '01941f00-0000-7000-8000-000000001202';
    const nB = '01941f00-0000-7000-8000-000000001203';
    const ePlanned = '01941f00-0000-7000-8000-000000001211';
    const ePulled = '01941f00-0000-7000-8000-000000001212';
    const wPlanned = '01941f00-0000-7000-8000-000000001221';
    const wPulled = '01941f00-0000-7000-8000-000000001222';

    await h.asUser(USERS.ee, async (db) => {
      await db.query(
        `INSERT INTO public.plan_nodes (id, organization_id, project_id, floor_id, tab, kind, pos_x_px, pos_y_px, z_top_mm)
         VALUES
          ($1, $4, $5, $6, 'SOCKETS_DEDICATED_POWER', 'DB_ANCHOR', 100, 100, 1600),
          ($2, $4, $5, $6, 'SOCKETS_DEDICATED_POWER', 'SOCKET_OUTLET', 200, 100, 350),
          ($3, $4, $5, $6, 'SOCKETS_DEDICATED_POWER', 'SOCKET_OUTLET', 300, 100, 350)`,
        [nSrc, nA, nB, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF],
      );
      await db.query(
        `INSERT INTO public.conduit_edges (id, organization_id, project_id, floor_id, layer, conduit_category, diameter_mm, from_node_id, to_node_id, pull_status)
         VALUES
          ($1, $3, $4, $5, 'FLOOR_RED', 'POWER_230V', 20, $6, $7, 'PLANNED'),
          ($2, $3, $4, $5, 'FLOOR_RED', 'POWER_230V', 20, $6, $8, 'PULLED')`,
        [ePlanned, ePulled, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.FLOOR_GF, nSrc, nA, nB],
      );
      await db.query(
        `INSERT INTO public.conduit_wires (id, organization_id, project_id, conduit_edge_id, owner_node_id, tag_code, role, cable_class, csa_x10, bs_color)
         VALUES
          ($1, $3, $4, $5, $7, 'L1-A', 'PERM_LIVE', 'LV_POWER', 25, 'BROWN'),
          ($2, $3, $4, $6, $8, 'L1-B', 'PERM_LIVE', 'LV_POWER', 25, 'BROWN')`,
        [wPlanned, wPulled, IDS.ORG_DK, IDS.PRJ_CLASSIC, ePlanned, ePulled, nA, nB],
      );

      await db.query(
        "UPDATE public.plan_nodes SET cancellation_status = 'ABANDONED_IN_PLACE' WHERE id IN ($1, $2)",
        [nA, nB],
      );
    });

    const dispositions = await h.asUser(USERS.ee, (db) =>
      db.query<{ id: string; conductor_disposition: string }>(
        'SELECT id, conductor_disposition::text FROM public.conduit_wires WHERE id IN ($1, $2)',
        [wPlanned, wPulled],
      ),
    );
    expect(dispositions.rows.find((r) => r.id === wPlanned)?.conductor_disposition).toBe(
      'PURGED_UNPULLED',
    );
    expect(dispositions.rows.find((r) => r.id === wPulled)?.conductor_disposition).toBe(
      'RETAINED_DEAD_ISOLATED',
    );

    // 2. [CTR-01] zero-cents guard on node1_snapshots
    await h.asUser(USERS.director, (db) =>
      db.query(
        "UPDATE public.quote_versions SET status = 'APPROVED', frozen_by = $2 WHERE id = $1",
        [IDS.QV_CLASSIC_V1, IDS.EMP_DIRECTOR],
      ),
    );
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.node1_snapshots
            (organization_id, project_id, quote_version_id, kind, rules_version_id, payload, payload_hash)
           VALUES ($1, $2, $3, 'TASK_PROJECTION', $4, '{"leaked_price_cents":500}'::jsonb, repeat('f', 64))`,
          [IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.QV_CLASSIC_V1, IDS.RULES_V1],
        ),
      ),
    ).rejects.toThrow();

    // 3. Locked payroll_runs immutability & [INV-05] payable_cents >= base_worked_cents floor
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('UPDATE public.payroll_entries SET payable_cents = 225001 WHERE id = $1', [
          IDS.PAYROLL_ENTRY_E_STD,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    await expect(
      h.asUser(USERS.director, async (db) => {
        const openRun = '01941f00-0000-7000-8000-000000001250';
        await db.query(
          `INSERT INTO public.payroll_runs (id, organization_id, period_key, mode, status, rules_version_id, verification_cutoff_at)
           VALUES ($1, $2, '2026-12', 'SHADOW', 'OPEN', $3, '2027-01-04T18:00:00Z')`,
          [openRun, IDS.ORG_DK, IDS.RULES_V1],
        );
        await db.query(
          `INSERT INTO public.payroll_entries
            (organization_id, payroll_run_id, employee_id, worked_minutes, worked_minutes_live, base_live_cents, base_worked_cents, piece_cents, gross_before_debt_cents, debt_recovery_cents, payable_cents, employer_burden_cents)
           VALUES ($1, $2, $3, 480, 480, 10000, 10000, 10000, 10000, 2000, 8000, 2400)`,
          [IDS.ORG_DK, openRun, IDS.EMP_E_STD],
        );
      }),
    ).rejects.toThrow();

    // 4. Node 4 issued sales_invoices freeze & purchase_allocations SplitAllocationError
    await h.asUser(USERS.accountant, async (db) => {
      const num = await db.query<{ num: string }>(
        "SELECT public.rpc_n4_issue_sales_invoice($1, 'Issue initial estimation fee') AS num",
        [IDS.SALES_INV_DRAFT],
      );
      expect(num.rows[0]?.num).toBe('DK-2026-0001');
    });

    await expect(
      h.asUser(USERS.accountant, (db) =>
        db.query('UPDATE public.sales_invoices SET net_cents = 99999 WHERE id = $1', [
          IDS.SALES_INV_DRAFT,
        ]),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);

    // Approve purchase_invoices, insert mismatched allocation (5000 != 10000), expect SplitAllocationError
    await h.asUser(USERS.accountant, async (db) => {
      await db.query("SELECT set_config('app.transition_reason', 'Verified supplier VAT invoice', true)");
      await db.query(
        `UPDATE public.purchase_invoices
            SET status = 'APPROVED', approved_by = $2, approved_at = now(), approval_note = 'Verified supplier VAT invoice'
          WHERE id = $1`,
        [IDS.PURCHASE_INV_1, IDS.EMP_ACCOUNTANT],
      );
      await db.query(
        `INSERT INTO public.purchase_allocations
          (organization_id, purchase_invoice_id, purchase_invoice_line_id, split_no, alloc_kind, project_id, amount_cents, share_bps, created_by)
         VALUES ($1, $2, $3, 1, 'PROJECT_MATERIAL', $4, 5000, 5000, $5)`,
        [IDS.ORG_DK, IDS.PURCHASE_INV_1, IDS.PURCHASE_LINE_1, IDS.PRJ_CLASSIC, IDS.EMP_ACCOUNTANT],
      );
    });

    await expect(
      h.asUser(USERS.accountant, (db) =>
        db.query("UPDATE public.purchase_invoices SET status = 'ALLOCATED' WHERE id = $1", [
          IDS.PURCHASE_INV_1,
        ]),
      ),
    ).rejects.toThrow(/SplitAllocationError/);
  });
});
