#!/usr/bin/env python3
"""
DOS:CGM Stage 1D-P5 (RT-S1-034b) — Documentation Links, Invariant/Contract Refs,
Package Naming & SESSION_HANDOFF Budget Gate (`docs-links`).

Checks all tracked .md files in docs/ (and root AGENTS.md):
  1. Every [INV-nn] / [CTR-nn] reference resolves to definitions in
     docs/architecture/00_MASTER_CONTEXT.md ([INV-01]..[INV-09], [CTR-01]..[CTR-08]).
  2. Every Markdown link and explicit repository path mention
     (docs/.../*.md, supabase/.../*.sql, scripts/..., packages/...) resolves to an
     existing file or directory in the repository (except explicitly scheduled
     future-stage roadmap artifacts: Stage 2 `packages/ui/*` in DESIGN.md and
     Stage 7 `supabase/migrations/0002_academy_and_handbook.sql` in 05 §16).
  3. Zero stale package aliases (@dos/snapshots, @dos/claims, @dos/cy-bs7671,
     @dos/domain-types, or any @dos/*) in active L0/L1 documents; @dos-cgm/*
     references must match actual workspace packages / exported entrypoints.
  4. docs/SESSION_HANDOFF.md <= 120 lines and contains all required sections:
     Current Stage, Last Verified, Next Outcome, Open Punchlist, Context Hints, Locked Tests.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS_DIR = ROOT / "docs"
MASTER_FILE = DOCS_DIR / "architecture" / "00_MASTER_CONTEXT.md"
HANDOFF_FILE = DOCS_DIR / "SESSION_HANDOFF.md"
HANDOFF_MAX_LINES = 120
REQUIRED_HANDOFF_SECTIONS = (
    "Current Stage",
    "Last Verified",
    "Next Outcome",
    "Open Punchlist",
    "Context Hints",
    "Locked Tests",
)

# Explicitly scheduled roadmap paths documented ahead of their target Stage:
# - Stage 2 UI design tokens/formatters in locked DESIGN.md (`packages/ui/...`)
# - Stage 7 Corporate Academy migration (`supabase/migrations/0002_academy_and_handbook.sql`)
PLANNED_FUTURE_STAGE_PATHS = (
    "packages/ui/",
    "supabase/migrations/0002_academy_and_handbook.sql",
)

BANNED_DOS_ALIAS_RE = re.compile(r"@dos/[a-z0-9_./-]+", re.IGNORECASE)
DOS_CGM_PKG_RE = re.compile(r"@dos-cgm/[a-z0-9_./-]+")
TAG_BRACKET_RE = re.compile(r"\[(INV|CTR)-([^\]]+)\]")
MD_LINK_RE = re.compile(r"(?<!!)\[[^\]]+\]\(([^)\s]+)\)")
REPO_PATH_RE = re.compile(
    r"(?<![A-Za-z0-9_/-])"
    r"((?:docs|supabase|scripts|packages)/[A-Za-z0-9_.*{}/-]+)"
)
FENCE_LINE_RE = re.compile(r"^\s*(`{3,}|~{3,})")


def load_valid_workspace_imports() -> set[str]:
    """Read packages/*/package.json to build the set of valid @dos-cgm/* package & subpath names."""
    valid: set[str] = set()
    pkgs_dir = ROOT / "packages"
    if not pkgs_dir.exists():
        return valid
    for pkg_json in sorted(pkgs_dir.glob("*/package.json")):
        data = json.loads(pkg_json.read_text(encoding="utf-8"))
        name = data.get("name")
        if not isinstance(name, str) or not name.startswith("@dos-cgm/"):
            continue
        valid.add(name)
        exports_field = data.get("exports")
        if isinstance(exports_field, dict):
            for subkey in exports_field.keys():
                if subkey == ".":
                    continue
                if isinstance(subkey, str) and subkey.startswith("./"):
                    valid.add(f"{name}/{subkey[2:]}")
    return valid


def parse_master_definitions(master_text: str, errors: list[str]) -> tuple[set[str], set[str]]:
    defined_invs = set(re.findall(r"\|\s*`\[(INV-\d{2})\]`\s*\|", master_text))
    defined_ctrs = set(re.findall(r"\|\s*`\[(CTR-\d{2})\]`\s*\|", master_text))

    expected_invs = {f"INV-{i:02d}" for i in range(1, 10)}
    expected_ctrs = {f"CTR-{i:02d}" for i in range(1, 9)}

    if defined_invs != expected_invs:
        errors.append(
            f"[00_MASTER_CONTEXT.md] Expected INV definitions {sorted(expected_invs)}, "
            f"found {sorted(defined_invs)}."
        )
    if defined_ctrs != expected_ctrs:
        errors.append(
            f"[00_MASTER_CONTEXT.md] Expected CTR definitions {sorted(expected_ctrs)}, "
            f"found {sorted(defined_ctrs)}."
        )
    return defined_invs, defined_ctrs


