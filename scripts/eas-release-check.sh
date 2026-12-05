#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SKIP_TESTS=0
if [[ "${1:-}" == "--skip-tests" ]]; then
  SKIP_TESTS=1
fi

FAILED=0

echo "==> [1/5] Validating eas.json & app.config.js"
python3 - <<'PY'
import json, pathlib, sys

eas_path = pathlib.Path("eas.json")
if not eas_path.exists():
    print("[FAIL] Missing eas.json")
    sys.exit(1)

eas = json.loads(eas_path.read_text(encoding="utf-8"))
profiles = set((eas.get("build") or {}).keys())
missing = {"development", "preview", "production"} - profiles
if missing:
    print(f"[FAIL] Missing EAS build profiles: {sorted(missing)}")
    sys.exit(1)

prod_android = ((eas.get("build") or {}).get("production") or {}).get("android") or {}
if prod_android.get("buildType") != "app-bundle":
    print(f"[WARN] production.android.buildType is {prod_android.get('buildType')!r}, expected 'app-bundle'")

print(f"[OK] eas.json valid (profiles: {', '.join(sorted(profiles))})")
PY

echo ""
echo "==> [2/5] Checking Google Play offline-first & hardening settings in app.config.js"
python3 - <<'PY'
import pathlib, re, sys

cfg = pathlib.Path("app.config.js").read_text(encoding="utf-8")

checks = [
    ("databaseUrl: null", "Google Play offline-first policy (databaseUrl: null)"),
    ("allowBackup: false", "Android allowBackup disabled"),
    ("android.enableMinifyInReleaseBuilds", "R8 minification enabled"),
    ("android.enableShrinkResourcesInReleaseBuilds", "Resource shrinking enabled"),
    ("EX_DEV_CLIENT_NETWORK_INSPECTOR", "Dev network inspector hardening"),
]

failed = False
for needle, label in checks:
    if needle in cfg:
        print(f"[OK] {label}")
    else:
        print(f"[FAIL] Missing {label} ({needle})")
        failed = True

if re.search(r"postgres(?:ql)?://[^\s'\"]+", cfg):
    print("[FAIL] Found PostgreSQL connection string literal in app.config.js")
    failed = True

sys.exit(1 if failed else 0)
PY

echo ""
echo "==> [3/5] Checking git for tracked or staged secret files"
TRACKED_SECRETS="$(git ls-files | grep -E '(^\.env($|\.)|-play-.*\.json$|^pc-api-.*\.json$|^service-account.*\.json$|^\.credentials/)' || true)"
STAGED_SECRETS="$(git diff --cached --name-only | grep -E '(^\.env($|\.)|-play-.*\.json$|^pc-api-.*\.json$|^service-account.*\.json$|^\.credentials/)' || true)"

if [[ -n "$TRACKED_SECRETS" || -n "$STAGED_SECRETS" ]]; then
  echo "[FAIL] Sensitive files tracked or staged in git:"
  [[ -n "$TRACKED_SECRETS" ]] && echo "$TRACKED_SECRETS"
  [[ -n "$STAGED_SECRETS" ]] && echo "$STAGED_SECRETS"
  FAILED=1
else
  echo "[OK] No .env or Google Play service account files tracked or staged."
fi

echo ""
echo "==> [4/5] Checking expo-notifications postinstall patch & source secrets"
if [[ -f "scripts/patch-expo-notifications.js" ]] && grep -q "patch-expo-notifications.js" package.json; then
  echo "[OK] postinstall patch script present and wired in package.json"
else
  echo "[FAIL] scripts/patch-expo-notifications.js missing or unwired in package.json"
  FAILED=1
fi

if grep -rnE "postgres(?:ql)?://[A-Za-z0-9_.:-]+@" src/ 2>/dev/null; then
  echo "[FAIL] Potential hardcoded PostgreSQL credential found in src/"
  FAILED=1
else
  echo "[OK] No hardcoded PostgreSQL credentials found in src/"
fi

echo ""
echo "==> [5/5] Running typecheck and tests"
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  npm run typecheck
  echo "[OK] typecheck passed (--skip-tests mode)"
else
  npm run typecheck
  npm test
fi

if [[ "$FAILED" -ne 0 ]]; then
  echo ""
  echo "[FAIL] eas-release-check found blocking issues."
  exit 1
fi

echo ""
echo "[OK] eas-release-check completed cleanly."
