-- =============================================================================
-- DOS:CGM Deterministic Base Seed for PGlite Verification Suite
-- Seeds 2 organizations (org_dk, org_other), all 9 roles (+ E HIGH_TRUST_BENCHMARK
-- and EE with/without ETEK_REGISTRATION), hr.seed_org_defaults, active rules_versions,
-- and representative rows across Nodes 1..5 so RLS 0-row assertions are non-vacuous.
-- =============================================================================

insert into public.organizations (id, legal_name, contact_email, jurisdiction_code, regulatory_profile_id, trade_pack)
values
  ('01941f00-0000-7000-8000-000000000001', 'DK Elegant Electrics Ltd', 'info@dkelegantelectrics.com', 'CY', 'CY_BS7671', 'electrical_cy'),
  ('01941f00-0000-7000-8000-000000000002', 'Other Electrical Contractors Ltd', 'info@other-electrical.cy', 'CY', 'CY_BS7671', 'electrical_cy');

insert into auth.users (id, email) values
  ('01941f00-0000-7000-8000-000000000101', 'director@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000102', 'accountant@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000103', 'estimator@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000104', 'supervisor@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000105', 'ee@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000106', 'ae@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000107', 'e.std@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000108', 'e.bench@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000109', 'em@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000110', 'apr@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000111', 'ee.nolic@dkelegantelectrics.com'),
  ('01941f00-0000-7000-8000-000000000201', 'director@other-electrical.cy');

-- Insert lead/senior employees first so EM.paired_lead_id FK resolves cleanly
insert into public.employees (
  id, organization_id, employee_code, full_name, work_email, role, trust_level,
  employment_status, hired_on, paired_lead_id, learning_incentive_eligible
) values
  ('01941f00-0000-7000-8000-000000000101', '01941f00-0000-7000-8000-000000000001', 'DK-DIR-01', 'Director DK', 'director@dkelegantelectrics.com', 'DIRECTOR', 'HIGH_TRUST_BENCHMARK', 'ACTIVE', '2025-01-10', null, false),
  ('01941f00-0000-7000-8000-000000000102', '01941f00-0000-7000-8000-000000000001', 'DK-ACC-01', 'Accountant DK', 'accountant@dkelegantelectrics.com', 'ACCOUNTANT', 'STANDARD_TRUST', 'ACTIVE', '2025-01-10', null, false),
  ('01941f00-0000-7000-8000-000000000103', '01941f00-0000-7000-8000-000000000001', 'DK-EST-01', 'Estimator DK', 'estimator@dkelegantelectrics.com', 'ESTIMATOR', 'STANDARD_TRUST', 'ACTIVE', '2025-02-01', null, false),
  ('01941f00-0000-7000-8000-000000000104', '01941f00-0000-7000-8000-000000000001', 'DK-SUP-01', 'Supervisor DK', 'supervisor@dkelegantelectrics.com', 'SUPERVISOR', 'VERIFIED_TRUST', 'ACTIVE', '2025-02-01', null, false),
  ('01941f00-0000-7000-8000-000000000105', '01941f00-0000-7000-8000-000000000001', 'DK-EE-01',  'Engineer ETEK', 'ee@dkelegantelectrics.com', 'EE', 'VERIFIED_TRUST', 'ACTIVE', '2025-02-15', null, false),
  ('01941f00-0000-7000-8000-000000000111', '01941f00-0000-7000-8000-000000000001', 'DK-EE-02',  'Engineer NoLic', 'ee.nolic@dkelegantelectrics.com', 'EE', 'STANDARD_TRUST', 'ACTIVE', '2025-02-15', null, false),
  ('01941f00-0000-7000-8000-000000000106', '01941f00-0000-7000-8000-000000000001', 'DK-AE-01',  'Approved Elec', 'ae@dkelegantelectrics.com', 'AE', 'HIGH_TRUST_BENCHMARK', 'ACTIVE', '2025-03-01', null, false),
  ('01941f00-0000-7000-8000-000000000107', '01941f00-0000-7000-8000-000000000001', 'DK-E-01',   'Electrician Std', 'e.std@dkelegantelectrics.com', 'E', 'STANDARD_TRUST', 'ACTIVE', '2025-03-10', null, false),
  ('01941f00-0000-7000-8000-000000000108', '01941f00-0000-7000-8000-000000000001', 'DK-E-02',   'Electrician Benchmark', 'e.bench@dkelegantelectrics.com', 'E', 'HIGH_TRUST_BENCHMARK', 'ACTIVE', '2025-03-10', null, false),
  ('01941f00-0000-7000-8000-000000000110', '01941f00-0000-7000-8000-000000000001', 'DK-APR-01', 'Apprentice DK', 'apr@dkelegantelectrics.com', 'Apr', 'STANDARD_TRUST', 'ACTIVE', '2025-04-01', null, true),
  ('01941f00-0000-7000-8000-000000000201', '01941f00-0000-7000-8000-000000000002', 'OT-DIR-01', 'Director Other', 'director@other-electrical.cy', 'DIRECTOR', 'HIGH_TRUST_BENCHMARK', 'ACTIVE', '2025-01-10', null, false);

insert into public.employees (
  id, organization_id, employee_code, full_name, work_email, role, trust_level,
  employment_status, hired_on, paired_lead_id, learning_incentive_eligible
) values
  ('01941f00-0000-7000-8000-000000000109', '01941f00-0000-7000-8000-000000000001', 'DK-EM-01', 'Electrical Mate DK', 'em@dkelegantelectrics.com', 'EM', 'STANDARD_TRUST', 'ACTIVE', '2025-04-01', '01941f00-0000-7000-8000-000000000106', true);

