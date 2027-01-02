#!/usr/bin/env python3
"""
DOS:CGM Stage 1D-P5 (RT-S1-032b) — 1:1 Canonical Architecture Doc <-> 0001_initial_schema.sql Consistency Gate.

Verifies single-home DDL across docs/architecture/00..05_*.md AND 1:1 parity against
supabase/migrations/0001_initial_schema.sql:
  1. Tables (122): set(doc_tables) == set(sql_tables) == set(ownership_registry_in_00),
     plus single-home node ownership (00 §4.2 -> 01..05).
  2. ENUMs (104): set(doc_enums) == set(sql_enums) AND exact ordered literal lists
     doc_enum_values[t] == sql_enum_values[t].
  3. Table columns & CREATE TABLE constraints: for every one of the 122 tables,
     column name sets, normalized column definitions (types, NOT NULL, DEFAULT, inline CHECK),
     and normalized table-level constraints (CHECK, UNIQUE, PRIMARY KEY, FOREIGN KEY)
     match 1:1 between canonical doc DDL (01..05) and 0001_initial_schema.sql.
  4. Foreign keys (REFERENCES): every REFERENCES target in 01..05 and 0001_initial_schema.sql
     exists among the 122 canonical tables, obeys the cross-node boundary of 00 §4.1
     (cross-node FKs allowed strictly to organizations, employees, projects, rules_versions),
     and matches referenced target table + column sets 1:1 between docs and SQL.
  5. Views (32) & production cleanliness (no CREATE FUNCTION auth.* in canonical DDL).
  6. Canonical glossary code_keys in 00_GLOSSARY_CODE_KEYS.md.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCH_DIR = ROOT / "docs" / "architecture"
MIGRATION_FILE = ROOT / "supabase" / "migrations" / "0001_initial_schema.sql"

DOC_FILES = [
    ARCH_DIR / "00_MASTER_CONTEXT.md",
    ARCH_DIR / "01_ENGINEERING_AND_QUOTING.md",
    ARCH_DIR / "02_FIELD_EXECUTION_PWA.md",
    ARCH_DIR / "03_MOTIVATION_AND_7POCKETS_LEDGER.md",
    ARCH_DIR / "04_PROCUREMENT_AND_ACCOUNTING.md",
    ARCH_DIR / "05_HR_AND_ASSETS.md",
]
MASTER_FILE = ARCH_DIR / "00_MASTER_CONTEXT.md"
GLOSSARY_FILE = ARCH_DIR / "00_GLOSSARY_CODE_KEYS.md"

OWNER_TO_DOC = {
    "Node 1": "01_ENGINEERING_AND_QUOTING.md",
    "Node 2": "02_FIELD_EXECUTION_PWA.md",
    "Node 3": "03_MOTIVATION_AND_7POCKETS_LEDGER.md",
    "Node 4": "04_PROCUREMENT_AND_ACCOUNTING.md",
    "Node 5": "05_HR_AND_ASSETS.md",
}
ALLOWED_CROSS_NODE_FK_TARGETS = frozenset(
    {"organizations", "employees", "projects", "rules_versions"}
)
BANNED_STAGE_TYPES = frozenset({"stage_code", "work_category"})

SQL_FENCE_RE = re.compile(r"```sql\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)
CREATE_TYPE_RE = re.compile(
    r"\bCREATE\s+TYPE\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s+AS\s+ENUM\s*\(([\s\S]*?)\)\s*;",
    re.IGNORECASE,
)
CREATE_TABLE_HEADER_RE = re.compile(
    r"\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s*\(",
    re.IGNORECASE,
)
CREATE_VIEW_RE = re.compile(
    r"\bCREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\b",
    re.IGNORECASE,
)
AUTH_FUNCTION_RE = re.compile(
    r"\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+auth\.([a-z0-9_]+)\b",
    re.IGNORECASE,
)
ALTER_ADD_COLUMN_RE = re.compile(
    r"\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s+"
    r"ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?\"?([a-z0-9_]+)\"?\s+([^;]+);",
    re.IGNORECASE,
)
ALTER_ADD_FK_RE = re.compile(
    r"\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s+"
    r"ADD\s+(?:CONSTRAINT\s+[a-z0-9_\"']+\s+)?FOREIGN\s+KEY\s*\([^)]+\)\s*"
    r"REFERENCES\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s*\(\s*([a-z0-9_,\s\"]+)\s*\)",
    re.IGNORECASE,
)
REFERENCES_RE = re.compile(
    r"\bREFERENCES\s+(?:([a-z0-9_]+)\.)?([a-z0-9_]+)\s*\(\s*([a-z0-9_,\s\"]+)\s*\)",
    re.IGNORECASE,
)
TABLE_CONSTRAINT_ENTRY_RE = re.compile(
    r"^(?:"
    r"constraint\s+[a-z0-9_\"]+\s+(?:check|unique|primary\s+key|foreign\s+key|exclude)\b"
    r"|(?:check|unique|exclude)\s*\("
    r"|primary\s+key\s*\("
    r"|foreign\s+key\s*\("
    r"|like\s+[a-z0-9_.\"]+"
    r")",
    re.IGNORECASE,
)
COL_DEF_RE = re.compile(r"^\"?([a-z0-9_]+)\"?\s+([\s\S]+)$", re.IGNORECASE)
DOLLAR_TAG_RE = re.compile(r"^\$[A-Za-z0-9_]*\$")


def extract_sql_blocks(md_text: str) -> str:
    return "\n\n".join(SQL_FENCE_RE.findall(md_text))


def normalize_sql_fragment(fragment: str) -> str:
    s = " ".join(fragment.strip().split()).lower()
    s = re.sub(r"\bpublic\.", "", s)
    s = re.sub(r"\s*\(\s*", "(", s)
    s = re.sub(r"\s*\)\s*", ")", s)
    s = re.sub(r"\s*,\s*", ", ", s)
    return s.strip()


def strip_sql_comments(source: str) -> str:
    """Strip -- and nested /* ... */ comments while preserving strings and $tag$ blocks."""
    out: list[str] = []
    i = 0
    n = len(source)
    state = "CODE"
    dollar_tag = ""
    block_depth = 0

    while i < n:
        ch = source[i]
        nxt = source[i + 1] if i + 1 < n else ""

        if state == "CODE":
            if ch == "-" and nxt == "-":
                out.append("  ")
                i += 2
                state = "LINE"
            elif ch == "/" and nxt == "*":
                out.append("  ")
                i += 2
                block_depth = 1
                state = "BLOCK"
            elif ch == "'":
                out.append(ch)
                i += 1
                state = "SQ"
            elif ch == '"':
                out.append(ch)
                i += 1
                state = "DQ"
            elif ch == "$":
                m = DOLLAR_TAG_RE.match(source[i:])
                if m:
                    dollar_tag = m.group(0)
                    out.append(dollar_tag)
                    i += len(dollar_tag)
                    state = "DOLLAR"
                else:
                    out.append(ch)
                    i += 1
            else:
                out.append(ch)
                i += 1
        elif state == "LINE":
            if ch == "\n":
                out.append("\n")
                state = "CODE"
            else:
                out.append(" ")
            i += 1
        elif state == "BLOCK":
            if ch == "/" and nxt == "*":
                out.append("  ")
                i += 2
                block_depth += 1
            elif ch == "*" and nxt == "/":
                out.append("  ")
                i += 2
                block_depth -= 1
                if block_depth == 0:
                    state = "CODE"
            else:
                out.append("\n" if ch == "\n" else " ")
                i += 1
        elif state == "SQ":
            out.append(ch)
            if ch == "'" and nxt == "'":
                out.append(nxt)
                i += 2
            elif ch == "'":
                i += 1
                state = "CODE"
            else:
                i += 1
        elif state == "DQ":
            out.append(ch)
            if ch == '"' and nxt == '"':
                out.append(nxt)
                i += 2
            elif ch == '"':
                i += 1
                state = "CODE"
            else:
                i += 1
        elif state == "DOLLAR":
            if source.startswith(dollar_tag, i):
                out.append(dollar_tag)
                i += len(dollar_tag)
                state = "CODE"
            else:
                out.append(ch)
                i += 1

    return "".join(out)


def split_top_level_commas(body: str) -> list[str]:
    parts: list[str] = []
    depth = 0
    start = 0
    in_sq = False
    in_dq = False
    i = 0
    n = len(body)

    while i < n:
        ch = body[i]
        nxt = body[i + 1] if i + 1 < n else ""
        if in_sq:
            if ch == "'" and nxt == "'":
                i += 2
                continue
            if ch == "'":
                in_sq = False
            i += 1
            continue
        if in_dq:
            if ch == '"' and nxt == '"':
                i += 2
                continue
            if ch == '"':
                in_dq = False
            i += 1
            continue
        if ch == "'":
            in_sq = True
        elif ch == '"':
            in_dq = True
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == "," and depth == 0:
            parts.append(body[start:i])
            start = i + 1
        i += 1

    parts.append(body[start:])
    return parts


class ParsedTable:
    def __init__(self, cols: dict[str, str], constraints: list[str]) -> None:
        self.cols = cols
        self.constraints = constraints


def parse_sql_ddl(
    raw_sql: str, source_label: str, errors: list[str]
) -> tuple[
    dict[str, list[str]],
    dict[str, ParsedTable],
    list[tuple[str, str, str, str, tuple[str, ...]]],
    set[str],
]:
    """
    Parse cleaned SQL and return:
      - enums: {enum_name -> [ordered_values]}
      - tables: {table_name -> ParsedTable(cols, constraints)}
      - fks: [(source_label, src_table, target_schema, target_table, (target_cols,...))]
      - views: {schema.view_name}
    """
    clean = strip_sql_comments(raw_sql)
    enums: dict[str, list[str]] = {}
    tables: dict[str, ParsedTable] = {}
    fks: list[tuple[str, str, str, str, tuple[str, ...]]] = []
    views: set[str] = set()

    for afn in AUTH_FUNCTION_RE.finditer(clean):
        errors.append(
            f"[{source_label}] Forbidden CREATE FUNCTION auth.{afn.group(1).lower()} "
            f"(auth.* functions belong strictly to test shim 0000_pglite_auth_shim.sql)."
        )

    for vm in CREATE_VIEW_RE.finditer(clean):
        v_schema = (vm.group(1) or "public").lower()
        v_name = vm.group(2).lower()
        views.add(f"{v_schema}.{v_name}")

    for m in CREATE_TYPE_RE.finditer(clean):
        schema = (m.group(1) or "public").lower()
        tname = m.group(2).lower()
        key = tname if schema == "public" else f"{schema}.{tname}"
        vals = re.findall(r"'((?:''|[^'])*)'", m.group(3))
        vals = [v.replace("''", "'") for v in vals]
        if key in BANNED_STAGE_TYPES:
            errors.append(
                f"[{source_label}] Non-canonical stage/category ENUM '{key}' declared; use shared 'installation_stage'."
            )
        if key == "approval_status" and "SYSTEM" in vals:
            errors.append(
                f"[{source_label}] approval_status contains forbidden value 'SYSTEM' (violates Human-in-the-Loop [INV-06])."
            )
        if key in enums:
            errors.append(f"[{source_label}] Duplicate CREATE TYPE '{key}'.")
        else:
            enums[key] = vals

    for m in CREATE_TABLE_HEADER_RE.finditer(clean):
        schema = (m.group(1) or "public").lower()
        raw_name = m.group(2).lower()
        tbl_key = raw_name if schema == "public" else f"{schema}.{raw_name}"

        idx = m.end()
        depth = 1
        in_sq = False
        in_dq = False
        n = len(clean)
        while idx < n and depth > 0:
            ch = clean[idx]
            nxt = clean[idx + 1] if idx + 1 < n else ""
            if in_sq:
                if ch == "'" and nxt == "'":
                    idx += 2
                    continue
                if ch == "'":
                    in_sq = False
                idx += 1
                continue
            if in_dq:
                if ch == '"' and nxt == '"':
                    idx += 2
                    continue
                if ch == '"':
                    in_dq = False
                idx += 1
                continue
            if ch == "'":
                in_sq = True
            elif ch == '"':
                in_dq = True
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            idx += 1

        if depth != 0:
            errors.append(
                f"[{source_label}] Unbalanced parentheses in CREATE TABLE '{tbl_key}'."
            )
            continue

        body = clean[m.end() : idx - 1]
        if tbl_key in tables:
            errors.append(f"[{source_label}] Duplicate CREATE TABLE '{tbl_key}'.")
            continue

        cols: dict[str, str] = {}
        constraints: list[str] = []
        for raw_entry in split_top_level_commas(body):
            entry = raw_entry.strip()
            if not entry:
                continue
            if TABLE_CONSTRAINT_ENTRY_RE.match(entry):
                constraints.append(normalize_sql_fragment(entry))
                continue
            cm = COL_DEF_RE.match(entry)
            if cm:
                col_name = cm.group(1).lower()
                col_spec = normalize_sql_fragment(cm.group(2))
                if col_name in cols:
                    errors.append(
                        f"[{source_label}] Duplicate column '{tbl_key}.{col_name}'."
                    )
                cols[col_name] = col_spec

        tables[tbl_key] = ParsedTable(cols=cols, constraints=sorted(constraints))

        for fk in REFERENCES_RE.finditer(body):
            t_schema = (fk.group(1) or "public").lower()
            t_tbl = fk.group(2).lower()
            t_cols = tuple(
                c.strip().strip('"').lower()
                for c in fk.group(3).split(",")
                if c.strip()
            )
            fks.append((source_label, tbl_key, t_schema, t_tbl, t_cols))

    for am in ALTER_ADD_COLUMN_RE.finditer(clean):
        schema = (am.group(1) or "public").lower()
        raw_name = am.group(2).lower()
        tbl_key = raw_name if schema == "public" else f"{schema}.{raw_name}"
        col_name = am.group(3).lower()
        col_spec = normalize_sql_fragment(am.group(4))
        if tbl_key in tables:
            tables[tbl_key].cols[col_name] = col_spec

    for afk in ALTER_ADD_FK_RE.finditer(clean):
        s_schema = (afk.group(1) or "public").lower()
        s_tbl = afk.group(2).lower()
        src_key = s_tbl if s_schema == "public" else f"{s_schema}.{s_tbl}"
        t_schema = (afk.group(3) or "public").lower()
        t_tbl = afk.group(4).lower()
        t_cols = tuple(
            c.strip().strip('"').lower()
            for c in afk.group(5).split(",")
            if c.strip()
        )
        fks.append((source_label, src_key, t_schema, t_tbl, t_cols))

    return enums, tables, fks, views


def parse_ownership_registry(master_text: str, errors: list[str]) -> dict[str, str]:
    """Extract {table_name -> 'Node 1'..'Node 5'} from 00_MASTER_CONTEXT.md §4.2."""
    sec_match = re.search(
        r"###\s+4\.2\.[^\n]*\n([\s\S]*?)(?=\n###\s+4\.3\.|\n##\s+5\.)",
        master_text,
    )
    if not sec_match:
        errors.append(
            "[00_MASTER_CONTEXT.md] Could not locate §4.2 Table Ownership Registry."
        )
        return {}

    table_owner: dict[str, str] = {}
    for line in sec_match.group(1).splitlines():
        line_s = line.strip()
        if not line_s.startswith("|"):
            continue
        cells = [c.strip() for c in line_s.strip("|").split("|")]
        if len(cells) < 2:
            continue
        owner_cell, tables_cell = cells[0], cells[1]
        node_match = re.search(r"`(Node\s+[1-5])`", owner_cell)
        if not node_match:
            continue
        owner = re.sub(r"\s+", " ", node_match.group(1))
        for tbl in re.findall(r"`([a-z0-9_]+)`", tables_cell):
            t = tbl.lower()
            if t in table_owner:
                errors.append(
                    f"[00_MASTER_CONTEXT.md §4.2] Duplicate table '{t}' in ownership registry "
                    f"({table_owner[t]} and {owner})."
                )
            else:
                table_owner[t] = owner

    if len(table_owner) != 122:
        errors.append(
            f"[00_MASTER_CONTEXT.md §4.2] Expected 122 tables in ownership registry, got {len(table_owner)}."
        )
    return table_owner


def validate_fks(
    fks: list[tuple[str, str, str, str, tuple[str, ...]]],
    known_tables: set[str],
    table_owner: dict[str, str],
    errors: list[str],
) -> dict[str, set[tuple[str, tuple[str, ...]]]]:
    """Validate FK target existence & 00 §4.1 cross-node rules; group by src_table."""
    by_src: dict[str, set[tuple[str, tuple[str, ...]]]] = {t: set() for t in known_tables}

    for source_label, src_tbl, t_schema, t_tbl, t_cols in fks:
        if t_schema == "auth" and t_tbl == "users":
            if table_owner.get(src_tbl) != "Node 5":
                errors.append(
                    f"[{source_label}] Forbidden reference to auth.users from non-Node-5 table '{src_tbl}'."
                )
            by_src.setdefault(src_tbl, set()).add((f"auth.{t_tbl}", t_cols))
            continue

        target_key = t_tbl if t_schema == "public" else f"{t_schema}.{t_tbl}"
        if target_key not in known_tables:
            errors.append(
                f"[{source_label}] Broken FK in '{src_tbl}' -> references unknown table "
                f"'{target_key}({','.join(t_cols)})'."
            )
            continue

        by_src.setdefault(src_tbl, set()).add((target_key, t_cols))

        src_owner = table_owner.get(src_tbl)
        dst_owner = table_owner.get(target_key)
        if (
            src_owner
            and dst_owner
            and src_owner != dst_owner
            and target_key not in ALLOWED_CROSS_NODE_FK_TARGETS
        ):
            errors.append(
                f"[{source_label}] Cross-node FK boundary violation (00 §4.1): "
                f"'{src_tbl}' ({src_owner}) -> '{target_key}' ({dst_owner}); "
                f"cross-node FKs allowed strictly to {sorted(ALLOWED_CROSS_NODE_FK_TARGETS)}."
            )

    return by_src


def main() -> int:
    errors: list[str] = []

    if not MIGRATION_FILE.exists():
        print(
            f"[DOC-SCHEMA FAIL] Missing migration file: {MIGRATION_FILE}",
            file=sys.stderr,
        )
        return 1

    if not MASTER_FILE.exists():
        print(
            f"[DOC-SCHEMA FAIL] Missing master context file: {MASTER_FILE}",
            file=sys.stderr,
        )
        return 1

    table_owner = parse_ownership_registry(
        MASTER_FILE.read_text(encoding="utf-8"), errors
    )

    doc_enums: dict[str, tuple[str, list[str]]] = {}
    doc_tables: dict[str, tuple[str, ParsedTable]] = {}
    doc_fks: list[tuple[str, str, str, str, tuple[str, ...]]] = []
    doc_views: set[str] = set()

    for doc in DOC_FILES:
        if not doc.exists():
            errors.append(f"Missing canonical architecture file: {doc.name}")
            continue
        sql_blocks = extract_sql_blocks(doc.read_text(encoding="utf-8"))
        enums_i, tables_i, fks_i, views_i = parse_sql_ddl(sql_blocks, doc.name, errors)
        doc_views.update(views_i)

        for tname, vals in enums_i.items():
            if tname in doc_enums:
                prev_doc, prev_vals = doc_enums[tname]
                errors.append(
                    f"Duplicate CREATE TYPE '{tname}' in {doc.name} "
                    f"(already declared in {prev_doc}: {prev_vals} vs {vals})."
                )
            else:
                doc_enums[tname] = (doc.name, vals)

        for tbl, parsed_tbl in tables_i.items():
            if tbl in doc_tables:
                prev_doc, _ = doc_tables[tbl]
                errors.append(
                    f"Duplicate CREATE TABLE '{tbl}' in {doc.name} "
                    f"(already declared in {prev_doc})."
                )
            else:
                doc_tables[tbl] = (doc.name, parsed_tbl)
                expected_owner = table_owner.get(tbl)
                if expected_owner:
                    expected_doc = OWNER_TO_DOC[expected_owner]
                    if doc.name != expected_doc:
                        errors.append(
                            f"Single-Home DDL violation: table '{tbl}' belongs to {expected_owner} "
                            f"(expected {expected_doc}), found in {doc.name}."
                        )

        doc_fks.extend(fks_i)

    sql_enums, sql_tables, sql_fks, sql_views = parse_sql_ddl(
        MIGRATION_FILE.read_text(encoding="utf-8"),
        "0001_initial_schema.sql",
        errors,
    )

    # 1. Exact 122-table set parity: docs <-> 0001 <-> 00 §4.2 ownership registry
    doc_table_set = set(doc_tables.keys())
    sql_table_set = set(sql_tables.keys())
    reg_table_set = set(table_owner.keys())

    if len(doc_table_set) != 122:
        errors.append(
            f"Expected 122 unique CREATE TABLE across 00..05, got {len(doc_table_set)}."
        )
    if len(sql_table_set) != 122:
        errors.append(
            f"Expected 122 unique CREATE TABLE in 0001_initial_schema.sql, got {len(sql_table_set)}."
        )

    if doc_table_set != sql_table_set:
        only_docs = sorted(doc_table_set - sql_table_set)
        only_sql = sorted(sql_table_set - doc_table_set)
        if only_docs:
            errors.append(
                f"Tables in docs (00..05) but missing from 0001_initial_schema.sql: {only_docs}"
            )
        if only_sql:
            errors.append(
                f"Tables in 0001_initial_schema.sql but missing from docs (00..05): {only_sql}"
            )

    if reg_table_set and reg_table_set != sql_table_set:
        only_reg = sorted(reg_table_set - sql_table_set)
        only_sql = sorted(sql_table_set - reg_table_set)
        if only_reg:
            errors.append(
                f"Tables in 00 §4.2 registry but missing from 0001_initial_schema.sql: {only_reg}"
            )
        if only_sql:
            errors.append(
                f"Tables in 0001_initial_schema.sql but missing from 00 §4.2 registry: {only_sql}"
            )

    # 2. Exact 104-ENUM set & ordered literal values parity: docs <-> 0001
    doc_enum_set = set(doc_enums.keys())
    sql_enum_set = set(sql_enums.keys())

    if len(doc_enum_set) != 104:
        errors.append(
            f"Expected 104 unique CREATE TYPE across 00..05, got {len(doc_enum_set)}."
        )
    if len(sql_enum_set) != 104:
        errors.append(
            f"Expected 104 unique CREATE TYPE in 0001_initial_schema.sql, got {len(sql_enum_set)}."
        )

    if doc_enum_set != sql_enum_set:
        only_doc_e = sorted(doc_enum_set - sql_enum_set)
        only_sql_e = sorted(sql_enum_set - doc_enum_set)
        if only_doc_e:
            errors.append(
                f"ENUMs in docs (00..05) but missing from 0001_initial_schema.sql: {only_doc_e}"
            )
        if only_sql_e:
            errors.append(
                f"ENUMs in 0001_initial_schema.sql but missing from docs (00..05): {only_sql_e}"
            )

    for ename in sorted(doc_enum_set & sql_enum_set):
        d_file, d_vals = doc_enums[ename]
        s_vals = sql_enums[ename]
        if d_vals != s_vals:
            errors.append(
                f"ENUM literal mismatch for '{ename}' ({d_file} vs 0001_initial_schema.sql): "
                f"doc={d_vals} vs sql={s_vals}"
            )

    for required_type in (
        "norm_maturity_status",
        "employee_trust_level",
        "project_stand_down_status",
    ):
        if required_type not in doc_enums:
            errors.append(
                f"Missing shared CREATE TYPE '{required_type}' in 00_MASTER_CONTEXT §4.3."
            )

    # 3. 1:1 Column set, column definitions & table-level constraints parity for every table
    for tbl in sorted(doc_table_set & sql_table_set):
        d_file, d_tbl = doc_tables[tbl]
        s_tbl = sql_tables[tbl]
        d_col_names = set(d_tbl.cols.keys())
        s_col_names = set(s_tbl.cols.keys())
        if d_col_names != s_col_names:
            missing_in_doc = sorted(s_col_names - d_col_names)
            extra_in_doc = sorted(d_col_names - s_col_names)
            parts: list[str] = []
            if missing_in_doc:
                parts.append(f"missing_in_doc={missing_in_doc}")
            if extra_in_doc:
                parts.append(f"extra_in_doc={extra_in_doc}")
            errors.append(
                f"Column set mismatch on table '{tbl}' ({d_file} vs 0001_initial_schema.sql): "
                + ", ".join(parts)
            )
        for col in sorted(d_col_names & s_col_names):
            if d_tbl.cols[col] != s_tbl.cols[col]:
                errors.append(
                    f"Column definition mismatch on '{tbl}.{col}' ({d_file} vs 0001_initial_schema.sql): "
                    f"doc='{d_tbl.cols[col]}' vs sql='{s_tbl.cols[col]}'"
                )
        if d_tbl.constraints != s_tbl.constraints:
            missing_c = sorted(set(s_tbl.constraints) - set(d_tbl.constraints))
            extra_c = sorted(set(d_tbl.constraints) - set(s_tbl.constraints))
            parts = []
            if missing_c:
                parts.append(f"missing_in_doc={missing_c}")
            if extra_c:
                parts.append(f"extra_in_doc={extra_c}")
            errors.append(
                f"Table constraint mismatch on '{tbl}' ({d_file} vs 0001_initial_schema.sql): "
                + ", ".join(parts)
            )

    # 4. Foreign-key target validation, 00 §4.1 cross-node boundary & 1:1 FK parity
    doc_fks_by_src = validate_fks(doc_fks, doc_table_set, table_owner, errors)
    sql_fks_by_src = validate_fks(sql_fks, sql_table_set, table_owner, errors)

    for tbl in sorted(doc_table_set & sql_table_set):
        d_file, _ = doc_tables[tbl]
        d_targets = doc_fks_by_src.get(tbl, set())
        s_targets = sql_fks_by_src.get(tbl, set())
        if d_targets != s_targets:
            missing_fk_in_doc = sorted(
                f"{t}({','.join(c)})" for t, c in (s_targets - d_targets)
            )
            extra_fk_in_doc = sorted(
                f"{t}({','.join(c)})" for t, c in (d_targets - s_targets)
            )
            parts = []
            if missing_fk_in_doc:
                parts.append(f"missing_in_doc={missing_fk_in_doc}")
            if extra_fk_in_doc:
                parts.append(f"extra_in_doc={extra_fk_in_doc}")
            errors.append(
                f"FK REFERENCES mismatch on table '{tbl}' ({d_file} vs 0001_initial_schema.sql): "
                + ", ".join(parts)
            )

    # 5. Views parity (32 views)
    if doc_views != sql_views:
        only_doc_v = sorted(doc_views - sql_views)
        only_sql_v = sorted(sql_views - doc_views)
        if only_doc_v:
            errors.append(
                f"Views in docs (00..05) but missing from 0001_initial_schema.sql: {only_doc_v}"
            )
        if only_sql_v:
            errors.append(
                f"Views in 0001_initial_schema.sql but missing from docs (00..05): {only_sql_v}"
            )

    # 6. Canonical glossary code_keys check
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
            "solver_thresholds",
            "billing_milestones_bps",
            "negative_contribution_override",
            "MANAGEMENT_FIXED",
        ]:
            if required_key not in g_txt:
                errors.append(
                    f"[00_GLOSSARY_CODE_KEYS.md] Missing canonical key '{required_key}'."
                )

    total_sql_cols = sum(len(t.cols) for t in sql_tables.values())
    print(
        f"1:1 Doc <-> 0001_initial_schema.sql check: "
        f"docs=({len(doc_table_set)} tables, {len(doc_enum_set)} ENUMs, {len(doc_views)} views, {len(doc_fks)} REFERENCES) vs "
        f"sql=({len(sql_table_set)} tables, {len(sql_enum_set)} ENUMs, {total_sql_cols} columns, {len(sql_views)} views, {len(sql_fks)} REFERENCES)."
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