def expand_tag_expr(
    prefix: str, expr: str, defined: set[str], rel_file: str, line_no: int, errors: list[str]
) -> int:
    """Validate single tag, ASCII box label ([CTR-01 label]), range (01..09), slash list, or comma list."""
    raw = expr.strip()
    if raw.lower() in {"nn", "xx", "*"}:
        return 0

    # ASCII architecture diagram box label such as [CTR-01 task_projection_snapshot]
    box_m = re.fullmatch(r"(\d{2})\s+[A-Za-z_][A-Za-z0-9_ +.-]*", raw)
    if box_m:
        cid = f"{prefix}-{box_m.group(1)}"
        if cid not in defined:
            errors.append(
                f"[{rel_file}:{line_no}] Undefined reference [{cid}] (from [{prefix}-{expr}])."
            )
        return 1

    checked = 0
    tokens = [t.strip() for t in raw.split(",") if t.strip()]
    for tok in tokens:
        if tok.upper().startswith(f"{prefix}-"):
            tok = tok[len(prefix) + 1 :]

        range_m = re.fullmatch(r"(\d{2})\.\.(\d{2})", tok)
        if range_m:
            start_n, end_n = int(range_m.group(1)), int(range_m.group(2))
            if start_n > end_n:
                errors.append(
                    f"[{rel_file}:{line_no}] Invalid descending range [{prefix}-{tok}]."
                )
                continue
            for n in range(start_n, end_n + 1):
                cid = f"{prefix}-{n:02d}"
                checked += 1
                if cid not in defined:
                    errors.append(
                        f"[{rel_file}:{line_no}] Undefined reference [{cid}] (from [{prefix}-{expr}])."
                    )
            continue

        if "/" in tok and re.fullmatch(r"\d{2}(?:/\d{2})+", tok):
            for part in tok.split("/"):
                cid = f"{prefix}-{part}"
                checked += 1
                if cid not in defined:
                    errors.append(
                        f"[{rel_file}:{line_no}] Undefined reference [{cid}] (from [{prefix}-{expr}])."
                    )
            continue

        if re.fullmatch(r"\d{2}", tok):
            cid = f"{prefix}-{tok}"
            checked += 1
            if cid not in defined:
                errors.append(f"[{rel_file}:{line_no}] Undefined reference [{cid}].")
            continue

        errors.append(
            f"[{rel_file}:{line_no}] Malformed or undefined tag reference [{prefix}-{expr}]."
        )

    return checked


def validate_repo_path(
    raw_path: str, rel_file: str, line_no: int, errors: list[str]
) -> bool:
    cleaned = raw_path.rstrip(".,;:)]`'\"")
    if not cleaned:
        return False

    if any(
        cleaned == fp or cleaned.startswith(fp)
        for fp in PLANNED_FUTURE_STAGE_PATHS
    ):
        return True

    # Range shorthand such as docs/architecture/00..05 or 00..05_*.md
    if re.search(r"\d{2}\.\.\d{2}", cleaned):
        parent = cleaned.split("00..")[0].split("01..")[0].rstrip("/")
        target_dir = ROOT / parent if parent else ROOT
        if not target_dir.exists():
            errors.append(
                f"[{rel_file}:{line_no}] Broken range path directory '{cleaned}'."
            )
        return True

    # Glob / brace pattern such as supabase/migrations/*, packages/*, scripts/check-*
    if "*" in cleaned or "{" in cleaned:
        parts = cleaned.split("/")
        static_parts: list[str] = []
        for p in parts:
            if "*" in p or "{" in p:
                break
            static_parts.append(p)
        base_dir = ROOT.joinpath(*static_parts) if static_parts else ROOT
        if not base_dir.exists():
            errors.append(
                f"[{rel_file}:{line_no}] Broken glob base path '{cleaned}' ('{base_dir.relative_to(ROOT)}' missing)."
            )
        return True

    if ".." in Path(cleaned).parts:
        errors.append(
            f"[{rel_file}:{line_no}] Path contains forbidden '..' segment: '{cleaned}'."
        )
        return True

    if not (ROOT / cleaned).exists():
        errors.append(
            f"[{rel_file}:{line_no}] Referenced path does not exist: '{cleaned}'."
        )
    return True


