#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

python3 - "${ROOT_DIR}" << 'PY'
import json
import os
import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1]).resolve()
master_txt = (root / "docs" / "architecture" / "00_MASTER_CONTEXT.md").read_text(encoding="utf-8")
cfg = json.loads((root / "scripts" / "arch-lint.config.json").read_text(encoding="utf-8"))

defined_invs = set(re.findall(r"\[(INV-[0-9]{2})\]", master_txt))
defined_ctrs = set(re.findall(r"\[(CTR-[0-9]{2})\]", master_txt))

errors: list[str] = []

scan_roots: list[tuple[pathlib.Path, pathlib.Path]] = [
    (root, root / "supabase"),
    (root, root / "packages"),
    (root, root / "apps"),
]
extra_dir = os.environ.get("ARCH_LINT_EXTRA_DIR", "").strip()
if extra_dir:
    extra_path = pathlib.Path(extra_dir).resolve()
    if extra_path.exists():
        scan_roots.append((extra_path, extra_path))

scan_files: list[tuple[pathlib.Path, pathlib.Path]] = []
for logical_root, base in scan_roots:
    if base.exists():
        for ext in ("*.sql", "*.ts", "*.tsx"):
            for p in base.rglob(ext):
                if (
                    "node_modules" not in p.parts
                    and "dist" not in p.parts
                    and "dist-test" not in p.parts
                    and ".local" not in p.parts
                ):
                    scan_files.append((logical_root, p))

scan_files.sort(key=lambda pair: pair[1].as_posix())


def strip_ts_comments(src: str) -> str:
    out: list[str] = []
    i = 0
    n = len(src)
    state = "CODE"
    tmpl_stack: list[int] = []
    brace_depth = 0
    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if state == "CODE":
            if ch == "/" and nxt == "/":
                out.append("  ")
                i += 2
                state = "LINE_COMMENT"
            elif ch == "/" and nxt == "*":
                out.append("  ")
                i += 2
                state = "BLOCK_COMMENT"
            elif ch == "'":
                out.append(ch)
                i += 1
                state = "SQ"
            elif ch == '"':
                out.append(ch)
                i += 1
                state = "DQ"
            elif ch == "`":
                out.append(ch)
                i += 1
                state = "TMPL"
            elif ch == "{" and tmpl_stack:
                brace_depth += 1
                out.append(ch)
                i += 1
            elif ch == "}" and tmpl_stack and brace_depth == tmpl_stack[-1]:
                tmpl_stack.pop()
                out.append(ch)
                i += 1
                state = "TMPL"
            elif ch == "}" and tmpl_stack:
                brace_depth -= 1
                out.append(ch)
                i += 1
            else:
                out.append(ch)
                i += 1
        elif state == "LINE_COMMENT":
            if ch == "\n":
                out.append("\n")
                state = "CODE"
            else:
                out.append(" ")
            i += 1
        elif state == "BLOCK_COMMENT":
            if ch == "*" and nxt == "/":
                out.append("  ")
                i += 2
                state = "CODE"
            else:
                out.append("\n" if ch == "\n" else " ")
                i += 1
        elif state == "SQ":
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
            else:
                if ch == "'":
                    state = "CODE"
                i += 1
        elif state == "DQ":
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
            else:
                if ch == '"':
                    state = "CODE"
                i += 1
        elif state == "TMPL":
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
            elif ch == "$" and nxt == "{":
                out.append("{")
                i += 2
                tmpl_stack.append(brace_depth)
                state = "CODE"
            else:
                if ch == "`":
                    state = "CODE"
                i += 1
    return "".join(out)


def extract_ts_specifiers(clean_txt: str) -> list[str]:
    specs: list[str] = []
    # 1. import ... from '...' / export ... from '...' (multiline-aware)
    specs.extend(re.findall(r"""\b(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]""", clean_txt))
    # 2. side-effect import '...'
    specs.extend(re.findall(r"""\bimport\s*['"]([^'"]+)['"]""", clean_txt))
    # 3. dynamic import('...')
    specs.extend(re.findall(r"""\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)""", clean_txt))
    # 4. CJS require('...')
    specs.extend(re.findall(r"""\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)""", clean_txt))
    return specs


code_invs: set[str] = set()
test_invs: set[str] = set()
code_ctrs: set[str] = set()
test_ctrs: set[str] = set()
non_barrel_ctrs_by_rel: dict[str, set[str]] = {}