-- Active Rules Engine versions for both organizations
insert into public.rules_versions (
  id, organization_id, version_label, status, effective_from, parameters, activated_by, activated_at, reason
) values
  (
    '01941f00-0000-7000-8000-000000000301',
    '01941f00-0000-7000-8000-000000000001',
    'v1.0-cy-2027',
    'ACTIVE',
    '2026-01-01',
    '{"standard_hour_rate_cents":2000,"bwp_share_of_norm_bps":7500,"motivation_share_of_norm_bps":2600,"buffer_bps":1000,"supervision_bps":500,"employer_burden_bps":3000,"overhead_to_p6_bps":4000,"material_markup_bps":1000,"markup_to_p6_bps":4000,"eng_service_p5_bps":3500,"debt_recovery_cap_bps":5000,"stand_down_burn_gap_bps":1500,"stand_down_sync_grace_minutes":60,"fresh_gallery_window_minutes":15,"handover_inspection_window_minutes":20,"realtime_evidence_sla_minutes":30,"claim_single_block_minutes_tenths":300,"claim_cumulative_window_minutes_tenths":1200}'::jsonb,
    '01941f00-0000-7000-8000-000000000101',
    now(),
    'Baseline Cyprus active ruleset'
  ),
  (
    '01941f00-0000-7000-8000-000000000302',
    '01941f00-0000-7000-8000-000000000002',
    'v1.0-other',
    'ACTIVE',
    '2026-01-01',
    '{"standard_hour_rate_cents":2000,"debt_recovery_cap_bps":5000}'::jsonb,
    '01941f00-0000-7000-8000-000000000201',
    now(),
    'Other org ruleset'
  );

-- Seed RBAC role_permissions & Wave 4 stage_admission_rules
select hr.seed_org_defaults('01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000301');
select hr.seed_org_defaults('01941f00-0000-7000-8000-000000000002', '01941f00-0000-7000-8000-000000000302');

-- Active ETEK license for EMP_EE (until 2030)
insert into public.employee_licenses (
  id, organization_id, employee_id, license_kind, license_number, issuing_body, issued_on, expires_on, status, verified_by, verified_at
) values (
  '01941f00-0000-7000-8000-000000000401',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000105',
  'ETEK_REGISTRATION',
  'ETEK-CY-88421',
  'ETEK Cyprus',
  '2024-01-01',
  '2030-12-31',
  'ACTIVE',
  '01941f00-0000-7000-8000-000000000101',
  now()
);

-- Node 5 money rows (employee_comp_profiles & employer_burden_components)
insert into public.employee_comp_profiles (
  id, organization_id, employee_id, pay_mode, base_daily_rate_cents, effective_from, approval_status, reason, proposed_by, decided_by, decided_at
) values (
  '01941f00-0000-7000-8000-000000000410',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000107',
  'PIECEWORK_WITH_BASE_FLOOR',
  10000,
  '2026-01-01',
  'APPROVED',
  'Initial approved E daily rate',
  '01941f00-0000-7000-8000-000000000101',
  '01941f00-0000-7000-8000-000000000101',
  now()
);

insert into public.employer_burden_components (
  id, organization_id, rules_version_id, component_code, kind, label_ru, rate_bps, monthly_ceiling_cents, valid_from
) values (
  '01941f00-0000-7000-8000-000000000420',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000301',
  'SOCIAL_INSURANCE',
  'STATUTORY_CONTRIBUTION',
  'Социальное страхование Кипра',
  880,
  543900,
  '2026-01-01'
);

-- Node 1 baseline project, catalog items, draft quote, lines, prices, costs, overrides, audit log
insert into public.catalog_items (
  id, organization_id, sku_code, name, cost_class, stage, uom, norm_minutes_tenths, norm_maturity_status
) values
  ('01941f00-0000-7000-8000-000000000501', '01941f00-0000-7000-8000-000000000001', 'EXT_RING_10MM', 'Modular Backbox Extension Ring 10mm', 'MATERIAL_SUPPLY', 'STAGE_1_BOXES', 'PCS', 0, 'LIVE_VALIDATED'),
  ('01941f00-0000-7000-8000-000000000502', '01941f00-0000-7000-8000-000000000001', 'LAB_BOX_1G', 'Install 1-Gang Modular Backbox', 'FIELD_LABOR', 'STAGE_1_BOXES', 'PCS', 150, 'LIVE_VALIDATED'),
  ('01941f00-0000-7000-8000-000000000503', '01941f00-0000-7000-8000-000000000001', 'ESTIMATION_FEE_SKU', 'Engineering Estimate & Plan Calibration', 'ENGINEERING_SERVICE', null, 'LOT', 0, 'LIVE_VALIDATED');

insert into public.catalog_item_prices (catalog_item_id, organization_id, client_supplied, cost_class, client_price_cents) values
  ('01941f00-0000-7000-8000-000000000501', '01941f00-0000-7000-8000-000000000001', false, 'MATERIAL_SUPPLY', 180),
  ('01941f00-0000-7000-8000-000000000502', '01941f00-0000-7000-8000-000000000001', false, 'FIELD_LABOR', 850),
  ('01941f00-0000-7000-8000-000000000503', '01941f00-0000-7000-8000-000000000001', false, 'ENGINEERING_SERVICE', 30000);

insert into public.catalog_item_costs (catalog_item_id, organization_id, client_supplied, cost_class, purchase_cost_cents) values
  ('01941f00-0000-7000-8000-000000000501', '01941f00-0000-7000-8000-000000000001', false, 'MATERIAL_SUPPLY', 110),
  ('01941f00-0000-7000-8000-000000000502', '01941f00-0000-7000-8000-000000000001', false, 'FIELD_LABOR', 0),
  ('01941f00-0000-7000-8000-000000000503', '01941f00-0000-7000-8000-000000000001', false, 'ENGINEERING_SERVICE', 0);

insert into public.catalog_price_audit_log (
  id, organization_id, catalog_item_id, sku_code, action_kind, new_client_price_cents, new_material_purchase_cents, new_norm_minutes_tenths, reason, actor_employee_id
) values (
  '01941f00-0000-7000-8000-000000000509',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000501',
  'EXT_RING_10MM',
  'NEW_SKU',
  180,
  110,
  0,
  'Initial catalog baseline entry',
  '01941f00-0000-7000-8000-000000000101'
);

insert into public.project_groups (id, organization_id, name) values
  ('01941f00-0000-7000-8000-000000000600', '01941f00-0000-7000-8000-000000000001', 'Limassol Villa Alternatives');

