#!/usr/bin/env python3
"""
Shared lifecycle hook handler for Antigravity (.agents/hooks.json) and Claude Code (.claude/settings.json).
- pre-tool: Blocks direct agent edits/writes to sensitive env/credential files, lock files, and .git internals.
- post-tool: Runs incremental TypeScript typecheck when .ts/.tsx source or test files are modified.
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent

PROTECTED_BASENAME_PATTERNS = (
    ".env",
    ".env.*",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "*.jks",
    "*.keystore",
    "*.p8",
    "*.p12",
    "*.pem",
    "*.key",
    "*.mobileprovision",
    "*-play-*.json",
    "pc-api-*.json",
    "service-account*.json",
    "credentials.json",
    "secrets.yaml",
    "secrets.yml",
)

ALLOWED_ENV_TEMPLATES = {".env.example", ".env.template", ".env.sample"}


def extract_target_path(payload: dict) -> str | None:
    """Extract target file path from Antigravity or Claude Code hook payloads."""
    tool_call = payload.get("toolCall")
    if isinstance(tool_call, dict):
        args = tool_call.get("args") or {}
        if isinstance(args, dict):
            for key in ("Path", "TargetFile", "file_path", "path"):
                val = args.get(key)
                if isinstance(val, str) and val.strip():
                    return val.strip()

    tool_input = payload.get("tool_input")
    if isinstance(tool_input, dict):
        for key in ("file_path", "path", "target_file"):
            val = tool_input.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()

    return None


def is_protected_path(raw_path: str) -> tuple[bool, str]:
    """Check whether raw_path targets a sensitive, credential, lock, or generated native file."""
    normalized = raw_path.replace("\\", "/")
    parts = [p for p in normalized.split("/") if p]
    name = parts[-1] if parts else ""

    if ".git" in parts:
        return True, "Direct edits inside .git/ internals are blocked."

    if ".credentials" in parts:
        return True, "Direct edits inside .credentials/ are blocked."

    try:
        resolved = Path(raw_path) if os.path.isabs(raw_path) else (ROOT_DIR / raw_path)
        rel_parts = resolved.resolve().relative_to(ROOT_DIR.resolve()).parts
        if rel_parts and rel_parts[0] == "android":
            return True, "Direct edits inside generated android/ folder are blocked; modify app.config.js instead."
    except ValueError:
        pass

    if name in ALLOWED_ENV_TEMPLATES:
        return False, ""

    for pattern in PROTECTED_BASENAME_PATTERNS:
        if fnmatch.fnmatch(name, pattern):
            return (
                True,
                f"Direct edits to '{name}' are blocked (matches protected pattern '{pattern}').",
            )

    return False, ""


def is_typescript_project_file(raw_path: str) -> bool:
    """Return True if raw_path is a TypeScript file in the project (excluding node_modules/dist)."""
    normalized = raw_path.replace("\\", "/")
    if not (normalized.endswith(".ts") or normalized.endswith(".tsx")):
        return False
    if "/node_modules/" in normalized or "/dist/" in normalized or "/.expo/" in normalized:
        return False
    return True


def run_incremental_typecheck() -> tuple[int, str]:
    """Run incremental tsc --noEmit using .scratch/.tsbuildinfo for fast feedback."""
    tsc_bin = ROOT_DIR / "node_modules" / ".bin" / "tsc"
    if not tsc_bin.exists():
        return 0, ""

    scratch_dir = ROOT_DIR / ".scratch"
    scratch_dir.mkdir(parents=True, exist_ok=True)
    build_info = scratch_dir / ".tsbuildinfo"

    proc = subprocess.run(
        [
            str(tsc_bin),
            "--noEmit",
            "--incremental",
            "--tsBuildInfoFile",
            str(build_info),
            "--pretty",
            "false",
        ],
        cwd=str(ROOT_DIR),
        capture_output=True,
        text=True,
        timeout=40,
    )
    output = "\n".join(part for part in (proc.stdout.strip(), proc.stderr.strip()) if part)
    return proc.returncode, output


def handle_pre_tool(platform: str, payload: dict) -> int:
    target = extract_target_path(payload)
    if target:
        blocked, reason = is_protected_path(target)
        if blocked:
            if platform == "antigravity":
                print(json.dumps({"decision": "deny", "reason": reason}))
                return 0
            print(reason, file=sys.stderr)
            return 2

    if platform == "antigravity":
        print(json.dumps({"decision": "allow"}))
    return 0


def handle_post_tool(platform: str, payload: dict) -> int:
    target = extract_target_path(payload)
    if target and is_typescript_project_file(target):
        try:
            code, output = run_incremental_typecheck()
        except subprocess.TimeoutExpired:
            code, output = 1, "Incremental typecheck timed out after 40s."

        if code != 0 and output:
            lines = output.splitlines()
            snippet = "\n".join(lines[:20])
            if len(lines) > 20:
                snippet += f"\n... ({len(lines) - 20} more lines)"

            log_path = ROOT_DIR / ".scratch" / "typecheck-hook.log"
            log_path.parent.mkdir(parents=True, exist_ok=True)
            log_path.write_text(output + "\n", encoding="utf-8")

            if platform == "claude":
                print(
                    json.dumps(
                        {
                            "hookSpecificOutput": {
                                "hookEventName": "PostToolUse",
                                "additionalContext": f"TypeScript check detected errors after editing {target}:\n{snippet}",
                            }
                        }
                    )
                )
                return 0

            # Antigravity PostToolUse contract requires {} on stdout; log details to stderr & .scratch/typecheck-hook.log
            print(f"[post-edit-typecheck] TypeScript errors found (logged to .scratch/typecheck-hook.log):\n{snippet}", file=sys.stderr)

    if platform == "antigravity":
        print("{}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Shared Antigravity/Claude Code hook runner")
    parser.add_argument("--platform", choices=("antigravity", "claude"), required=True)
    parser.add_argument("--event", choices=("pre-tool", "post-tool"), required=True)
    args = parser.parse_args()

    raw_stdin = sys.stdin.read().strip()
    payload: dict = {}
    if raw_stdin:
        try:
            loaded = json.loads(raw_stdin)
            if isinstance(loaded, dict):
                payload = loaded
        except json.JSONDecodeError:
            payload = {}

    if args.event == "pre-tool":
        return handle_pre_tool(args.platform, payload)
    return handle_post_tool(args.platform, payload)


if __name__ == "__main__":
    raise SystemExit(main())
