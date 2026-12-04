#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

STRICT_DEPS=0
if [[ "${1:-}" == "--strict-deps" ]]; then
  STRICT_DEPS=1
fi

echo "==> [1/3] TypeScript check (tsc --noEmit)"
npm run typecheck

echo ""
echo "==> [2/3] Architecture boundary check (.dependency-cruiser.js)"
if [[ -x "./node_modules/.bin/depcruise" ]]; then
  ./node_modules/.bin/depcruise --config .dependency-cruiser.js src
elif command -v depcruise >/dev/null 2>&1; then
  depcruise --config .dependency-cruiser.js src
else
  echo "[warn] dependency-cruiser is not installed locally; skipping offline boundary scan."
  echo "       Run 'npx depcruise --config .dependency-cruiser.js src' when online or install dependency-cruiser."
  if [[ "$STRICT_DEPS" -eq 1 ]]; then
    echo "[error] --strict-deps specified and depcruise binary is missing."
    exit 1
  fi
fi

echo ""
echo "==> [3/3] Unit & integration test suite (npm test)"
npm test

echo ""
echo "[ok] arch-check completed successfully."