def main() -> int:
    errors: list[str] = []

    if not MASTER_FILE.exists():
        print(f"[DOCS-LINKS FAIL] Missing {MASTER_FILE}", file=sys.stderr)
        return 1

    defined_invs, defined_ctrs = parse_master_definitions(
        MASTER_FILE.read_text(encoding="utf-8"), errors
    )
    valid_pkg_imports = load_valid_workspace_imports()

    md_files = sorted(DOCS_DIR.rglob("*.md"))
    agents_md = ROOT / "AGENTS.md"
    if agents_md.exists():
        md_files.append(agents_md)

    active_l0_l1_files = {
        *(DOCS_DIR / "architecture").glob("*.md"),
        DOCS_DIR / "WORKFLOW.md",
        DOCS_DIR / "SESSION_HANDOFF.md",
        agents_md,
    }

    tags_checked = 0
    paths_checked = 0
    links_checked = 0

    for md_path in md_files:
        rel_file = md_path.relative_to(ROOT).as_posix()
        lines = md_path.read_text(encoding="utf-8").splitlines()
        is_active_l0_l1 = md_path in active_l0_l1_files

        in_fence = False
        fence_marker = ""

        for line_no, line in enumerate(lines, start=1):
            fm = FENCE_LINE_RE.match(line)
            if fm:
                marker = fm.group(1)[:3]
                if not in_fence:
                    in_fence = True
                    fence_marker = marker
                elif marker == fence_marker:
                    in_fence = False
                    fence_marker = ""

            # 1. [INV-nn] & [CTR-nn] resolution
            for tm in TAG_BRACKET_RE.finditer(line):
                prefix, expr = tm.group(1), tm.group(2)
                defined = defined_invs if prefix == "INV" else defined_ctrs
                tags_checked += expand_tag_expr(
                    prefix, expr, defined, rel_file, line_no, errors
                )

            # 2a. Markdown links [label](target) outside code fences
            if not in_fence:
                for lm in MD_LINK_RE.finditer(line):
                    raw_target = lm.group(1).strip()
                    if (
                        not raw_target
                        or raw_target.startswith("#")
                        or raw_target.startswith(("http://", "https://", "mailto:", "conversation://"))
                    ):
                        continue
                    target_no_frag = raw_target.split("#", 1)[0]
                    if not target_no_frag:
                        continue
                    links_checked += 1
                    if target_no_frag.startswith("file://"):
                        fs_path = Path(target_no_frag[len("file://") :])
                        if not fs_path.exists():
                            errors.append(
                                f"[{rel_file}:{line_no}] Broken file:// link '{raw_target}'."
                            )
                    else:
                        resolved = (
                            (ROOT / target_no_frag.lstrip("/")).resolve()
                            if target_no_frag.startswith("/")
                            else (md_path.parent / target_no_frag).resolve()
                        )
                        if not resolved.exists():
                            errors.append(
                                f"[{rel_file}:{line_no}] Broken Markdown link '{raw_target}'."
                            )

            # 2b. Explicit repo path mentions (docs/..., supabase/..., scripts/..., packages/...)
            for pm in REPO_PATH_RE.finditer(line):
                if validate_repo_path(pm.group(1), rel_file, line_no, errors):
                    paths_checked += 1

            # 3. Forbid stale @dos/* package names and unknown @dos-cgm/* subpaths in L0/L1 docs
            if is_active_l0_l1:
                for bm in BANNED_DOS_ALIAS_RE.finditer(line):
                    errors.append(
                        f"[{rel_file}:{line_no}] Forbidden stale package alias '{bm.group(0)}' "
                        f"(use @dos-cgm/* workspace package names)."
                    )
                for cm in DOS_CGM_PKG_RE.finditer(line):
                    pkg_ref = cm.group(0).rstrip(".,;:)]`'\"")
                    if "*" in pkg_ref:
                        continue
                    if pkg_ref not in valid_pkg_imports:
                        errors.append(
                            f"[{rel_file}:{line_no}] Unknown @dos-cgm package/entrypoint '{pkg_ref}' "
                            f"(valid: {sorted(valid_pkg_imports)})."
                        )

    handoff_line_count = 0
    # 4. SESSION_HANDOFF.md <= 120 lines & mandatory sections
    if not HANDOFF_FILE.exists():
        errors.append("Missing docs/SESSION_HANDOFF.md.")
    else:
        handoff_text = HANDOFF_FILE.read_text(encoding="utf-8")
        handoff_lines = handoff_text.splitlines()
        handoff_line_count = len(handoff_lines)
        if handoff_line_count > HANDOFF_MAX_LINES:
            errors.append(
                f"[docs/SESSION_HANDOFF.md] Line count {handoff_line_count} exceeds limit {HANDOFF_MAX_LINES}."
            )
        for section in REQUIRED_HANDOFF_SECTIONS:
            if not re.search(
                rf"^##\s+{re.escape(section)}\b", handoff_text, flags=re.MULTILINE
            ):
                errors.append(
                    f"[docs/SESSION_HANDOFF.md] Missing mandatory section '## {section}'."
                )

    print(
        f"Docs-Links scanned {len(md_files)} markdown files: "
        f"{tags_checked} [INV]/[CTR] refs, {links_checked} links, {paths_checked} repo paths, "
        f"SESSION_HANDOFF={handoff_line_count}/{HANDOFF_MAX_LINES} lines."
    )

    if errors:
        print(f"[DOCS-LINKS FAIL] {len(errors)} error(s) found:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    print("Docs-Links = 0 errors")
    return 0


if __name__ == "__main__":
    sys.exit(main())
