#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

python3 - "${ROOT_DIR}" << 'PY'
import json
import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1])
master_txt = (root / "docs" / "architecture" / "00_MASTER_CONTEXT.md").read_text(encoding="utf-8")
cfg = json.loads((root / "scripts" / "arch-lint.config.json").read_text(encoding="utf-8"))

defined_invs = set(re.findall(r"\[(INV-[0-9]{2})\]", master_txt))
defined_ctrs = set(re.findall(r"\[(CTR-[0-9]{2})\]", master_txt))

errors: list[str] = []

scan_files: list[pathlib.Path] = []
for base in [root / "supabase", root / "packages", root / "apps"]:
    if base.exists():
        for ext in ("*.sql", "*.ts", "*.tsx"):
            scan_files.extend(
                p for p in base.rglob(ext)
                if "node_modules" not in p.parts and "dist" not in p.parts and "dist-test" not in p.parts
            )

code_invs: set[str] = set()
test_invs: set[str] = set()
code_ctrs: set[str] = set()
test_ctrs: set[str] = set()

tag_line_re = re.compile(r"@(invariant|contract)\s+([^\n]+)")
id_re = re.compile(r"\[((?:INV|CTR)-[0-9]{2})\]")
node_seg_re = re.compile(r"(?:^|/)(node[-_]?[1-5])(?:/|$)")

for fpath in sorted(scan_files):
    txt = fpath.read_text(encoding="utf-8")
    rel = fpath.relative_to(root).as_posix()
    is_test = (
        ".spec.ts" in rel
        or ".test.ts" in rel
        or "/test/" in rel
        or rel.startswith("packages/db-tests/")
    )

    for m in tag_line_re.finditer(txt):
        _kind, tail = m.group(1), m.group(2)
        ids = id_re.findall(tail)
        for tag_id in ids:
            if tag_id.startswith("INV-"):
                if tag_id not in defined_invs:
                    errors.append(f"[{rel}] Dangling invariant tag [{tag_id}] (not in 00_MASTER_CONTEXT.md).")
                if is_test:
                    test_invs.add(tag_id)
                else:
                    code_invs.add(tag_id)
            elif tag_id.startswith("CTR-"):
                if tag_id not in defined_ctrs:
                    errors.append(f"[{rel}] Dangling contract tag [{tag_id}] (not in 00_MASTER_CONTEXT.md).")
                if is_test:
                    test_ctrs.add(tag_id)
                else:
                    code_ctrs.add(tag_id)

    # Determinism & boundary checks on TS/TSX
    if fpath.suffix in {".ts", ".tsx"}:
        if re.search(r"\bparseFloat\s*\(", txt):
            errors.append(f"[{rel}] Forbidden parseFloat() call ([INV-01]).")

        imports = re.findall(r"""from\s+['"]([^'"]+)['"]""", txt)

        # Pure contracts layer (@dos-cgm/snapshots) must never import sibling packages or apps
        if rel.startswith("packages/snapshots/src/"):
            for imp in imports:
                if imp.startswith("@dos-cgm/") and imp != "@dos-cgm/snapshots":
                    errors.append(f"[{rel}] Forbidden upward import '{imp}' inside @dos-cgm/snapshots.")

        # Cross-node isolation: Node 1..5 modules communicate only via @dos-cgm/snapshots
        my_node_m = node_seg_re.search(rel)
        if my_node_m:
            my_node = my_node_m.group(1).replace("_", "").replace("-", "")
            for imp in imports:
                other_m = node_seg_re.search(imp)
                if other_m:
                    other_node = other_m.group(1).replace("_", "").replace("-", "")
                    if other_node != my_node:
                        errors.append(
                            f"[{rel}] Forbidden cross-node import '{imp}' ({my_node} -> {other_node}); use @dos-cgm/snapshots."
                        )

    if fpath.suffix == ".tsx":
        if re.search(r"#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(", txt):
            errors.append(f"[{rel}] Forbidden raw color literal in .tsx ([INV-09]).")

    # Cross-tab & Pass 1 ResourceClaim bus isolation ([INV-04], [INV-07])
    if "/tabs/" in rel and fpath.suffix in {".ts", ".tsx"}:
        my_tab = rel.split("/tabs/")[1].split("/")[0]
        for imp in re.findall(r"""from\s+['"]([^'"]+)['"]""", txt):
            if "/tabs/" in imp and f"/tabs/{my_tab}" not in imp:
                errors.append(f"[{rel}] Forbidden cross-tab import '{imp}' ([INV-07]).")
            if re.search(r"(?:^|/)(?:solver|pass2)(?:[./]|$)", imp):
                errors.append(f"[{rel}] Forbidden Pass 2 solver import '{imp}' inside domain tab ([INV-07]).")

    if rel in {"packages/engine/src/cy_bs7671.ts", "packages/engine/src/claims.ts"}:
        forbidden_commercial = ("pockets", "payroll", "procurement", "ledger", "rework", "seed-catalog")
        for imp in re.findall(r"""from\s+['"]([^'"]+)['"]""", txt):
            if "/tabs/" in imp:
                errors.append(f"[{rel}] Forbidden domain tab import '{imp}' in shared bus / physical core ([INV-07]).")
            if any(re.search(rf"(?:^|/){mod}(?:\.js|\.ts)?$", imp) for mod in forbidden_commercial):
                errors.append(f"[{rel}] Forbidden commercial module import '{imp}' in physical/Pass-1 bus ([INV-04], [INV-07]).")

stage_order = ["0", "1A", "1B", "1C", "2", "3", "4", "5", "6", "7"]
cur_idx = stage_order.index(cfg["currentStage"])

for item in cfg["invariants"]:
    inv_id = item["id"]
    req_idx = stage_order.index(item["enforcedFromStage"])
    if req_idx <= cur_idx:
        if inv_id not in code_invs:
            errors.append(f"Invariant [{inv_id}] missing back-tag in SQL/TS production files (enforcedFromStage={item['enforcedFromStage']}).")
        if inv_id not in test_invs:
            errors.append(f"Invariant [{inv_id}] missing back-tag in test files (enforcedFromStage={item['enforcedFromStage']}).")

for item in cfg.get("contracts", []):
    ctr_id = item["id"]
    req_idx = stage_order.index(item["enforcedFromStage"])
    if req_idx <= cur_idx:
        if ctr_id not in code_ctrs:
            errors.append(f"Contract [{ctr_id}] missing back-tag in SQL/TS production files (enforcedFromStage={item['enforcedFromStage']}).")
        if ctr_id not in test_ctrs:
            errors.append(f"Contract [{ctr_id}] missing back-tag in test files (enforcedFromStage={item['enforcedFromStage']}).")

if errors:
    print(f"[ARCH-LINT FAIL] {len(errors)} error(s):", file=sys.stderr)
    for e in errors:
        print(f"  - {e}", file=sys.stderr)
    sys.exit(1)

print(
    f"Arch-Lint = 0 errors ({len(scan_files)} files scanned, "
    f"invs={sorted(code_invs)}, ctrs={sorted(code_ctrs)})"
)
PY