tag_line_re = re.compile(r"@(invariant|contract)\s+([^@\n]+)")
id_re = re.compile(r"\[((?:INV|CTR)-[0-9]{2})\]")
node_seg_re = re.compile(r"(?:^|/)(node[-_]?[1-5])(?:/|$)")
domain6_tabs = {"estimate_output", "estimate-output", "domain6_estimate_output"}

for logical_root, fpath in scan_files:
    txt = fpath.read_text(encoding="utf-8")
    rel = fpath.relative_to(logical_root).as_posix()
    is_barrel = fpath.name in {"index.ts", "index.tsx"}
    is_test = (
        ".spec." in rel
        or ".test." in rel
        or "/test/" in rel
        or rel.startswith("packages/db-tests/")
    )

    for m in tag_line_re.finditer(txt):
        kind, tail = m.group(1), m.group(2)
        ids = id_re.findall(tail)
        for tag_id in ids:
            if tag_id.startswith("INV-") and kind == "invariant":
                if tag_id not in defined_invs:
                    errors.append(f"[{rel}] Dangling invariant tag [{tag_id}] (not in 00_MASTER_CONTEXT.md).")
                if is_test:
                    test_invs.add(tag_id)
                else:
                    code_invs.add(tag_id)
            elif tag_id.startswith("CTR-") and kind == "contract":
                if tag_id not in defined_ctrs:
                    errors.append(f"[{rel}] Dangling contract tag [{tag_id}] (not in 00_MASTER_CONTEXT.md).")
                if is_test:
                    test_ctrs.add(tag_id)
                elif not is_barrel:
                    code_ctrs.add(tag_id)
                    if logical_root == root:
                        non_barrel_ctrs_by_rel.setdefault(rel, set()).add(tag_id)

    if fpath.suffix in {".ts", ".tsx"}:
        clean_ts = strip_ts_comments(txt)
        if re.search(r"\bparseFloat\s*\(", clean_ts):
            errors.append(f"[{rel}] Forbidden parseFloat() call ([INV-01]).")

        specifiers = extract_ts_specifiers(clean_ts)

        def resolve_spec(spec: str) -> str:
            if spec.startswith("."):
                resolved = (fpath.parent / spec).resolve()
                try:
                    return resolved.relative_to(logical_root).as_posix()
                except ValueError:
                    return resolved.as_posix()
            return spec

        # Pure contracts layer (@dos-cgm/snapshots) must never import sibling packages or apps
        if rel.startswith("packages/snapshots/src/"):
            for spec in specifiers:
                target = resolve_spec(spec)
                if (spec.startswith("@dos-cgm/") and spec != "@dos-cgm/snapshots") or (
                    spec.startswith(".") and not target.startswith("packages/snapshots/")
                ):
                    errors.append(f"[{rel}] Forbidden upward import '{spec}' inside @dos-cgm/snapshots.")

        # Cross-node isolation: Node 1..5 modules communicate only via @dos-cgm/snapshots
        my_node_m = node_seg_re.search(rel)
        if my_node_m:
            my_node = my_node_m.group(1).replace("_", "").replace("-", "")
            for spec in specifiers:
                target = resolve_spec(spec)
                other_m = node_seg_re.search(target) or node_seg_re.search(spec)
                if other_m:
                    other_node = other_m.group(1).replace("_", "").replace("-", "")
                    if other_node != my_node:
                        errors.append(
                            f"[{rel}] NODE_IMPORT_VIOLATION: Forbidden cross-node import '{spec}' ({my_node} -> {other_node}); use @dos-cgm/snapshots."
                        )

        if fpath.suffix == ".tsx":
            if re.search(r"#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(", clean_ts):
                errors.append(f"[{rel}] Forbidden raw color literal in .tsx ([INV-09]).")

        # Cross-tab & Pass 1 ResourceClaim bus isolation ([INV-04], [INV-07])
        if "/tabs/" in rel:
            my_tab = rel.split("/tabs/")[1].split("/")[0]
            is_domain6 = my_tab.lower() in domain6_tabs

            for spec in specifiers:
                target = resolve_spec(spec)
                if "/tabs/" in target:
                    other_tab = target.split("/tabs/")[1].split("/")[0]
                    if other_tab != my_tab:
                        errors.append(
                            f"[{rel}] TAB_IMPORT_VIOLATION: Forbidden cross-tab import '{spec}' ({my_tab} -> {other_tab}) ([INV-07])."
                        )

                if not is_domain6:
                    if spec == "@dos-cgm/engine" or (
                        spec.startswith("@dos-cgm/engine/") and spec != "@dos-cgm/engine/claims"
                    ):
                        errors.append(
                            f"[{rel}] TAB_IMPORT_VIOLATION: Forbidden engine import '{spec}' inside domain tab '{my_tab}'; use '@dos-cgm/engine/claims' ([INV-04], [INV-07])."
                        )
                    if re.search(
                        r"(?:^|/)(?:solver|pass2|compile-bom|pockets|payroll|procurement|ledger|rework|seed-catalog)(?:[./]|$)",
                        target,
                    ) or target.startswith("packages/engine/src/index"):
                        errors.append(
                            f"[{rel}] TAB_IMPORT_VIOLATION: Forbidden Pass 2 / commercial import '{spec}' inside domain tab '{my_tab}' ([INV-04], [INV-07])."
                        )

        if rel in {"packages/engine/src/cy_bs7671.ts", "packages/engine/src/claims.ts"}:
            forbidden_commercial = (
                "pockets",
                "payroll",
                "procurement",
                "ledger",
                "rework",
                "seed-catalog",
                "solver",
                "compile-bom",
            )
            for spec in specifiers:
                target = resolve_spec(spec)
                if "/tabs/" in target:
                    errors.append(f"[{rel}] Forbidden domain tab import '{spec}' in shared bus / physical core ([INV-07]).")
                if any(re.search(rf"(?:^|/){mod}(?:\.js|\.ts)?$", target) for mod in forbidden_commercial):
                    errors.append(
                        f"[{rel}] Forbidden Pass-2 / commercial module import '{spec}' in physical/Pass-1 bus ([INV-04], [INV-07])."
                    )

