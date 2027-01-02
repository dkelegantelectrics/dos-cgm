// @invariant [INV-06], [INV-09]
import { describe, expect, it } from 'vitest';
import { IDS, useDb, USERS } from './harness.js';

const h = useDb();

describe('04 — Operational Gates: Stage Admission, Crew Splits, Pre-Cover Rope, Camera/GPS & Sync RPC', () => {
  it('enforces hr.check_stage_admission (SHADOW_RUN -> HIGH_TRUST_BENCHMARK, STAGE_6 -> ETEK_REGISTRATION, Wave 4 SOFT_WARNING audit override)', async () => {
    await h.asUser(USERS.supervisor, async (db) => {
      // 1. SHADOW_RUN requires HIGH_TRUST_BENCHMARK
      const stdShadow = await db.query<{ v: string }>(
        "SELECT hr.check_stage_admission($1, 'STAGE_1_BOXES', null, 'SHADOW_RUN') AS v",
        [IDS.EMP_E_STD],
      );
      expect(stdShadow.rows[0]?.v).toBe('DENY_SHADOW_RUN_TRUST_REQUIRED');

      const benchShadow = await db.query<{ v: string }>(
        "SELECT hr.check_stage_admission($1, 'STAGE_1_BOXES', null, 'SHADOW_RUN') AS v",
        [IDS.EMP_E_BENCH],
      );
      expect(benchShadow.rows[0]?.v).toBe('ALLOW');

      // 2. STAGE_6_TESTING_EAC requires active ETEK_REGISTRATION
      const eeWithLic = await db.query<{ v: string }>(
        "SELECT hr.check_stage_admission($1, 'STAGE_6_TESTING_EAC', null, 'LIVE_VALIDATED') AS v",
        [IDS.EMP_EE],
      );
      expect(eeWithLic.rows[0]?.v).toBe('ALLOW');

      const eeWithoutLic = await db.query<{ v: string }>(
        "SELECT hr.check_stage_admission($1, 'STAGE_6_TESTING_EAC', null, 'LIVE_VALIDATED') AS v",
        [IDS.EMP_EE_NO_LIC],
      );
      expect(eeWithoutLic.rows[0]?.v).toBe('DENY');

      // 3. Wave 4 internal SOFT_WARNING returns WARN and logs override reason in hr_audit_log
      const eStage4NoLead = await db.query<{ v: string }>(
        "SELECT hr.check_stage_admission($1, 'STAGE_4_DB_ENCLOSURES', null, 'LIVE_VALIDATED') AS v",
        [IDS.EMP_E_STD],
      );
      expect(eStage4NoLead.rows[0]?.v).toBe('WARN');

      const auditIdRes = await db.query<{ id: string }>(
        `SELECT hr.record_stage_admission_override($1, 'STAGE_4_DB_ENCLOSURES', $2, 'Wave 4 small local enclosure sub-board')::text AS id`,
        [IDS.EMP_E_STD, IDS.TASK_1],
      );
      expect(auditIdRes.rows[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    // Statutory P0 HARD_GATE on STAGE_6_TESTING_EAC cannot be overridden even with a reason
    await expect(
      h.asUser(USERS.supervisor, (db) =>
        db.query(
          `SELECT hr.record_stage_admission_override($1, 'STAGE_6_TESTING_EAC', $2, 'Attempted statutory bypass')`,
          [IDS.EMP_E_STD, IDS.TASK_1],
        ),
      ),
    ).rejects.toThrow(/StageAdmissionHardGate/);

    // Verify override reason was recorded in append-only hr_audit_log (visible to DIRECTOR)
    const logs = await h.asUser(USERS.director, (db) =>
      db.query<{ action: string; reason: string }>(
        "SELECT action, reason FROM public.hr_audit_log WHERE action = 'STAGE_ADMISSION_WARN_OVERRIDE'",
      ),
    );
    expect(logs.rows).toHaveLength(1);
    expect(logs.rows[0]?.reason).toBe('Wave 4 small local enclosure sub-board');
  });

  it('enforces deferred trg_task_crew_splits_sum (4000 + 5000 fails on SET CONSTRAINTS ALL IMMEDIATE; 6000 + 4000 = 10000 passes)', async () => {
    // Invalid sum 4000 + 5000 = 9000 fails when deferred constraint flushes under SET LOCAL ROLE authenticated
    await expect(
      h.asUser(USERS.ae, async (db) => {
        await db.query(
          `INSERT INTO public.task_crew_splits
            (organization_id, task_id, split_set_version, employee_id, contribution_factor_bps, proposed_by)
           VALUES
            ($1, $2, 1, $3, 4000, $5),
            ($1, $2, 1, $4, 5000, $5)`,
          [IDS.ORG_DK, IDS.TASK_1, IDS.EMP_AE, IDS.EMP_E_STD, IDS.EMP_AE],
        );
        await h.flushDeferredConstraints(db);
      }),
    ).rejects.toThrow(/CREW_SPLIT_INVALID/);

    // Valid sum 6000 + 4000 = 10000 passes cleanly under SET LOCAL ROLE authenticated
    await h.asUser(USERS.ae, async (db) => {
      await db.query(
        `INSERT INTO public.task_crew_splits
          (organization_id, task_id, split_set_version, employee_id, contribution_factor_bps, proposed_by)
         VALUES
          ($1, $2, 2, $3, 6000, $5),
          ($1, $2, 2, $4, 4000, $5)`,
        [IDS.ORG_DK, IDS.TASK_1, IDS.EMP_AE, IDS.EMP_E_STD, IDS.EMP_AE],
      );
      await h.flushDeferredConstraints(db);
    });
  });

  it('enforces PRE_COVER_CONDUIT_ROPE_AND_CAPS gate: fails when draw_rope_left_in_place = false, passes when true', async () => {
    const tplId = '01941f00-0000-7000-8000-000000001401';
    const runId = '01941f00-0000-7000-8000-000000001402';

    await h.asUser(USERS.director, (db) =>
      db.query(
        `INSERT INTO public.checklist_templates
          (id, organization_id, template_key, version, kind, stage, applies_to, gate_code, signer_role, title_ru, title_en, status, activated_at, created_by)
         VALUES ($1, $2, 'MS_STAGE2_PRECOVER', 1, 'MILESTONE', 'STAGE_2_CONTAINMENT', 'PROJECT_STAGE', 'PRE_CLOSE_CONTAINMENT', 'SUPERVISOR',
                 'Предзаливочный водораздел труб', 'Pre-Cover Containment Gate', 'ACTIVE', now(), $3)`,
        [tplId, IDS.ORG_DK, IDS.EMP_DIRECTOR],
      ),
    );

    // Passing milestone with draw_rope_left_in_place = false fails CHECK tcr_precover_conduit_gate
    await expect(
      h.asUser(USERS.supervisor, (db) =>
        db.query(
          `INSERT INTO public.task_checklist_runs
            (id, organization_id, run_kind, project_id, stage, template_id, template_key, template_version, gate_code,
             pre_cover_verification_mode, bore_passability_verified, draw_rope_left_in_place, end_caps_sealed, pre_cover_verified_at,
             status, signed_by_employee_id, signed_role, signed_at, milestone_passed_at)
           VALUES ($1, $2, 'MILESTONE', $3, 'STAGE_2_CONTAINMENT', $4, 'MS_STAGE2_PRECOVER', 1, 'PRE_CLOSE_CONTAINMENT',
                   'PRE_COVER_CONDUIT_ROPE_AND_CAPS', true, false, true, now(),
                   'PASSED', $5, 'SUPERVISOR', now(), now())`,
          [runId, IDS.ORG_DK, IDS.PRJ_CLASSIC, tplId, IDS.EMP_SUPERVISOR],
        ),
      ),
    ).rejects.toThrow(/tcr_precover_conduit_gate/);

    // Succeeds when bore_passability_verified, draw_rope_left_in_place, end_caps_sealed & pre_cover_verified_at are all satisfied
    await h.asUser(USERS.supervisor, (db) =>
      db.query(
        `INSERT INTO public.task_checklist_runs
          (id, organization_id, run_kind, project_id, stage, template_id, template_key, template_version, gate_code,
           pre_cover_verification_mode, bore_passability_verified, draw_rope_left_in_place, end_caps_sealed, pre_cover_verified_at,
           status, signed_by_employee_id, signed_role, signed_at, milestone_passed_at)
         VALUES ($1, $2, 'MILESTONE', $3, 'STAGE_2_CONTAINMENT', $4, 'MS_STAGE2_PRECOVER', 1, 'PRE_CLOSE_CONTAINMENT',
                 'PRE_COVER_CONDUIT_ROPE_AND_CAPS', true, true, true, now(),
                 'PASSED', $5, 'SUPERVISOR', now(), now())`,
        [runId, IDS.ORG_DK, IDS.PRJ_CLASSIC, tplId, IDS.EMP_SUPERVISOR],
      ),
    );
  });

  it('enforces task_media_assets 1280x720..2560 resolution bounds & ON_SHIFT GPS rule, and executes rpc_v1_sync_field_mutations cleanly in PGlite', async () => {
    // 1. Resolution below 1280x720 fails tma_photo_min_floor
    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query(
          `INSERT INTO public.task_media_assets
            (organization_id, project_id, task_id, subject_type, subject_id, client_media_id, captured_by,
             purpose, media_type, width_px, height_px, resolution_label, size_bytes, sha256_checksum, captured_at_device, geofence_status)
           VALUES ($1, $2, $3, 'TASK', $3, '01941f00-0000-7000-8000-000000001501', $4,
                   'DOD_EVIDENCE', 'PHOTO', 1024, 768, '1024x768', 180000, repeat('a', 64), now(), 'NO_EXIF')`,
          [IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.TASK_1, IDS.EMP_E_STD],
        ),
      ),
    ).rejects.toThrow(/tma_photo_min_floor/);

    // Resolution above 2560 long edge fails tma_photo_min_floor
    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query(
          `INSERT INTO public.task_media_assets
            (organization_id, project_id, task_id, subject_type, subject_id, client_media_id, captured_by,
             purpose, media_type, width_px, height_px, resolution_label, size_bytes, sha256_checksum, captured_at_device, geofence_status)
           VALUES ($1, $2, $3, 'TASK', $3, '01941f00-0000-7000-8000-000000001502', $4,
                   'DOD_EVIDENCE', 'PHOTO', 3000, 2000, '3000x2000', 980000, repeat('b', 64), now(), 'NO_EXIF')`,
          [IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.TASK_1, IDS.EMP_E_STD],
        ),
      ),
    ).rejects.toThrow(/tma_photo_min_floor/);

    // GPS without active shift_id fails tma_gps_on_shift / GPS_REQUIRES_LIVE_ON_SHIFT
    await expect(
      h.asUser(USERS.eStd, (db) =>
        db.query(
          `INSERT INTO public.task_media_assets
            (organization_id, project_id, task_id, subject_type, subject_id, client_media_id, captured_by, shift_id,
             purpose, media_type, width_px, height_px, resolution_label, size_bytes, sha256_checksum, captured_at_device,
             gps_captured, gps_lat_e7, gps_lon_e7, geofence_status)
           VALUES ($1, $2, $3, 'TASK', $3, '01941f00-0000-7000-8000-000000001503', $4, null,
                   'DOD_EVIDENCE', 'PHOTO', 2048, 1536, '2048x1536', 420000, repeat('c', 64), now(),
                   true, 346786000, 330413000, 'VERIFIED')`,
          [IDS.ORG_DK, IDS.PRJ_CLASSIC, IDS.TASK_1, IDS.EMP_E_STD],
        ),
      ),
    ).rejects.toThrow(/tma_gps_on_shift/);

    // 2. Open an ON_SHIFT attendance row for EMP_E_STD and run rpc_v1_sync_field_mutations under SET LOCAL ROLE authenticated
    const shiftId = '01941f00-0000-7000-8000-000000001510';
    const nowIso = new Date().toISOString();
    await h.asUser(USERS.eStd, (db) =>
      db.query(
        `INSERT INTO public.attendance_shifts
          (id, organization_id, employee_id, client_uuid, project_id, started_at, status, start_lat_e6, start_lon_e6, start_accuracy_m, start_geofence)
         VALUES ($1, $2, $3, '01941f00-0000-7000-8000-000000001511', $4, $5::timestamptz - interval '10 minutes', 'ON_SHIFT', 34678600, 33041300, 8, 'INSIDE')`,
        [shiftId, IDS.ORG_DK, IDS.EMP_E_STD, IDS.PRJ_CLASSIC, nowIso],
      ),
    );

    const cmidStart = '01941f00-0000-7000-8000-000000001521';
    const cmidMedia = '01941f00-0000-7000-8000-000000001522';
    const mediaEntityId = '01941f00-0000-7000-8000-000000001523';
    const clientMediaId = '01941f00-0000-7000-8000-000000001524';

    const envelope = {
      envelope_version: 1,
      envelope_id: '01941f00-0000-7000-8000-000000001520',
      organization_id: IDS.ORG_DK,
      device_id: '01941f00-0000-7000-8000-000000001519',
      field_session_mode: 'BYOD_PERSONAL_PWA',
      employee_id: IDS.EMP_E_STD,
      client_app_version: '1.0.0',
      device_clock: {
        sent_at_device: nowIso,
        monotonic_ms: 45000,
        tz_offset_min: 120,
        server_clock_offset_ms: 0,
      },
      batch: [
        {
          client_mutation_id: cmidStart,
          seq: 1,
          kind: 'TASK_START',
          entity_type: 'field_task',
          entity_id: IDS.TASK_1,
          base_row_version: 1,
          created_at_device: nowIso,
          payload: {},
        },
        {
          client_mutation_id: cmidMedia,
          seq: 2,
          kind: 'MEDIA_REGISTER',
          entity_type: 'task_media_asset',
          entity_id: mediaEntityId,
          base_row_version: null,
          created_at_device: nowIso,
          shift_id: shiftId,
          media_refs: [clientMediaId],
          payload: {
            project_id: IDS.PRJ_CLASSIC,
            task_id: IDS.TASK_1,
            subject_type: 'TASK',
            subject_id: IDS.TASK_1,
            client_media_id: clientMediaId,
            purpose: 'DOD_EVIDENCE',
            media_type: 'PHOTO',
            width_px: 2048,
            height_px: 1536,
            resolution_label: '2048x1536',
            size_bytes: 412000,
            sha256_checksum: 'e'.repeat(64),
            gps_captured: true,
            gps_lat_e7: 346786000,
            gps_lon_e7: 330413000,
            geofence_status: 'VERIFIED',
          },
        },
      ],
    };

    const syncRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { batch_status: string; has_sync_conflict: boolean; results: Array<{ status: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(envelope)],
      ),
    );
    expect(syncRes.rows[0]?.res.batch_status).toBe('PROCESSED');
    expect(syncRes.rows[0]?.res.has_sync_conflict).toBe(false);
    expect(syncRes.rows[0]?.res.results.map((r) => r.status)).toEqual(['APPLIED', 'APPLIED']);

    // Idempotent replay returns ALREADY_APPLIED
    const replayRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(envelope)],
      ),
    );
    expect(replayRes.rows[0]?.res.results.map((r) => r.status)).toEqual([
      'ALREADY_APPLIED',
      'ALREADY_APPLIED',
    ]);

    // Mutated payload with same client_mutation_id returns REJECTED / IDEMPOTENCY_PAYLOAD_MISMATCH
    const tamperedEnvelope = {
      ...envelope,
      envelope_id: '01941f00-0000-7000-8000-000000001530',
      batch: [
        {
          ...envelope.batch[0]!,
          payload: { tampered: true },
        },
      ],
    };
    const tamperRes = await h.asUser(USERS.eStd, (db) =>
      db.query<{ res: { results: Array<{ status: string; reject_code: string }> } }>(
        'SELECT public.rpc_v1_sync_field_mutations($1::jsonb) AS res',
        [JSON.stringify(tamperedEnvelope)],
      ),
    );
    expect(tamperRes.rows[0]?.res.results[0]?.status).toBe('REJECTED');
    expect(tamperRes.rows[0]?.res.results[0]?.reject_code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');
  });
});
