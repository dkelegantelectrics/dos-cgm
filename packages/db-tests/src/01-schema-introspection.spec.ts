// @invariant [INV-01], [INV-02], [INV-07]
import { describe, expect, it } from 'vitest';
import { useDb } from './harness.js';

const h = useDb();

describe('01 — Schema Introspection, RLS Coverage, UUIDv7 & BigInt Determinism', () => {
  it('creates exactly 122 public base tables, all with ENABLE + FORCE ROW LEVEL SECURITY', async () => {
    const res = await h.db.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);

    expect(res.rows).toHaveLength(122);
    const missingEnable = res.rows.filter((r) => !r.relrowsecurity).map((r) => r.relname);
    const missingForce = res.rows.filter((r) => !r.relforcerowsecurity).map((r) => r.relname);
    expect(missingEnable).toEqual([]);
    expect(missingForce).toEqual([]);

    const names = new Set(res.rows.map((r) => r.relname));
    expect(names.has('quote_version_overrides')).toBe(true);
    expect(names.has('quote_version_cost_overrides')).toBe(true);
    expect(names.has('catalog_price_audit_log')).toBe(true);
    expect(names.has('resource_claims')).toBe(true);
    expect(names.has('graph_solves')).toBe(true);
  });

  it('enforces organization_id uuid NOT NULL on all 121 tenant tables (organizations uses PK id)', async () => {
    const res = await h.db.query<{ table_name: string }>(`
      SELECT t.table_name
      FROM information_schema.tables t
      WHERE t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND t.table_name <> 'organizations'
        AND NOT EXISTS (
          SELECT 1 FROM information_schema.columns c
          WHERE c.table_schema = 'public'
            AND c.table_name = t.table_name
            AND c.column_name = 'organization_id'
            AND c.data_type = 'uuid'
            AND c.is_nullable = 'NO'
        )
    `);
    expect(res.rows).toEqual([]);
  });

  it('declares exactly 104 ENUM types in public schema', async () => {
    const res = await h.db.query<{ typname: string }>(`
      SELECT t.typname
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typtype = 'e'
      ORDER BY t.typname
    `);
    expect(res.rows).toHaveLength(104);
  });

  it('generates RFC 9562 v7 UUIDs with monotonically non-decreasing 48-bit timestamp prefix', async () => {
    const uuids: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const r = await h.db.query<{ id: string }>('SELECT public.gen_uuid_v7()::text AS id');
      const id = r.rows[0]?.id ?? '';
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      uuids.push(id);
    }

    const prefixes = uuids.map((u) => BigInt('0x' + u.replace(/-/g, '').slice(0, 12)));
    for (let i = 1; i < prefixes.length; i += 1) {
      expect(prefixes[i]! >= prefixes[i - 1]!).toBe(true);
    }
  });

  it('uses bigint for 100% of *_cents columns and zero float/numeric types across schema', async () => {
    const badCents = await h.db.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
      data_type: string;
    }>(`
      SELECT table_schema, table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema IN ('public', 'engineering_view', 'client_view')
        AND column_name LIKE '%\\_cents' ESCAPE '\\'
        AND data_type <> 'bigint'
    `);
    expect(badCents.rows).toEqual([]);

    const centsCount = await h.db.query<{ cnt: string }>(`
      SELECT count(*)::text AS cnt
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND column_name LIKE '%\\_cents' ESCAPE '\\'
        AND data_type = 'bigint'
    `);
    expect(Number(centsCount.rows[0]?.cnt ?? '0')).toBeGreaterThan(100);

    const floatCols = await h.db.query<{
      table_name: string;
      column_name: string;
      data_type: string;
    }>(`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema IN ('public', 'engineering_view', 'client_view')
        AND data_type IN ('numeric', 'decimal', 'real', 'double precision')
    `);
    expect(floatCols.rows).toEqual([]);
  });
});
