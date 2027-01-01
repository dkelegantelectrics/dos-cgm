#!/usr/bin/env python3
"""
DOS:CGM Stage 0.3 — Canonical Markdown DDL, ENUM, FK & Glossary Consistency Gate.
Scans docs/architecture/00..05_*.md sql blocks to verify single-home CREATE TYPE /
CREATE TABLE declarations, cross-check foreign keys, and enforce shared stage/role/signal enums.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCH_DIR = ROOT / "docs" / "architecture"

DOC_FILES = [
    ARCH_DIR / "00_MASTER_CONTEXT.md",
    ARCH_DIR / "01_ENGINEERING_AND_QUOTING.md",
    ARCH_DIR / "02_FIELD_EXECUTION_PWA.md",
    ARCH_DIR / "03_MOTIVATION_AND_7POCKETS_LEDGER.md",
    ARCH_DIR / "04_PROCUREMENT_AND_ACCOUNTING.md",
    ARCH_DIR / "05_HR_AND_ASSETS.md",
]
GLOSSARY_FILE = ARCH_DIR / "00_GLOSSARY_CODE_KEYS.md"

SQL_FENCE_RE = re.compile(r"```sql\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)
CREATE_TYPE_RE = re.compile(
    r"CREATE\s+TYPE\s+(?:public\.)?([a-z0-9_]+)\s+AS\s+ENUM\s*\((.*?)\)\s*;",
    re.DOTALL | re.IGNORECASE,
)
CREATE_TABLE_RE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z0-9_]+)\s*\((.*?)\)\s*;",
    re.DOTALL | re.IGNORECASE,
)
REFERENCES_RE = re.compile(
    r"REFERENCES\s+(?:public\.)?([a-z0-9_]+)\s*\(\s*([a-z0-9_,\s]+)\s*\)",
    re.IGNORECASE,
)
BANNED_STAGE_TYPES = {"stage_code", "work_category"}


def extract_sql_blocks(md_text: str) -> str:
    return "\n\n".join(SQL_FENCE_RE.findall(md_text))


def main() -> int:
    errors: list[str] = []
    types_seen: dict[str, tuple[str, list[str]]] = {}
    tables_seen: dict[str, str] = {}
    fks: list[tuple[str, str, str, list[str]]] = []

    for doc in DOC_FILES:
        if not doc.exists():
            errors.append(f"Missing canonical architecture file: {doc.name}")
            continue
        sql = extract_sql_blocks(doc.read_text(encoding="utf-8"))

        for m in CREATE_TYPE_RE.finditer(sql):
            tname = m.group(1).lower()
            vals = re.findall(r"'([^']+)'", m.group(2))
            if tname in BANNED_STAGE_TYPES:
                errors.append(
                    f"[{doc.name}] Non-canonical stage/category ENUM '{tname}' declared; use shared 'installation_stage'."
                )
            if tname == "approval_status" and "SYSTEM" in vals:
                errors.append(
                    f"[{doc.name}] approval_status contains forbidden value 'SYSTEM' (violates Human-in-the-Loop [INV-06])."
                )
            if tname in types_seen:
                prev_doc, prev_vals = types_seen[tname]
                errors.append(
                    f"Duplicate CREATE TYPE '{tname}' in {doc.name} (already declared in {prev_doc}: {prev_vals} vs {vals})."
                )
            else:
                types_seen[tname] = (doc.name, vals)

        for m in CREATE_TABLE_RE.finditer(sql):
            tbl = m.group(1).lower()
            body = m.group(2)
            if tbl in tables_seen:
                errors.append(
                    f"Duplicate CREATE TABLE '{tbl}' in {doc.name} (already declared in {tables_seen[tbl]})."
                )
            else:
                tables_seen[tbl] = doc.name

            for fk in REFERENCES_RE.finditer(body):
                target_tbl = fk.group(1).lower()
                cols = [c.strip().lower() for c in fk.group(2).split(",") if c.strip()]
                fks.append((doc.name, tbl, target_tbl, cols))

    for required_tbl in [
        "floor_calibrations",
        "task_handover_pacts",
        "project_friction_events",
        "claim_candidates",
        "shadow_run_observations",
        "roughin_basket_benchmarks",
        "quote_version_overrides",
        "quote_version_cost_overrides",
        "catalog_price_audit_log",
    ]:
        if required_tbl not in tables_seen:
            errors.append(f"Missing CREATE TABLE '{required_tbl}' in canonical architecture DDL.")

    if len(tables_seen) != 122:
        errors.append(f"Expected 122 unique CREATE TABLE across 00..05, got {len(tables_seen)}.")
    if len(types_seen) != 104:
        errors.append(f"Expected 104 unique CREATE TYPE across 00..05, got {len(types_seen)}.")

    for required_type in [
        "norm_maturity_status",
        "employee_trust_level",
        "project_stand_down_status",
    ]:
        if required_type not in types_seen:
            errors.append(f"Missing shared CREATE TYPE '{required_type}' in 00_MASTER_CONTEXT §4.3.")

    for doc_name, src_tbl, target_tbl, cols in fks:
        if target_tbl not in tables_seen and target_tbl not in {"users"}:
            errors.append(
                f"[{doc_name}] Broken FK in '{src_tbl}' -> references unknown table '{target_tbl}({','.join(cols)})'."
            )

    if not GLOSSARY_FILE.exists():
        errors.append("Missing 00_GLOSSARY_CODE_KEYS.md")
    else:
        g_txt = GLOSSARY_FILE.read_text(encoding="utf-8")
        for required_key in [
            "STAGE_1_BOXES",
            "STAGE_6_TESTING_EAC",
            "ABANDONED_IN_PLACE",
            "ENCLOSURE_DIN_CLAIM",
            "RETAINED_DEAD_ISOLATED",
            "PURGED_UNPULLED",
            "CONTRACT_VOID",
            "SIGNING_LOCKED",
            "P0",
            "P1",
            "P2",
            "P3",
            "P4",
            "P5",
            "signal_severity",
            "HARD_BLOCK",
            "DECISION_SIGNAL",
            "SILENT_LEDGER_TAG",
            "ESCROW_RELEASE",
            "PROJECT_BASE_SUBSIDY_ALERT",
            "MONTHLY_BASE_TOPUP_SIGNAL",
            "NEGATIVE_LINE_CONTRIBUTION",
            "RULES_PARAMETER_MISSING",
            "eop_settlement_status",
            "prior_base_topup_offset_cents",
            "verification_cutoff_at",
            "STAND_DOWN_ACTIVE",
            "OFFLINE_SYNC_STALE",
            "SHADOW_RUN",
            "LIVE_VALIDATED",
            "HIGH_TRUST_BENCHMARK",
            "SHADOW_RUN_TRUST_REQUIRED",
            "PRE_COVER_CONTINUITY_IR",
            "PRE_COVER_CONDUIT_ROPE_AND_CAPS",
            "draw_rope_left_in_place",
            "TRUST_FAST_TRACK",
            "INCOMING_INSPECTION_WINDOW",
            "BYOD_PERSONAL_PWA",
            "BORROWED_DEVICE_SESSION",
            "BENCH_DRAWING_VIEWER",
            "pending_photo_context",
            "CAPTURE_FRESH_VERIFIED",
            "LATE_GALLERY_UPLOAD",
            "CLAIM_CANDIDATE",
            "WARRANTY_DLP",
            "ROUGHIN_BASKET_DRIFT_ALERT",
            "quote_version_overrides",
            "quote_version_cost_overrides",
            "catalog_price_audit_log",
            "NEW_SKU",
            "PROMOTE_MANUAL_LINE",
            "MASTER_UPDATE_FROM_QUOTE",
            "DIRECT_CATALOG_EDIT",
            "STANDARD_CONTRIBUTION",
        ]:
            if required_key not in g_txt:
                errors.append(f"[00_GLOSSARY_CODE_KEYS.md] Missing canonical key '{required_key}'.")

    print(
        f"Scanned {len(DOC_FILES)} architecture docs: "
        f"{len(tables_seen)} unique CREATE TABLE, "
        f"{len(types_seen)} unique CREATE TYPE, "
        f"{len(fks)} REFERENCES checked."
    )

    if errors:
        print(f"[DOC-SCHEMA FAIL] {len(errors)} error(s) found:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    print("Doc-Schema-Consistency = 0 errors")
    return 0


if __name__ == "__main__":
    sys.exit(main())
