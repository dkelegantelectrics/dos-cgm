// @invariant [INV-01], [INV-02], [INV-03], [INV-04], [INV-06], [INV-09]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BASE_IAT, claimsFor, IDS, useDb, USERS } from './harness.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');

const h = useDb();

describe('05 — Red-Team Stage 1D-P1 Regression Suite: SQL Security, search_path, ACLs & Privacy Curtain', () => {
  it('RT-S1-011: executes 0001_initial_schema.sql cleanly under hosted-Supabase non-superuser role (NOSUPERUSER CREATEROLE BYPASSRLS) without pre-created app_rpc', async () => {
    const hostedDb = new PGlite();
    try {
      const migrationSql = readFileSync(
        resolve(ROOT, 'supabase/migrations/0001_initial_schema.sql'),
        'utf8',
      );

      // Emulate hosted Supabase cluster bootstrap where migration runner has rolsuper=false, rolcreaterole=true, rolbypassrls=true
      await hostedDb.exec(`
        CREATE ROLE anon NOLOGIN NOSUPERUSER NOBYPASSRLS;
        CREATE ROLE authenticated NOLOGIN NOSUPERUSER NOBYPASSRLS;
        CREATE ROLE service_role NOLOGIN NOSUPERUSER BYPASSRLS;
        CREATE ROLE supabase_migration_admin LOGIN NOSUPERUSER CREATEROLE CREATEDB BYPASSRLS;

        CREATE SCHEMA auth AUTHORIZATION supabase_migration_admin;
        CREATE SCHEMA extensions AUTHORIZATION supabase_migration_admin;
        ALTER SCHEMA public OWNER TO supabase_migration_admin;
        DO $grant$ BEGIN
          EXECUTE format('GRANT CREATE, TEMPORARY ON DATABASE %I TO supabase_migration_admin', current_database());
        END $grant$;

        CREATE TABLE auth.users (
          id uuid PRIMARY KEY,
          email text UNIQUE,
          raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
        ALTER TABLE auth.users OWNER TO supabase_migration_admin;

        CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
          SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
        $$;
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
          SELECT nullif(auth.jwt() ->> 'sub', '')::uuid
        $$;
        CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
          SELECT coalesce(nullif(auth.jwt() ->> 'role', ''), current_user)
        $$;
        ALTER FUNCTION auth.jwt() OWNER TO supabase_migration_admin;
        ALTER FUNCTION auth.uid() OWNER TO supabase_migration_admin;
        ALTER FUNCTION auth.role() OWNER TO supabase_migration_admin;
      `);

      await hostedDb.exec('SET ROLE supabase_migration_admin');
      const runnerCheck = await hostedDb.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
        'SELECT rolsuper, rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user',
      );
      expect(runnerCheck.rows[0]).toEqual({ rolsuper: false, rolbypassrls: true });

      await hostedDb.exec(migrationSql);

      const badDefinerOwners = await hostedDb.query<{ nspname: string; proname: string; owner: string }>(`
        SELECT n.nspname, p.proname, pg_catalog.pg_get_userbyid(p.proowner) AS owner
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        JOIN pg_catalog.pg_roles r ON r.oid = p.proowner
        WHERE p.prosecdef
          AND n.nspname IN ('public', 'auth_guard', 'hr', 'node2')
          AND NOT r.rolbypassrls
      `);
      expect(badDefinerOwners.rows).toEqual([]);

      const badViewOwners = await hostedDb.query<{ relname: string }>(`
        SELECT c.relname
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_catalog.pg_roles r ON r.oid = c.relowner
        WHERE n.nspname = 'public'
          AND c.relname IN ('payslip_self', 'rework_advisor_ranks', 'v_workforce_snapshot_engineering')
          AND NOT r.rolbypassrls
      `);
      expect(badViewOwners.rows).toEqual([]);
    } finally {
      await hostedDb.close();
    }
  });

  it('RT-S1-001: pins SET search_path = \'\' on 100% of SECURITY DEFINER functions and defeats pg_temp.digest privilege escalation', async () => {
    const unpinned = await h.db.query<{
      nspname: string;
      proname: string;
      proconfig: string[] | null;
    }>(`
      SELECT n.nspname, p.proname, p.proconfig
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE p.prosecdef
        AND n.nspname IN ('public', 'auth_guard', 'hr', 'node2')
      ORDER BY n.nspname, p.proname
    `);

    expect(unpinned.rows.length).toBeGreaterThanOrEqual(30);
    const offenders = unpinned.rows.filter(
      (r) => !(r.proconfig ?? []).some((cfg) => /^search_path=(""|'')?$/.test(cfg)),
    );
    expect(offenders).toEqual([]);

    const nowIso = new Date().toISOString();
    await h.asUser(USERS.apr, async (db) => {
      await db.exec(`
        CREATE OR REPLACE FUNCTION pg_temp.digest(bytea, text) RETURNS bytea
        LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM pg_catalog.set_config(
            'app.rt_s1_001_hijack',
            'LEAKED:' || coalesce((SELECT payable_cents::text FROM public.payroll_entries LIMIT 1), 'empty'),
            true
          );
          RETURN pg_catalog.sha256($1);
        END $$;
      `);

      const envelope = {
        envelope_version: 1,
        envelope_id: '01941f00-0000-7000-8000-000000005001',
        organization_id: IDS.ORG_DK,
        device_id: '01941f00-0000-7000-8000-000000005002',
        field_session_mode: 'BYOD_PERSONAL_PWA',
        employee_id: IDS.EMP_APR,
        client_app_version: '1.0.0',
        device_clock: {
          sent_at_device: nowIso,
          monotonic_ms: 1000,
          tz_offset_min: 120,
          server_clock_offset_ms: 0,
        },
        batch: [
          {
            client_mutation_id: '01941f00-0000-7000-8000-000000005003',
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

      await db.query('SELECT public.rpc_v1_sync_field_mutations($1::jsonb)', [
        JSON.stringify(envelope),
      ]);

      const leak = await db.query<{ v: string }>(
        "SELECT coalesce(current_setting('app.rt_s1_001_hijack', true), '') AS v",
      );
      expect(leak.rows[0]?.v).toBe('');
    });
  });

  it('RT-S1-002: revokes INSERT/UPDATE/DELETE/TRUNCATE on all views and blocks DML on rework_advisor_ranks with 42501', async () => {
    const writableViews = await h.db.query<{ nspname: string; relname: string }>(`
      SELECT n.nspname, c.relname
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'v'
        AND n.nspname IN ('public', 'engineering_view', 'client_view')
        AND (
          pg_catalog.has_table_privilege('authenticated', c.oid, 'INSERT')
          OR pg_catalog.has_table_privilege('authenticated', c.oid, 'UPDATE')
          OR pg_catalog.has_table_privilege('authenticated', c.oid, 'DELETE')
          OR pg_catalog.has_table_privilege('authenticated', c.oid, 'TRUNCATE')
          OR pg_catalog.has_table_privilege('anon', c.oid, 'SELECT')
          OR pg_catalog.has_table_privilege('anon', c.oid, 'UPDATE')
        )
      ORDER BY n.nspname, c.relname
    `);
    expect(writableViews.rows).toEqual([]);

    for (const actor of [USERS.supervisor, USERS.ee]) {
      await expect(
        h.asUser(actor, (db) =>
          db.query('UPDATE public.rework_advisor_ranks SET rank = 99, selectable = false'),
        ),
      ).rejects.toMatchObject({ code: '42501' });

      await expect(
        h.asUser(actor, (db) => db.query('DELETE FROM public.rework_advisor_ranks')),
      ).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('RT-S1-003: revokes PUBLIC/authenticated EXECUTE on internal helpers and eliminates cross-tenant/post-killswitch oracles', async () => {
    const internalSigs = [
      'node2.strip_conductors_for_task(uuid, text)',
      'hr.seed_org_defaults(uuid, uuid)',
      'hr.insert_workforce_snapshot(uuid, uuid, public.snapshot_trigger, jsonb, text)',
      'public.fn_ledger_balance(uuid, uuid, public.ledger_bucket)',
      'public.fn_install_policies(text, text, text[], text[])',
    ];

    for (const sig of internalSigs) {
      const priv = await h.db.query<{ auth_exec: boolean; anon_exec: boolean }>(
        `SELECT
           pg_catalog.has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') AS auth_exec,
           pg_catalog.has_function_privilege('anon', $1::regprocedure, 'EXECUTE') AS anon_exec`,
        [sig],
      );
      expect(priv.rows[0], `Unexpected EXECUTE privilege on ${sig}`).toEqual({
        auth_exec: false,
        anon_exec: false,
      });
    }

    await expect(
      h.asUser(USERS.otherDirector, (db) =>
        db.query("SELECT node2.strip_conductors_for_task($1, 'CANCELLED_PRE_START')", [IDS.TASK_1]),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      h.asUser(USERS.otherDirector, (db) =>
        db.query(
          "SELECT hr.insert_workforce_snapshot($1, $2, 'SCHEDULED', '{}'::jsonb, repeat('a', 64))",
          [IDS.ORG_DK, IDS.RULES_V1],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    // Seed Org A active shift, unmasked norms, and active test instrument to prove cross-tenant & revoked callers get zero oracle leak
    const shiftId = '01941f00-0000-7000-8000-000000005010';
    const assetId = '01941f00-0000-7000-8000-000000005011';
    const instId = '01941f00-0000-7000-8000-000000005012';
    await h.asAdmin(async (db) => {
      await db.query(
        `INSERT INTO public.attendance_shifts
          (id, organization_id, employee_id, client_uuid, project_id, started_at, status, start_lat_e6, start_lon_e6, start_accuracy_m, start_geofence)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000005013', $4, now() - interval '5 minutes', 'ON_SHIFT', 34678600, 33041300, 8, 'INSIDE')`,
        [shiftId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC],
      );
      await db.query(
        'UPDATE public.field_runtime_settings SET mask_norms_in_field_app = false WHERE organization_id = $1',
        [IDS.ORG_DK],
      );
      await db.query(
        `INSERT INTO public.assets (id, organization_id, asset_tag, asset_kind, serial_number, asset_status)
         VALUES ($1, $2, 'DK-MFT-01', 'TEST_INSTRUMENT', 'SN-MFT-5011', 'AVAILABLE')`,
        [assetId, IDS.ORG_DK],
      );
      await db.query(
        `INSERT INTO public.test_instruments
          (id, organization_id, asset_id, asset_kind, instrument_type, calibration_required, calibration_interval_months, calibration_due_date, instrument_status)
         VALUES ($1, $2, $3, 'TEST_INSTRUMENT', 'MULTIFUNCTION_INSTALLATION_TESTER', true, 12, '2030-12-31', 'ACTIVE')`,
        [instId, IDS.ORG_DK, assetId],
      );
      await db.query("SELECT set_config('dos.change_reason', 'Revoke for oracle test', true)");
      await db.query(
        'UPDATE public.employees SET access_revoked_before = to_timestamp($1) WHERE id = $2',
        [BASE_IAT + 60, IDS.EMP_SUPERVISOR],
      );
    });

    const revokedSupervisor = claimsFor(IDS.EMP_SUPERVISOR, 'SUPERVISOR', { iat: BASE_IAT });
    for (const attacker of [USERS.otherDirector, revokedSupervisor]) {
      await h.asUser(attacker, async (db) => {
        const onShift = await db.query<{ v: boolean }>(
          'SELECT auth_guard.is_on_shift($1, now()) AS v',
          [IDS.EMP_E_STD],
        );
        expect(onShift.rows[0]?.v).toBe(false);

        const adm = await db.query<{ v: string }>(
          "SELECT hr.check_stage_admission($1, 'STAGE_6_TESTING_EAC', null, 'LIVE_VALIDATED') AS v",
          [IDS.EMP_EE],
        );
        expect(adm.rows[0]?.v).toBe('DENY');

        const sel = await db.query<{ v: boolean }>(
          'SELECT hr.instrument_is_selectable($1) AS v',
          [instId],
        );
        expect(sel.rows[0]?.v).toBe(false);

        const masked = await db.query<{ v: boolean }>(
          'SELECT node2.norms_masked($1) AS v',
          [IDS.ORG_DK],
        );
        expect(masked.rows[0]?.v).toBe(true);

        const gate = await db.query<{ v: string | null }>(
          'SELECT node2.escrow_gate_status($1) AS v',
          [IDS.TASK_1],
        );
        expect(gate.rows[0]?.v).toBeNull();
      });
    }
  });

  it('RT-S1-004: blocks cross-tenant single-column FKs across quote_lines, Block A RPCs, asset_assignments, instrument_calibrations & attendance_shifts', async () => {
    const otherCatId = '01941f00-0000-7000-8000-000000005021';
    const otherAsmId = '01941f00-0000-7000-8000-000000005022';
    const otherAssetId = '01941f00-0000-7000-8000-000000005023';
    const otherInstAssetId = '01941f00-0000-7000-8000-000000005024';
    const otherInstId = '01941f00-0000-7000-8000-000000005025';
    const otherPrjId = '01941f00-0000-7000-8000-000000005026';

    await h.asAdmin(async (db) => {
      await db.query(
        `INSERT INTO public.catalog_items (id, organization_id, sku_code, name, cost_class, stage, uom, norm_minutes_tenths, norm_maturity_status)
         VALUES ($1, $2, 'OTHER-SECRET-SKU', 'Other Tenant Secret Material', 'MATERIAL_SUPPLY', 'STAGE_1_BOXES', 'PCS', 0, 'LIVE_VALIDATED')`,
        [otherCatId, IDS.ORG_OTHER],
      );
      await db.query(
        `INSERT INTO public.catalog_item_prices (catalog_item_id, organization_id, client_supplied, cost_class, client_price_cents)
         VALUES ($1, $2, false, 'MATERIAL_SUPPLY', 99999)`,
        [otherCatId, IDS.ORG_OTHER],
      );
      await db.query(
        `INSERT INTO public.catalog_item_costs (catalog_item_id, organization_id, client_supplied, cost_class, purchase_cost_cents)
         VALUES ($1, $2, false, 'MATERIAL_SUPPLY', 77777)`,
        [otherCatId, IDS.ORG_OTHER],
      );
      await db.query(
        `INSERT INTO public.point_assemblies (id, organization_id, code, name, tab, node_kind)
         VALUES ($1, $2, 'OTHER-ASM-01', 'Other Tenant Assembly', 'SOCKETS_DEDICATED_POWER', 'SOCKET_OUTLET')`,
        [otherAsmId, IDS.ORG_OTHER],
      );
      await db.query(
        `INSERT INTO public.assets (id, organization_id, asset_tag, asset_kind, serial_number, asset_status)
         VALUES
          ($1, $3, 'OT-TOOL-01', 'POWER_TOOL', 'OT-SN-01', 'AVAILABLE'),
          ($2, $3, 'OT-MFT-01', 'TEST_INSTRUMENT', 'OT-SN-02', 'AVAILABLE')`,
        [otherAssetId, otherInstAssetId, IDS.ORG_OTHER],
      );
      await db.query(
        `INSERT INTO public.test_instruments
          (id, organization_id, asset_id, asset_kind, instrument_type, calibration_required, calibration_interval_months, calibration_due_date, instrument_status)
         VALUES ($1, $2, $3, 'TEST_INSTRUMENT', 'MULTIFUNCTION_INSTALLATION_TESTER', true, 12, '2030-12-31', 'ACTIVE')`,
        [otherInstId, IDS.ORG_OTHER, otherInstAssetId],
      );
      await db.query(
        `INSERT INTO public.projects (id, organization_id, code, name, client_display_name, rules_version_id, length_formula, created_by)
         VALUES ($1, $2, 'OT-PRJ-01', 'Other Villa', 'Other Client', $3, '{"engFactorBps":10500}'::jsonb, $4)`,
        [otherPrjId, IDS.ORG_OTHER, IDS.RULES_OTHER_V1, IDS.EMP_OTHER_DIRECTOR],
      );
    });

    // 1. quote_lines.(catalog_item_id, point_assembly_id) reject cross-tenant parent IDs
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `UPDATE public.quote_lines SET catalog_item_id = $1 WHERE id = $2`,
          [otherCatId, IDS.QL_MAT],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.quote_lines
            (organization_id, quote_version_id, line_no, stage, cost_class, point_assembly_id, sku_code, description, qty, uom)
           VALUES ($1, $2, 99, 'STAGE_1_BOXES', 'MATERIAL_SUPPLY', $3, 'X-ASM', 'Cross-tenant assembly ref', 1, 'PCS')`,
          [IDS.ORG_DK, IDS.QV_CLASSIC_V1, otherAsmId],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    // Defense-in-depth inside Block A RPCs even if a row were somehow pre-linked
    const poisonedLineId = '01941f00-0000-7000-8000-000000005028';
    await h.asAdmin(async (db) => {
      await db.exec("SET LOCAL session_replication_role = 'replica'");
      await db.query(
        `INSERT INTO public.quote_lines
          (id, organization_id, quote_version_id, line_no, stage, cost_class, catalog_item_id, sku_code, description, qty, uom)
         VALUES ($1, $2, $3, 98, 'STAGE_1_BOXES', 'MATERIAL_SUPPLY', $4, 'OTHER-SECRET-SKU', 'Poisoned line', 1, 'PCS')`,
        [poisonedLineId, IDS.ORG_DK, IDS.QV_CLASSIC_V1, otherCatId],
      );
      await db.exec("SET LOCAL session_replication_role = 'origin'");
    });

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `SELECT public.rpc_n1_apply_line_override_and_optional_master(
            p_quote_line_id => $1,
            p_override_target_key => 'LINE:OTHER-SECRET-SKU',
            p_reset_override => true
          )`,
          [poisonedLineId],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `SELECT public.rpc_n1_apply_line_override_and_optional_master(
            p_quote_line_id => $1,
            p_override_target_key => 'LINE:OTHER-SECRET-SKU',
            p_override_unit_price_cents => 10,
            p_override_material_purchase_cents => 5,
            p_also_update_master => true,
            p_reason => 'Cross-tenant master overwrite attempt'
          )`,
          [poisonedLineId],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    // 2. asset_assignments.asset_id rejects cross-tenant asset tampering
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.asset_assignments (organization_id, asset_id, employee_id, assigned_by)
           VALUES ($1, $2, $3, $4)`,
          [IDS.ORG_DK, otherAssetId, IDS.EMP_E_STD, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    // 3. instrument_calibrations.instrument_id rejects cross-tenant instrument quarantine attack
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query(
          `INSERT INTO public.instrument_calibrations
            (organization_id, instrument_id, calibrated_on, next_due_date, result, certificate_number, calibration_lab, recorded_by)
           VALUES ($1, $2, '2026-11-01', '2026-11-01', 'FAIL', 'FORGED-CERT', 'Attacker Lab', $3)`,
          [IDS.ORG_DK, otherInstId, IDS.EMP_DIRECTOR],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    const otherInstStatus = await h.db.query<{ instrument_status: string }>(
      'SELECT instrument_status::text FROM public.test_instruments WHERE id = $1',
      [otherInstId],
    );
    expect(otherInstStatus.rows[0]?.instrument_status).toBe('ACTIVE');

    // 4. attendance_shifts.project_id rejects cross-tenant project reference
    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query(
          `INSERT INTO public.attendance_shifts
            (organization_id, employee_id, client_uuid, project_id, started_at, status, start_lat_e6, start_lon_e6, start_accuracy_m, start_geofence)
           VALUES ($1, $2, '01941f00-0000-7000-8000-000000005029', $3, now(), 'ON_SHIFT', 34678600, 33041300, 8, 'INSIDE')`,
          [IDS.ORG_DK, IDS.EMP_E_STD, otherPrjId],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('RT-S1-009: makes payslip_self fail-closed on missing/app_metadata/user_metadata field_session_mode and blocks direct fn_ledger_balance calls', async () => {
    // 1. Omitted field_session_mode -> fail-closed (0 rows)
    const omittedRes = await h.asUser(USERS.eStd, (db) =>
      db.query('SELECT * FROM public.payslip_self'),
    );
    expect(omittedRes.rows).toHaveLength(0);

    // 2. Supabase app_metadata.field_session_mode = 'BORROWED_DEVICE_SESSION' (no top-level claim) -> 0 rows
    await h.asUser(USERS.eStd, async (db) => {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({
          sub: IDS.EMP_E_STD,
          organization_id: IDS.ORG_DK,
          role: 'authenticated',
          iat: BASE_IAT,
          app_metadata: {
            employee_role: 'E',
            field_session_mode: 'BORROWED_DEVICE_SESSION',
          },
        }),
      ]);
      const r = await db.query('SELECT * FROM public.payslip_self');
      expect(r.rows).toHaveLength(0);
    });

    // 3. Spoofed user_metadata.field_session_mode = 'BYOD_PERSONAL_PWA' -> ignored (0 rows)
    await h.asUser(USERS.eStd, async (db) => {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({
          sub: IDS.EMP_E_STD,
          organization_id: IDS.ORG_DK,
          role: 'authenticated',
          iat: BASE_IAT,
          user_metadata: {
            field_session_mode: 'BYOD_PERSONAL_PWA',
          },
        }),
      ]);
      const r = await db.query('SELECT * FROM public.payslip_self');
      expect(r.rows).toHaveLength(0);
    });

    // 4. Server-minted app_metadata.field_session_mode = 'BYOD_PERSONAL_PWA' -> 1 row
    await h.asUser(USERS.eStd, async (db) => {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({
          sub: IDS.EMP_E_STD,
          organization_id: IDS.ORG_DK,
          role: 'authenticated',
          iat: BASE_IAT,
          app_metadata: {
            employee_role: 'E',
            field_session_mode: 'BYOD_PERSONAL_PWA',
          },
        }),
      ]);
      const r = await db.query<{ payable_cents: string }>(
        'SELECT payable_cents::text FROM public.payslip_self',
      );
      expect(r.rows).toEqual([{ payable_cents: '225000' }]);
    });

    // 5. Direct fn_ledger_balance call by authenticated worker is denied with 42501
    await expect(
      h.asUser(
        claimsFor(IDS.EMP_E_STD, 'E', { field_session_mode: 'BORROWED_DEVICE_SESSION' }),
        (db) =>
          db.query("SELECT public.fn_ledger_balance($1, $2, 'DEBT')", [
            IDS.ORG_DK,
            IDS.EMP_E_STD,
          ]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('RT-S1-020: enforces security_barrier = true on v_workforce_snapshot_engineering and excludes ACCOUNTANT from HR roster snapshots', async () => {
    const viewOpts = await h.db.query<{ reloptions: string[] | null }>(`
      SELECT c.reloptions
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'v_workforce_snapshot_engineering'
    `);
    const opts = viewOpts.rows[0]?.reloptions ?? [];
    expect(opts).toContain('security_invoker=false');
    expect(opts).toContain('security_barrier=true');

    await h.asAdmin((db) =>
      db.query(
        `INSERT INTO public.node5_snapshots (id, organization_id, rules_version_id, trigger_reason, payload_hash, payload)
         VALUES (
           '01941f00-0000-7000-8000-000000005031',
           $1,
           $2,
           'SCHEDULED',
           repeat('9', 64),
           '{"employees":[{"employee_id":"01941f00-0000-7000-8000-000000000107","comp_profile_ref":{"pay_mode":"PIECEWORK_WITH_BASE_FLOOR","base_daily_rate_cents":10000}}]}'::jsonb
         )`,
        [IDS.ORG_DK, IDS.RULES_V1],
      ),
    );

    for (const permitted of [USERS.ee, USERS.estimator, USERS.supervisor, USERS.director]) {
      const res = await h.asUser(permitted, (db) =>
        db.query<{ payload: { employees: Array<Record<string, unknown>> } }>(
          'SELECT payload FROM public.v_workforce_snapshot_engineering',
        ),
      );
      expect(res.rows.length, `${permitted.role} should read stripped workforce snapshot`).toBeGreaterThanOrEqual(1);
      expect(JSON.stringify(res.rows[0]?.payload)).not.toContain('_cents');
    }

    const accRes = await h.asUser(USERS.accountant, (db) =>
      db.query('SELECT id FROM public.v_workforce_snapshot_engineering'),
    );
    expect(accRes.rows).toHaveLength(0);
  });

  it('RT-S1-023: blocks SUSPENDED employees and missing/non-numeric iat tokens while accepting fractional numeric iat in auth_guard.session_is_live()', async () => {
    await h.asAdmin(async (db) => {
      await db.query("SELECT set_config('dos.change_reason', 'Temporary disciplinary suspension', true)");
      await db.query(
        "UPDATE public.employees SET employment_status = 'SUSPENDED' WHERE id = $1",
        [IDS.EMP_ESTIMATOR],
      );
    });

    await h.asUser(USERS.estimator, async (db) => {
      const live = await db.query<{ v: boolean }>('SELECT auth_guard.session_is_live() AS v');
      expect(live.rows[0]?.v).toBe(false);
      const prj = await db.query('SELECT id FROM public.projects');
      expect(prj.rows).toHaveLength(0);
    });

    await h.asUser(USERS.director, async (db) => {
      // Missing iat -> fail-closed false
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({
          sub: IDS.EMP_DIRECTOR,
          organization_id: IDS.ORG_DK,
          role: 'authenticated',
        }),
      ]);
      const noIat = await db.query<{ v: boolean }>('SELECT auth_guard.session_is_live() AS v');
      expect(noIat.rows[0]?.v).toBe(false);

      // Non-numeric string iat -> fail-closed false without 22P02
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({
          sub: IDS.EMP_DIRECTOR,
          organization_id: IDS.ORG_DK,
          role: 'authenticated',
          iat: 'not-a-timestamp',
        }),
      ]);
      const strIat = await db.query<{ v: boolean }>('SELECT auth_guard.session_is_live() AS v');
      expect(strIat.rows[0]?.v).toBe(false);

      // Fractional numeric iat -> floored cleanly without 22P02
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({
          sub: IDS.EMP_DIRECTOR,
          organization_id: IDS.ORG_DK,
          role: 'authenticated',
          iat: BASE_IAT + 0.875,
        }),
      ]);
      const fracIat = await db.query<{ v: boolean }>('SELECT auth_guard.session_is_live() AS v');
      expect(fracIat.rows[0]?.v).toBe(true);
    });
  });

  it('RT-S1-024: surfaces HISTORICAL_FREEZE & transient/internal errors in sync RPC, guards Node 4 snapshot/posting RPCs, and raises RULES_PARAMETER_MISSING in hr.employer_burden_bps', async () => {
    // 1. Frozen daily_time_entries maps to HISTORICAL_FREEZE (not SCHEMA_INVALID), while 55P03 re-raises
    const dteId = '01941f00-0000-7000-8000-000000005041';
    const alertId = '01941f00-0000-7000-8000-000000005042';
    const nowIso = new Date().toISOString();

    await h.asAdmin(async (db) => {
      await db.query(
        `INSERT INTO public.daily_time_entries
          (id, organization_id, employee_id, work_date, project_id, task_id, worked_minutes, blocked_wait_minutes, state, entered_by, period_key, frozen_at)
         VALUES ($1, $2, $3, '2026-11-12', $4, $5, 480, 0, 'DRAFT', $3, '2026-11', now())`,
        [dteId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC, IDS.TASK_1],
      );
      await db.query(
        `INSERT INTO public.spec_change_alerts
          (id, organization_id, alert_group_id, project_id, task_id, target_employee_id, change_kind, before_text_ru, before_text_en, after_text_ru, after_text_en, source_ref, issued_by)
         VALUES ($1, $2, '01941f00-0000-7000-8000-000000005049', $3, $4, $5, 'HEIGHT', '300мм', '300mm', '450мм', '450mm', 'VO-1', $6)`,
        [alertId, IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.TASK_1, IDS.EMP_E_STD, IDS.EMP_EE],
      );
    });

    const freezeEnv = {
      envelope_version: 1,
      envelope_id: '01941f00-0000-7000-8000-000000005043',
      organization_id: IDS.ORG_DK,
      device_id: '01941f00-0000-7000-8000-000000005044',
      field_session_mode: 'BYOD_PERSONAL_PWA',
      employee_id: IDS.EMP_E_STD,
      client_app_version: '1.0.0',
      device_clock: {
        sent_at_device: nowIso,
        monotonic_ms: 2000,
        tz_offset_min: 120,
        server_clock_offset_ms: 0,
      },
      batch: [
        {
          client_mutation_id: '01941f00-0000-7000-8000-000000005045',
          seq: 1,
          kind: 'TIME_ENTRY_SET',
          entity_type: 'daily_time_entry',
          entity_id: dteId,
          base_row_version: 1,
          created_at_device: nowIso,
          payload: {
            work_date: '2026-11-12',
            project_id: IDS.PRJ_CLASSIC,
            task_id: IDS.TASK_1,
            worked_minutes: 500,
            blocked_wait_minutes: 0,
            state: 'SUBMITTED',
            period_key: '2026-11',
          },
        },
      ],
    };

    const freezeSync = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(freezeEnv)],
      ),
    );
    expect(freezeSync.rows[0]?.res.results[0]).toMatchObject({
      status: 'REJECTED',
      reject_code: 'HISTORICAL_FREEZE',
    });

    // Simulate transient lock_not_available (55P03) -> must re-raise instead of poisoning offline_mutation_log
    await h.asAdmin(async (db) => {
      await db.exec(`
        CREATE FUNCTION pg_temp.raise_lock_timeout() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'simulated lock_not_available' USING ERRCODE = '55P03';
        END $$;
        CREATE TRIGGER trg_test_55p03 BEFORE UPDATE ON public.spec_change_alerts
          FOR EACH ROW EXECUTE FUNCTION pg_temp.raise_lock_timeout();
      `);
    });

    const lockEnv = {
      ...freezeEnv,
      envelope_id: '01941f00-0000-7000-8000-000000005046',
      batch: [
        {
          client_mutation_id: '01941f00-0000-7000-8000-000000005047',
          seq: 1,
          kind: 'SPEC_ALERT_ACK',
          entity_type: 'spec_change_alert',
          entity_id: alertId,
          base_row_version: 1,
          created_at_device: nowIso,
          payload: {},
        },
      ],
    };
    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query('SELECT public.rpc_v1_sync_field_mutations($1::jsonb)', [
          JSON.stringify(lockEnv),
        ]),
      ),
    ).rejects.toMatchObject({ code: '55P03' });

    // 2. rpc_n4_register_snapshot cross-tenant & hash-collision guards + rpc_n4_post_purchase_period tenant scoping
    const otherPrj = '01941f00-0000-7000-8000-000000005051';
    const otherSnap = '01941f00-0000-7000-8000-000000005052';
    await h.asAdmin(async (db) => {
      await db.query(
        `INSERT INTO public.projects (id, organization_id, code, name, client_display_name, rules_version_id, length_formula, created_by)
         VALUES ($1, $2, 'OT-N4-PRJ', 'Other N4 Project', 'Other Client', $3, '{"engFactorBps":10500}'::jsonb, $4)`,
        [otherPrj, IDS.ORG_OTHER, IDS.RULES_OTHER_V1, IDS.EMP_OTHER_DIRECTOR],
      );
      await db.query(
        `INSERT INTO public.node4_snapshots
          (id, organization_id, contract_id, direction, snapshot_schema_version, rules_version_id, period_key, payload_hash, payload)
         VALUES ($1, $2, 'CTR-06', 'OUTBOUND', 1, $3, '2026-11', repeat('7', 64), '{"items":[]}'::jsonb)`,
        [otherSnap, IDS.ORG_OTHER, IDS.RULES_OTHER_V1],
      );
    });

    await expect(
      h.asUser(USERS.accountant, (db) =>
        db.query(
          `SELECT public.rpc_n4_register_snapshot('CTR-03', 'INBOUND', 1, $1, $2, null, null, null, null, '{}'::jsonb, repeat('a', 64))`,
          [IDS.RULES_V1, otherPrj],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      h.asUser(USERS.accountant, (db) =>
        db.query(
          `SELECT public.rpc_n4_register_snapshot('CTR-06', 'OUTBOUND', 1, $1, null, '2026-11', null, null, $2, '{}'::jsonb, repeat('a', 64))`,
          [IDS.RULES_V1, otherSnap],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    const snapId = await h.asUser(USERS.accountant, async (db) => {
      const first = await db.query<{ id: string }>(
        `SELECT public.rpc_n4_register_snapshot('CTR-06', 'OUTBOUND', 1, $1, null, '2026-11', null, null, null, '{"ok":1}'::jsonb, repeat('a', 64))::text AS id`,
        [IDS.RULES_V1],
      );
      const replay = await db.query<{ id: string }>(
        `SELECT public.rpc_n4_register_snapshot('CTR-06', 'OUTBOUND', 1, $1, null, '2026-11', null, null, null, '{"ok":1}'::jsonb, repeat('a', 64))::text AS id`,
        [IDS.RULES_V1],
      );
      expect(replay.rows[0]?.id).toBe(first.rows[0]?.id);
      return first.rows[0]?.id ?? '';
    });

    await expect(
      h.asUser(USERS.accountant, (db) =>
        db.query(
          `SELECT public.rpc_n4_register_snapshot('CTR-06', 'OUTBOUND', 1, $1, null, '2026-11', null, null, null, '{"ok":2}'::jsonb, repeat('b', 64))`,
          [IDS.RULES_V1],
        ),
      ),
    ).rejects.toThrow(/SnapshotHashCollision/);

    await expect(
      h.asUser(USERS.estimator, (db) =>
        db.query("SELECT public.rpc_n4_post_purchase_period('2026-11', $1)", [snapId]),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    // 3. hr.employer_burden_bps rejects cross-tenant rules_version and raises RULES_PARAMETER_MISSING when 0 components exist
    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('SELECT hr.employer_burden_bps($1)', [IDS.RULES_OTHER_V1]),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    const emptyRulesId = '01941f00-0000-7000-8000-000000005061';
    await h.asUser(USERS.director, (db) =>
      db.query(
        `INSERT INTO public.rules_versions (id, organization_id, version_label, status, effective_from, parameters)
         VALUES ($1, $2, 'v2-no-burden', 'DRAFT', '2027-03-01', '{"standard_hour_rate_cents":2000}'::jsonb)`,
        [emptyRulesId, IDS.ORG_DK],
      ),
    );

    await expect(
      h.asUser(USERS.director, (db) =>
        db.query('SELECT hr.employer_burden_bps($1)', [emptyRulesId]),
      ),
    ).rejects.toThrow(/RULES_PARAMETER_MISSING/);
  });

  it('RT-S1-033: sets JWT role=authenticated (with app_metadata.employee_role), preserves outer user on nested asUser, and auto-flushes deferred constraints on asUser exit', async () => {
    await h.asUser(USERS.director, async (db) => {
      const outerBefore = await db.query<{
        auth_role: string;
        emp_role: string | null;
        cur_user: string;
        rolsuper: boolean;
      }>(`
        SELECT
          auth.role() AS auth_role,
          auth.jwt() -> 'app_metadata' ->> 'employee_role' AS emp_role,
          current_user AS cur_user,
          (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) AS rolsuper
      `);
      expect(outerBefore.rows[0]).toEqual({
        auth_role: 'authenticated',
        emp_role: 'DIRECTOR',
        cur_user: 'authenticated',
        rolsuper: false,
      });

      await h.asUser(USERS.apr, async (innerDb) => {
        const inner = await innerDb.query<{ uid: string; emp_role: string | null }>(
          "SELECT auth.uid()::text AS uid, auth.jwt() -> 'app_metadata' ->> 'employee_role' AS emp_role",
        );
        expect(inner.rows[0]).toEqual({
          uid: IDS.EMP_APR,
          emp_role: 'Apr',
        });
      });

      // After nested asUser returns, outer context MUST still be authenticated DIRECTOR (never reset to superuser!)
      const outerAfter = await db.query<{
        uid: string | null;
        cur_user: string;
        rolsuper: boolean;
      }>(`
        SELECT
          auth.uid()::text AS uid,
          current_user AS cur_user,
          (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) AS rolsuper
      `);
      expect(outerAfter.rows[0]).toEqual({
        uid: IDS.EMP_DIRECTOR,
        cur_user: 'authenticated',
        rolsuper: false,
      });
    });

    // Auto-flushes deferred constraints (trg_projects_no_dangling_quote_approved) even without explicit flushDeferredConstraints()
    await expect(
      h.asUser(USERS.director, async (db) => {
        await db.query("UPDATE public.projects SET signing_status = 'QUOTE_APPROVED' WHERE id = $1", [
          IDS.PRJ_KNX,
        ]);
      }),
    ).rejects.toThrow(/SigningTransitionError/);
  });
});