stage_order = ["0", "1A", "1B", "1C", "2", "3", "4", "5", "6", "7"]
cur_idx = stage_order.index(cfg["currentStage"])

for item in cfg["invariants"]:
    inv_id = item["id"]
    req_idx = stage_order.index(item["enforcedFromStage"])
    if req_idx <= cur_idx:
        if inv_id not in code_invs:
            errors.append(
                f"Invariant [{inv_id}] missing back-tag in SQL/TS production files (enforcedFromStage={item['enforcedFromStage']})."
            )
        if inv_id not in test_invs:
            errors.append(
                f"Invariant [{inv_id}] missing back-tag in test files (enforcedFromStage={item['enforcedFromStage']})."
            )

for item in cfg.get("contracts", []):
    ctr_id = item["id"]
    req_idx = stage_order.index(item["enforcedFromStage"])
    if req_idx <= cur_idx:
        schema_files = [f for f in item.get("schemaFiles", []) if not f.endswith("/index.ts")]
        producer_files = [f for f in item.get("producers", []) if not f.endswith("/index.ts")]
        consumer_files = [f for f in item.get("consumers", []) if not f.endswith("/index.ts")]

        matched_schemas = [f for f in schema_files if ctr_id in non_barrel_ctrs_by_rel.get(f, set())]
        matched_producers = [f for f in producer_files if ctr_id in non_barrel_ctrs_by_rel.get(f, set())]
        matched_consumers = [f for f in consumer_files if ctr_id in non_barrel_ctrs_by_rel.get(f, set())]

        has_distinct_pair = any(
            p != c for p in matched_producers for c in matched_consumers
        )

        if not matched_schemas:
            errors.append(
                f"CONTRACT_PAIR_UNRESOLVED [{ctr_id}]: missing non-barrel @contract tag in @dos-cgm/snapshots schemaFiles {schema_files}."
            )
        if not matched_producers:
            errors.append(
                f"CONTRACT_PAIR_UNRESOLVED [{ctr_id}]: missing non-barrel @contract tag on producer side {producer_files}."
            )
        if not matched_consumers or not has_distinct_pair:
            errors.append(
                f"CONTRACT_PAIR_UNRESOLVED [{ctr_id}]: missing distinct non-barrel @contract tag on consumer side {consumer_files}."
            )
        if ctr_id not in test_ctrs:
            errors.append(
                f"Contract [{ctr_id}] missing back-tag in test files (enforcedFromStage={item['enforcedFromStage']})."
            )

if errors:
    print(f"[ARCH-LINT FAIL] {len(errors)} error(s):", file=sys.stderr)
    for e in errors:
        print(f"  - {e}", file=sys.stderr)
    sys.exit(1)

print(
    f"Arch-Lint = 0 errors ({len(scan_files)} files scanned, "
    f"invs={sorted(code_invs)}, ctrs={sorted(code_ctrs)} [schema+producer+consumer pairs verified])"
)
PY