insert into public.projects (
  id, organization_id, project_group_id, code, name, client_display_name, rules_version_id, length_formula, created_by
) values
  ('01941f00-0000-7000-8000-000000000601', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000600', 'PRJ-LIM-CLASSIC', 'Limassol Villa Classic', 'Andreas Georgiou', '01941f00-0000-7000-8000-000000000301', '{"engFactorBps":10500,"cableWasteBps":11200,"conduitWasteBps":11000}'::jsonb, '01941f00-0000-7000-8000-000000000101'),
  ('01941f00-0000-7000-8000-000000000602', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000600', 'PRJ-LIM-KNX', 'Limassol Villa Hybrid KNX', 'Andreas Georgiou', '01941f00-0000-7000-8000-000000000301', '{"engFactorBps":10500,"cableWasteBps":11200,"conduitWasteBps":11000}'::jsonb, '01941f00-0000-7000-8000-000000000101');

insert into public.floors (
  id, organization_id, project_id, floor_index, name, pdf_page_ref, raster_dpi, scale_milli_px_per_m, scale_calibration, default_ceiling_height_mm
) values (
  '01941f00-0000-7000-8000-000000000610',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  0,
  'Ground Floor',
  1,
  150,
  100000,
  '{"p1Px":[0,0],"p2Px":[500,0],"knownDistanceMm":5000}'::jsonb,
  3000
);

insert into public.graph_solves (
  id, organization_id, project_id, input_hash, output_hash, solver_version, rules_version_id, status, alerts, outputs, created_by
) values
  (
    '01941f00-0000-7000-8000-000000000620',
    '01941f00-0000-7000-8000-000000000001',
    '01941f00-0000-7000-8000-000000000601',
    repeat('a', 64),
    repeat('b', 64),
    '1.0.0',
    '01941f00-0000-7000-8000-000000000301',
    'OK',
    '[]'::jsonb,
    '{"bom":[]}'::jsonb,
    '01941f00-0000-7000-8000-000000000105'
  ),
  (
    '01941f00-0000-7000-8000-000000000621',
    '01941f00-0000-7000-8000-000000000001',
    '01941f00-0000-7000-8000-000000000601',
    repeat('c', 64),
    repeat('d', 64),
    '1.0.0',
    '01941f00-0000-7000-8000-000000000301',
    'BLOCKED',
    '[{"code":"TRAY_OVERFLOW","blocking":true}]'::jsonb,
    '{"bom":[]}'::jsonb,
    '01941f00-0000-7000-8000-000000000105'
  );

insert into public.quotes (id, organization_id, project_id) values
  ('01941f00-0000-7000-8000-000000000630', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000601'),
  ('01941f00-0000-7000-8000-000000000631', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000602');

insert into public.quote_versions (
  id, organization_id, quote_id, version_no, status, rules_version_id, graph_solve_id, snapshot_hash, created_by
) values (
  '01941f00-0000-7000-8000-000000000640',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000630',
  1,
  'DRAFT',
  '01941f00-0000-7000-8000-000000000301',
  '01941f00-0000-7000-8000-000000000620',
  repeat('e', 64),
  '01941f00-0000-7000-8000-000000000103'
);

insert into public.quote_version_totals (
  quote_version_id, organization_id, subtotal_cents, adjustments_cents, estimation_fee_cents, total_cents
) values (
  '01941f00-0000-7000-8000-000000000640',
  '01941f00-0000-7000-8000-000000000001',
  31030,
  0,
  30000,
  31030
);

insert into public.quote_lines (
  id, organization_id, quote_version_id, line_no, stage, cost_class, catalog_item_id, sku_code, description, qty, uom, norm_minutes_tenths, norm_maturity_status
) values
  ('01941f00-0000-7000-8000-000000000651', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000640', 1, 'STAGE_1_BOXES', 'MATERIAL_SUPPLY', '01941f00-0000-7000-8000-000000000501', 'EXT_RING_10MM', 'Modular Backbox Extension Ring 10mm', 1, 'PCS', 0, 'LIVE_VALIDATED'),
  ('01941f00-0000-7000-8000-000000000652', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000640', 2, 'STAGE_1_BOXES', 'FIELD_LABOR', '01941f00-0000-7000-8000-000000000502', 'LAB_BOX_1G', 'Install 1-Gang Modular Backbox', 1, 'PCS', 150, 'LIVE_VALIDATED'),
  ('01941f00-0000-7000-8000-000000000653', '01941f00-0000-7000-8000-000000000001', '01941f00-0000-7000-8000-000000000640', 3, null, 'ENGINEERING_SERVICE', '01941f00-0000-7000-8000-000000000503', 'ESTIMATION_FEE_SKU', 'Engineering Estimate & Plan Calibration', 1, 'LOT', 0, 'LIVE_VALIDATED');

insert into public.quote_line_prices (quote_line_id, organization_id, client_supplied, cost_class, unit_price_cents, line_total_cents) values
  ('01941f00-0000-7000-8000-000000000651', '01941f00-0000-7000-8000-000000000001', false, 'MATERIAL_SUPPLY', 180, 180),
  ('01941f00-0000-7000-8000-000000000652', '01941f00-0000-7000-8000-000000000001', false, 'FIELD_LABOR', 850, 850),
  ('01941f00-0000-7000-8000-000000000653', '01941f00-0000-7000-8000-000000000001', false, 'ENGINEERING_SERVICE', 30000, 30000);

insert into public.quote_line_costs (quote_line_id, organization_id, client_supplied, cost_class, material_purchase_cents) values
  ('01941f00-0000-7000-8000-000000000651', '01941f00-0000-7000-8000-000000000001', false, 'MATERIAL_SUPPLY', 110),
  ('01941f00-0000-7000-8000-000000000652', '01941f00-0000-7000-8000-000000000001', false, 'FIELD_LABOR', 0),
  ('01941f00-0000-7000-8000-000000000653', '01941f00-0000-7000-8000-000000000001', false, 'ENGINEERING_SERVICE', 0);

insert into public.quote_version_overrides (
  id, organization_id, quote_version_id, override_target_key, sku_code, stage, cost_class,
  catalog_unit_price_cents, override_unit_price_cents, catalog_norm_minutes_tenths, reason, overridden_by
) values (
  '01941f00-0000-7000-8000-000000000661',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000640',
  'LINE:EXT_RING_10MM',
  'EXT_RING_10MM',
  'STAGE_1_BOXES',
  'MATERIAL_SUPPLY',
  180,
  195,
  0,
  'Initial draft client price adjustment',
  '01941f00-0000-7000-8000-000000000103'
);

insert into public.quote_version_cost_overrides (
  id, organization_id, quote_version_id, override_target_key, sku_code,
  catalog_material_purchase_cents, override_material_purchase_cents, reason, overridden_by
) values (
  '01941f00-0000-7000-8000-000000000662',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000640',
  'LINE:EXT_RING_10MM',
  'EXT_RING_10MM',
  110,
  105,
  'Supplier volume discount for project',
  '01941f00-0000-7000-8000-000000000101'
);

insert into public.quote_adjustments (
  id, organization_id, quote_version_id, kind, amount_cents, reason, created_by
) values (
  '01941f00-0000-7000-8000-000000000663',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000640',
  'DIRECTOR_DISCOUNT',
  0,
  '',
  '01941f00-0000-7000-8000-000000000101'
);

-- Node 2 runtime settings, snapshots, field task & assignment
insert into public.field_runtime_settings (
  id, organization_id, mask_norms_in_field_app, fresh_gallery_window_minutes,
  handover_inspection_window_minutes, realtime_evidence_sla_minutes,
  claim_single_block_minutes_tenths, claim_cumulative_window_minutes_tenths,
  rules_version_id, verification_sla_minutes, geofence_radius_default_m,
  opening_tolerance_diameter_mm, opening_tolerance_z_center_mm,
  min_client_version, max_offline_hours, benchmark_agreement_ttl_hours,
  xray_prefetch_days, clock_skew_tolerance_ms
) values (
  '01941f00-0000-7000-8000-000000000701',
  '01941f00-0000-7000-8000-000000000001',
  true,
  15,
  20,
  30,
  300,
  1200,
  '01941f00-0000-7000-8000-000000000301',
  240,
  150,
  5,
  5,
  '1.0.0',
  48,
  24,
  7,
  60000
);

insert into public.node2_snapshots (
  id, organization_id, contract_id, direction, project_id, snapshot_schema_version, rules_version_id, payload, payload_hash
) values
  (
    '01941f00-0000-7000-8000-000000000711',
    '01941f00-0000-7000-8000-000000000001',
    'CTR-01',
    'CONSUMED',
    '01941f00-0000-7000-8000-000000000601',
    1,
    '01941f00-0000-7000-8000-000000000301',
    '{"tasks":[]}'::jsonb,
    repeat('1', 64)
  ),
  (
    '01941f00-0000-7000-8000-000000000712',
    '01941f00-0000-7000-8000-000000000001',
    'CTR-07',
    'CONSUMED',
    null,
    1,
    '01941f00-0000-7000-8000-000000000301',
    '{"employees":[]}'::jsonb,
    repeat('2', 64)
  );

insert into public.field_tasks (
  id, organization_id, project_id, source_snapshot_id, task_key, task_origin_kind,
  norm_maturity_status, stage, catalog_ref, qty_milli, required_grade, status, dod_template_key
) values (
  '01941f00-0000-7000-8000-000000000721',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000711',
  'TSK-GF-BOX-01',
  'BASE_CONTRACT',
  'LIVE_VALIDATED',
  'STAGE_1_BOXES',
  '{"sku_code":"LAB_BOX_1G"}'::jsonb,
  1000,
  'E',
  'ASSIGNED',
  'DOD_STAGE_1_BOXES'
);

insert into public.task_assignments (
  id, organization_id, task_id, employee_id, admission_snapshot_id, assigned_by
) values (
  '01941f00-0000-7000-8000-000000000722',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000721',
  '01941f00-0000-7000-8000-000000000107',
  '01941f00-0000-7000-8000-000000000712',
  '01941f00-0000-7000-8000-000000000104'
);

insert into public.field_norm_values (
  id, organization_id, subject_kind, subject_id, task_id, norm_minutes_tenths
) values (
  '01941f00-0000-7000-8000-000000000723',
  '01941f00-0000-7000-8000-000000000001',
  'TASK_SEEDED',
  '01941f00-0000-7000-8000-000000000721',
  '01941f00-0000-7000-8000-000000000721',
  150
);

-- Node 3 seeded budget, LOCKED payroll run, slip for E_STD, ledger, bonus_debt, shadow observation, rework_advisor_scores
insert into public.project_budgets (
  id, organization_id, project_id, quote_version_id, rules_version_id, revenue_cents, status
) values (
  '01941f00-0000-7000-8000-000000000801',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000640',
  '01941f00-0000-7000-8000-000000000301',
  540500,
  'ACTIVE'
);

insert into public.budget_pockets (
  id, organization_id, budget_id, pocket, stage, planned_day0_cents, planned_cents, actual_cents
) values (
  '01941f00-0000-7000-8000-000000000802',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000801',
  'P7_MARGIN',
  null,
  79688,
  79688,
  0
);

insert into public.payroll_runs (
  id, organization_id, period_key, mode, status, rules_version_id, verification_cutoff_at, approved_by, approved_at, payout_date
) values (
  '01941f00-0000-7000-8000-000000000810',
  '01941f00-0000-7000-8000-000000000001',
  '2026-11',
  'LIVE',
  'APPROVED',
  '01941f00-0000-7000-8000-000000000301',
  '2026-12-03T18:00:00Z',
  '01941f00-0000-7000-8000-000000000101',
  '2026-12-04T10:00:00Z',
  '2026-12-05'
);

insert into public.payroll_entries (
  id, organization_id, payroll_run_id, employee_id,
  worked_minutes, worked_minutes_shadow, worked_minutes_live,
  base_shadow_cents, base_live_cents, base_worked_cents, piece_cents,
  held_excess_cents, avail_excess_cents, gross_before_debt_cents, debt_recovery_cents,
  payable_cents, employer_burden_cents
) values (
  '01941f00-0000-7000-8000-000000000811',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000810',
  '01941f00-0000-7000-8000-000000000107',
  9600, 0, 9600,
  0, 200000, 200000, 240000,
  10000, 30000, 230000, 5000,
  225000, 67500
);

insert into public.ledger_transactions (
  id, organization_id, employee_id, project_id, period_key, bucket, tx_type, amount_cents, source_ref, rules_version_id, created_by
) values (
  '01941f00-0000-7000-8000-000000000812',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000107',
  '01941f00-0000-7000-8000-000000000601',
  '2026-11',
  'DEBT',
  'BONUS_DEBT_OPEN',
  -5000,
  'RWK-001',
  '01941f00-0000-7000-8000-000000000301',
  '01941f00-0000-7000-8000-000000000101'
);

insert into public.bonus_debt_ledger (
  id, organization_id, employee_id, origin_project_id, opened_period, opening_cents, recovered_cents, recovery_cap_bps, status
) values (
  '01941f00-0000-7000-8000-000000000813',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000107',
  '01941f00-0000-7000-8000-000000000601',
  '2026-11',
  10000,
  5000,
  5000,
  'OPEN'
);

insert into public.shadow_run_observations (
  id, organization_id, project_id, employee_id, period_key, task_id, catalog_sku_or_assembly, stage, seeded_norm_minutes_tenths, observed_worked_minutes_tenths, base_shadow_paid_cents
) values (
  '01941f00-0000-7000-8000-000000000814',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000108',
  '2026-11',
  '01941f00-0000-7000-8000-000000000721',
  'LAB_BOX_1G',
  'STAGE_1_BOXES',
  150,
  140,
  5000
);

insert into public.rework_advisor_scores (
  id, organization_id, rework_id, candidate_employee_id, queue, score, rank, w_rework_minutes_tenths, flags, selectable, payout_cents, deduct_cents, net_company_effect_cents, grade_mismatch_cost_cents
) values (
  '01941f00-0000-7000-8000-000000000815',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000899',
  '01941f00-0000-7000-8000-000000000107',
  'SELF_REWORK',
  95,
  1,
  120,
  array['SAME_SITE'],
  true,
  0,
  4000,
  0,
  0
);

-- Node 4 seeded customer, supplier, purchase invoice & draft sales invoice
insert into public.customers (
  id, organization_id, customer_account_number, customer_type, display_name, legal_name, vat_id, billing_country
) values (
  '01941f00-0000-7000-8000-000000000901',
  '01941f00-0000-7000-8000-000000000001',
  'CUST-0001',
  'BUSINESS',
  'Georgiou Developments Ltd',
  'Georgiou Developments Ltd',
  'CY10293847L',
  'CY'
);

insert into public.suppliers (
  id, organization_id, display_name, legal_name, vat_id, vat_registered, country
) values (
  '01941f00-0000-7000-8000-000000000902',
  '01941f00-0000-7000-8000-000000000001',
  'Kafkas Cyprus',
  'V. Kafkas Cyprus Ltd',
  'CY99887766A',
  true,
  'CY'
);

insert into public.purchase_invoices (
  id, organization_id, supplier_id, invoice_kind, status, ingestion_source, supplier_invoice_no, invoice_date, period_key, rules_version_id, net_cents, vat_cents, gross_cents, created_by
) values (
  '01941f00-0000-7000-8000-000000000910',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000902',
  'INVOICE',
  'PENDING_APPROVAL',
  'SPARKRECEIPT_CSV',
  'KAF-2026-1001',
  '2026-11-15',
  '2026-11',
  '01941f00-0000-7000-8000-000000000301',
  10000,
  1900,
  11900,
  '01941f00-0000-7000-8000-000000000102'
);

insert into public.purchase_invoice_lines (
  id, organization_id, purchase_invoice_id, line_no, sku_code, description, quantity_milli, net_cents, vat_code, vat_bps, vat_cents
) values (
  '01941f00-0000-7000-8000-000000000911',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000910',
  1,
  'EXT_RING_10MM',
  'Modular Backbox Extension Ring 10mm (Box 100)',
  100000,
  10000,
  'STANDARD_CY_19',
  1900,
  1900
);

insert into public.sales_invoices (
  id, organization_id, kind, status, customer_id, project_id, project_code, rules_version_id, invoice_date, due_date, payment_terms, net_cents, vat_cents, gross_cents, created_by
) values (
  '01941f00-0000-7000-8000-000000000920',
  '01941f00-0000-7000-8000-000000000001',
  'ESTIMATION_FEE',
  'DRAFT',
  '01941f00-0000-7000-8000-000000000901',
  '01941f00-0000-7000-8000-000000000601',
  'PRJ-LIM-CLASSIC',
  '01941f00-0000-7000-8000-000000000301',
  '2026-11-20',
  '2026-12-05',
  'NET_15',
  30000,
  5700,
  35700,
  '01941f00-0000-7000-8000-000000000102'
);

insert into public.sales_invoice_lines (
  id, organization_id, invoice_id, invoice_kind, line_no, item_class, sku_code, description, quantity_milli, unit_price_cents, net_cents, vat_code, vat_bps, vat_cents, account_code
) values (
  '01941f00-0000-7000-8000-000000000921',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000920',
  'ESTIMATION_FEE',
  1,
  'ESTIMATION_FEE',
  'ESTIMATION_FEE_SKU',
  'Engineering Estimate & Plan Calibration',
  1000,
  30000,
  30000,
  'STANDARD_CY_19',
  1900,
  5700,
  '4100-ENG-FEE'
);

-- =============================================================================
-- RT-S1-033 Non-Vacuous Financial Coverage: Seed all 13 remaining *_cents tables
-- =============================================================================

insert into public.budget_line_allocations (
  id, organization_id, budget_id, line_id, cost_class, stage, client_price_cents,
  norm_minutes_tenths, norm_value_cents,
  p0_cents, p1_cents, p2_cents, p3_cents, p4_cents, p5_cents, p6_cents, p7_cents,
  client_supplied
) values (
  '01941f00-0000-7000-8000-000000000803',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000801',
  '01941f00-0000-7000-8000-000000000651',
  'MATERIAL_SUPPLY',
  'STAGE_1_BOXES',
  180,
  0,
  0,
  110, 0, 0, 0, 0, 0, 28, 42,
  false
);

insert into public.budget_transfers (
  id, organization_id, budget_id, from_pocket, to_pocket, stage, amount_cents,
  grant_norm_minutes_tenths, task_id, status, reason, decided_by, decided_at
) values (
  '01941f00-0000-7000-8000-000000000804',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000801',
  'P3_BUFFER_AWP',
  'P2_MOTIVATION',
  'STAGE_1_BOXES',
  1500,
  45,
  '01941f00-0000-7000-8000-000000000721',
  'APPROVED',
  'Stone wall chasing calibration grant',
  '01941f00-0000-7000-8000-000000000101',
  now()
);

insert into public.payroll_entry_tasks (
  id, organization_id, payroll_entry_id, task_id, project_id, stage,
  task_origin_kind, norm_maturity_status, accepted_norm_minutes_tenths,
  split_bps, conditions_bps, piece_cents, prior_base_topup_offset_cents,
  excess_share_cents, held_cents
) values (
  '01941f00-0000-7000-8000-000000000816',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000811',
  '01941f00-0000-7000-8000-000000000721',
  '01941f00-0000-7000-8000-000000000601',
  'STAGE_1_BOXES',
  'BASE_CONTRACT',
  'LIVE_VALIDATED',
  150,
  10000,
  10000,
  240000,
  0,
  40000,
  10000
);

-- Lock baseline 2026-11 LIVE payroll run after seeding entries and task breakdowns
update public.payroll_runs
   set status = 'LOCKED'
 where id = '01941f00-0000-7000-8000-000000000810';

insert into public.rework_cost_entries (
  id, organization_id, project_id, rework_id, cause, queue,
  fault_employee_id, assignee_employee_id, w_rework_minutes_tenths, conditions_bps,
  c_rework_cents, deducted_cents, debt_opened_cents, status, reason
) values (
  '01941f00-0000-7000-8000-000000000817',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000899',
  'SELF_DEFECT',
  'SELF_REWORK',
  '01941f00-0000-7000-8000-000000000107',
  '01941f00-0000-7000-8000-000000000107',
  120,
  10000,
  4000,
  4000,
  0,
  'APPROVED',
  'Verified self-defect box alignment rework'
);

insert into public.itr_time_entries (
  id, organization_id, employee_id, itr_role, work_date, minutes,
  artifact_type, artifact_ref, project_id, cost_target, hourly_rate_cents,
  pay_cents, period_key, status
) values (
  '01941f00-0000-7000-8000-000000000818',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000105',
  'EE',
  '2026-11-10',
  120,
  'project_id',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000601',
  'P5_ENG_SUPERVISION',
  2500,
  5000,
  '2026-11',
  'APPROVED'
);

insert into public.itr_quality_bonuses (
  id, organization_id, employee_id, period_key, itr_pay_cents,
  coefficient_bps, target_bps, bonus_cents, metrics, escaped_qa_defects,
  status, decided_by, decided_at, reason
) values (
  '01941f00-0000-7000-8000-000000000819',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000105',
  '2026-11',
  5000,
  8000,
  2000,
  800,
  '{"sla_bps":9500}'::jsonb,
  0,
  'APPROVED',
  '01941f00-0000-7000-8000-000000000101',
  now(),
  'Monthly EE engineering quality KPI verified'
);

insert into public.eop_bonus_runs (
  id, organization_id, budget_id, payroll_run_id, eop_settlement_status,
  actual_direct_labor_cents, planned_bwp_motivation_cents, buffer_remaining_cents,
  crew_share_bps, pool_cents, wages_cents, burden_cents, condition_met,
  status, decided_by, decided_at, reason
) values (
  '01941f00-0000-7000-8000-000000000820',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000801',
  '01941f00-0000-7000-8000-000000000810',
  'PENDING_MONTH_CLOSE',
  150000,
  180000,
  30000,
  5000,
  15000,
  11500,
  3500,
  true,
  'PENDING_APPROVAL',
  null,
  null,
  'Preliminary EoP calculation awaiting settlement'
);

-- Separate APPROVED purchase invoice & line for non-vacuous allocations / baselines / drift alerts
insert into public.purchase_invoices (
  id, organization_id, supplier_id, invoice_kind, status, ingestion_source,
  supplier_invoice_no, invoice_date, period_key, rules_version_id,
  net_cents, vat_cents, gross_cents, approved_by, approved_at, approval_note, created_by
) values (
  '01941f00-0000-7000-8000-000000000912',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000902',
  'INVOICE',
  'INGESTED',
  'SPARKRECEIPT_CSV',
  'KAF-2026-1002',
  '2026-11-16',
  '2026-11',
  '01941f00-0000-7000-8000-000000000301',
  12000,
  2280,
  14280,
  null,
  null,
  null,
  '01941f00-0000-7000-8000-000000000102'
);

insert into public.purchase_invoice_lines (
  id, organization_id, purchase_invoice_id, line_no, sku_code, description,
  quantity_milli, net_cents, vat_code, vat_bps, vat_cents
) values (
  '01941f00-0000-7000-8000-000000000913',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000912',
  1,
  'EXT_RING_10MM',
  'Modular Backbox Extension Ring 10mm (Batch 2)',
  100000,
  12000,
  'STANDARD_CY_19',
  1900,
  2280
);

select set_config('app.transition_reason', 'Seed approved supplier invoice for baseline & allocation coverage', false);
update public.purchase_invoices
   set status = 'PENDING_APPROVAL'
 where id = '01941f00-0000-7000-8000-000000000912';
update public.purchase_invoices
   set status = 'APPROVED',
       approved_by = '01941f00-0000-7000-8000-000000000102',
       approved_at = now(),
       approval_note = 'Seed approved supplier invoice'
 where id = '01941f00-0000-7000-8000-000000000912';
select set_config('app.transition_reason', '', false);

insert into public.purchase_allocations (
  id, organization_id, purchase_invoice_id, purchase_invoice_line_id, split_no,
  alloc_kind, project_id, is_roughin_basket, amount_cents, share_bps, created_by
) values (
  '01941f00-0000-7000-8000-000000000914',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000912',
  '01941f00-0000-7000-8000-000000000913',
  1,
  'PROJECT_MATERIAL',
  '01941f00-0000-7000-8000-000000000601',
  true,
  12000,
  10000,
  '01941f00-0000-7000-8000-000000000102'
);

insert into public.supplier_price_baselines (
  id, organization_id, supplier_id, sku_code, baseline_unit_cost_cents,
  source, source_line_id, set_by
) values (
  '01941f00-0000-7000-8000-000000000915',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000902',
  'EXT_RING_10MM',
  100,
  'DIRECTOR_SET',
  '01941f00-0000-7000-8000-000000000913',
  '01941f00-0000-7000-8000-000000000101'
);

insert into public.price_drift_alerts (
  id, organization_id, purchase_invoice_line_id, supplier_id, sku_code,
  baseline_id, baseline_unit_cost_cents, observed_net_cents, observed_quantity_milli,
  price_drift_bps, threshold_bps, rules_version_id, status
) values (
  '01941f00-0000-7000-8000-000000000916',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000913',
  '01941f00-0000-7000-8000-000000000902',
  'EXT_RING_10MM',
  '01941f00-0000-7000-8000-000000000915',
  100,
  12000,
  100000,
  2000,
  500,
  '01941f00-0000-7000-8000-000000000301',
  'OPEN'
);

insert into public.roughin_basket_benchmarks (
  id, organization_id, project_id, actual_sparkreceipt_roughin_cents,
  graph_expected_roughin_cents, threshold_bps, rules_version_id,
  drift_alert_active, severity, status
) values (
  '01941f00-0000-7000-8000-000000000917',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  95000,
  100000,
  1500,
  '01941f00-0000-7000-8000-000000000301',
  false,
  'SILENT_LEDGER_TAG',
  'OPEN'
);

-- Prior-fiscal-year issued sales invoice (2025) so 2026 counter stays DK-2026-0001 in suite 03
insert into public.sales_invoices (
  id, organization_id, kind, status, invoice_number, customer_id, customer_snapshot,
  project_id, project_code, rules_version_id, invoice_date, due_date, payment_terms,
  net_cents, vat_cents, gross_cents, issued_at, issued_by, created_by
) values (
  '01941f00-0000-7000-8000-000000000922',
  '01941f00-0000-7000-8000-000000000001',
  'ESTIMATION_FEE',
  'ISSUED',
  'DK-2025-0001',
  '01941f00-0000-7000-8000-000000000901',
  '{"display_name":"Georgiou Developments Ltd","vat_id":"CY10293847L"}'::jsonb,
  '01941f00-0000-7000-8000-000000000601',
  'PRJ-LIM-CLASSIC',
  '01941f00-0000-7000-8000-000000000301',
  '2025-12-15',
  '2025-12-30',
  'NET_15',
  10000,
  1900,
  11900,
  '2025-12-15T10:00:00Z',
  '01941f00-0000-7000-8000-000000000102',
  '01941f00-0000-7000-8000-000000000102'
);

insert into public.sales_invoice_payments (
  id, organization_id, invoice_id, amount_cents, paid_on, method, bank_reference, recorded_by
) values (
  '01941f00-0000-7000-8000-000000000923',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000922',
  5000,
  '2025-12-20',
  'BANK_TRANSFER',
  'BOC-SEPA-20251220',
  '01941f00-0000-7000-8000-000000000102'
);

insert into public.accounting_export_batches (
  id, organization_id, format, status, period_key, rules_version_id,
  row_count, doc_count, total_net_cents, total_vat_cents, total_gross_cents, created_by
) values (
  '01941f00-0000-7000-8000-000000000924',
  '01941f00-0000-7000-8000-000000000001',
  'CYBOOKS_INVOICE_CSV',
  'DRAFT',
  '2026-11',
  '01941f00-0000-7000-8000-000000000301',
  0,
  0,
  30000,
  5700,
  35700,
  '01941f00-0000-7000-8000-000000000102'
);

-- =============================================================================
-- RT-S1-033b Non-Vacuous 22/22 Append-Only Coverage: Seed remaining 8 tables
-- =============================================================================

insert into public.floor_calibrations (
  id, organization_id, project_id, floor_id,
  point_a_x_px, point_a_y_px, point_b_x_px, point_b_y_px,
  measured_distance_mm, px_per_meter_micros, calibrated_by
) values (
  '01941f00-0000-7000-8000-000000000611',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000610',
  0, 0, 500, 0, 5000, 100000000,
  '01941f00-0000-7000-8000-000000000105'
);

insert into public.resource_claims (
  id, organization_id, project_id, solve_id, claim_id, claim_kind, tab,
  owner_entity_id, floor_id, ordinal, payload, claim_hash
) values (
  '01941f00-0000-7000-8000-000000000622',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000620',
  'CLM-01941F00000070008000000001',
  'BOX_VOLUME_CLAIM',
  'SOCKETS_DEDICATED_POWER',
  '01941f00-0000-7000-8000-000000000610',
  '01941f00-0000-7000-8000-000000000610',
  0,
  '{"claim_kind":"BOX_VOLUME_CLAIM","gangs":1}'::jsonb,
  repeat('1', 64)
);

-- Standalone signed project + approved quote version for non-vacuous node1_snapshots & node4_snapshots
insert into public.projects (
  id, organization_id, project_group_id, code, name, client_display_name, rules_version_id, length_formula, created_by
) values (
  '01941f00-0000-7000-8000-000000000609',
  '01941f00-0000-7000-8000-000000000001',
  null,
  'PRJ-PAFOS-SIGNED-SEED',
  'Pafos Villa Signed Seed',
  'Elena Nicolaou',
  '01941f00-0000-7000-8000-000000000301',
  '{"engFactorBps":10500,"cableWasteBps":11200,"conduitWasteBps":11000}'::jsonb,
  '01941f00-0000-7000-8000-000000000101'
);

insert into public.graph_solves (
  id, organization_id, project_id, input_hash, output_hash, solver_version, rules_version_id, status, alerts, outputs, created_by
) values (
  '01941f00-0000-7000-8000-000000000629',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000609',
  repeat('2', 64),
  repeat('3', 64),
  '1.0.0',
  '01941f00-0000-7000-8000-000000000301',
  'OK',
  '[]'::jsonb,
  '{"bom":[]}'::jsonb,
  '01941f00-0000-7000-8000-000000000105'
);

insert into public.quotes (id, organization_id, project_id) values (
  '01941f00-0000-7000-8000-000000000639',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000609'
);

insert into public.quote_versions (
  id, organization_id, quote_id, version_no, status, rules_version_id, graph_solve_id, snapshot_hash, created_by
) values (
  '01941f00-0000-7000-8000-000000000649',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000639',
  1,
  'DRAFT',
  '01941f00-0000-7000-8000-000000000301',
  '01941f00-0000-7000-8000-000000000629',
  repeat('4', 64),
  '01941f00-0000-7000-8000-000000000101'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"01941f00-0000-7000-8000-000000000101","organization_id":"01941f00-0000-7000-8000-000000000001","role":"authenticated","iat":1800000000,"app_metadata":{"employee_role":"DIRECTOR"}}',
  false
);
update public.quote_versions
   set status = 'APPROVED',
       frozen_by = '01941f00-0000-7000-8000-000000000101'
 where id = '01941f00-0000-7000-8000-000000000649';
select set_config('request.jwt.claims', '', false);

insert into public.node1_snapshots (
  id, organization_id, project_id, quote_version_id, kind, snapshot_schema_version, rules_version_id, payload, payload_hash
) values (
  '01941f00-0000-7000-8000-000000000659',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000609',
  '01941f00-0000-7000-8000-000000000649',
  'TASK_PROJECTION',
  1,
  '01941f00-0000-7000-8000-000000000301',
  '{"tasks":[]}'::jsonb,
  repeat('5', 64)
);

insert into public.qa_verdicts (
  id, organization_id, task_id, verdict, reviewer_employee_id, reviewer_role,
  review_basis, photo_quality_score, inspection_due_at, reason_text
) values (
  '01941f00-0000-7000-8000-000000000724',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000721',
  'NEED_INSPECTION',
  '01941f00-0000-7000-8000-000000000104',
  'SUPERVISOR',
  'PHOTO_REVIEW',
  2,
  now() + interval '4 hours',
  'Scheduled routine Stage 1 spot verification'
);

insert into public.rework_orders (
  id, organization_id, project_id, task_id, queue, cause_code,
  fault_employee_id, assignee_employee_id, failed_checklist_item_key,
  defect_qty_milli, piece_minutes_eligible, discovery_context, state, created_by
) values (
  '01941f00-0000-7000-8000-000000000899',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000601',
  '01941f00-0000-7000-8000-000000000721',
  'SELF_REWORK',
  'WORKMANSHIP_DEFECT',
  '01941f00-0000-7000-8000-000000000107',
  '01941f00-0000-7000-8000-000000000107',
  'BOX_LEVEL_ALIGNMENT',
  1000,
  false,
  'DAILY_REVIEW',
  'ASSIGNED',
  '01941f00-0000-7000-8000-000000000104'
);

insert into public.rework_advisor_panels (
  id, organization_id, rework_id, rules_version_id, panel
) values (
  '01941f00-0000-7000-8000-000000000725',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000899',
  '01941f00-0000-7000-8000-000000000301',
  '{"candidates":[{"rank":1,"queue":"SELF_REWORK","selectable":true}]}'::jsonb
);

insert into public.node3_snapshots (
  id, organization_id, contract, direction, snapshot_schema_version, rules_version_id, payload_hash, payload
) values (
  '01941f00-0000-7000-8000-000000000821',
  '01941f00-0000-7000-8000-000000000001',
  'CTR-06',
  'OUT',
  1,
  '01941f00-0000-7000-8000-000000000301',
  repeat('6', 64),
  '{"period_key":"2026-10","items":[]}'::jsonb
);

insert into public.node4_snapshots (
  id, organization_id, contract_id, direction, snapshot_schema_version, rules_version_id, project_id, payload_hash, payload
) values (
  '01941f00-0000-7000-8000-000000000925',
  '01941f00-0000-7000-8000-000000000001',
  'CTR-03',
  'INBOUND',
  1,
  '01941f00-0000-7000-8000-000000000301',
  '01941f00-0000-7000-8000-000000000609',
  repeat('8', 64),
  '{"milestones":[]}'::jsonb
);

insert into public.assets (
  id, organization_id, asset_tag, asset_kind, serial_number, asset_status
) values (
  '01941f00-0000-7000-8000-000000000430',
  '01941f00-0000-7000-8000-000000000001',
  'DK-MFT-SEED-01',
  'TEST_INSTRUMENT',
  'SN-MFT-SEED-0430',
  'AVAILABLE'
);

insert into public.test_instruments (
  id, organization_id, asset_id, asset_kind, instrument_type, calibration_required,
  calibration_interval_months, calibration_due_date, instrument_status
) values (
  '01941f00-0000-7000-8000-000000000431',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000430',
  'TEST_INSTRUMENT',
  'MULTIFUNCTION_INSTALLATION_TESTER',
  true,
  12,
  '2030-12-31',
  'ACTIVE'
);

insert into public.instrument_calibrations (
  id, organization_id, instrument_id, calibrated_on, next_due_date,
  result, certificate_number, calibration_lab, recorded_by
) values (
  '01941f00-0000-7000-8000-000000000432',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000431',
  '2026-01-15',
  '2027-01-15',
  'PASS',
  'CAL-CY-2026-0432',
  'Cyprus Metrology Lab',
  '01941f00-0000-7000-8000-000000000101'
);

insert into public.node5_snapshots (
  id, organization_id, rules_version_id, trigger_reason, payload_hash, payload
) values (
  '01941f00-0000-7000-8000-000000000433',
  '01941f00-0000-7000-8000-000000000001',
  '01941f00-0000-7000-8000-000000000301',
  'SCHEDULED',
  repeat('9', 64),
  '{"employees":[{"employee_id":"01941f00-0000-7000-8000-000000000107","role":"E","comp_profile_ref":{"pay_mode":"PIECEWORK_WITH_BASE_FLOOR","base_daily_rate_cents":10000}}]}'::jsonb
);
