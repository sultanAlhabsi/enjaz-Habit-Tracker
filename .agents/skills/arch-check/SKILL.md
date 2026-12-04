---
name: arch-check
description: Run Enjaz Habit Tracker architecture, TypeScript strictness, and Node test verification before committing or finalizing changes. Use when verifying structural integrity, dependency rules, or running pre-commit quality gates.
---

# Architecture & Quality Check (`arch-check`)

Verify type safety, module dependency boundaries (`.dependency-cruiser.js`), and the Node test suite (`tests/**/*.test.ts`).

## Steps

1. Run the verification script from the repository root:
   ```bash
   bash scripts/arch-check.sh
   ```
   - Pass `--strict-deps` if `dependency-cruiser` must be present locally and fail when missing.
2. Inspect the output of each stage:
   - **Stage 1 (`tsc --noEmit`)**: Must pass with zero errors (`tsconfig.json` has `strict: true`).
   - **Stage 2 (`.dependency-cruiser.js`)**: Checks `no-circular`, `components-not-to-screens`, `services-not-to-screens`, and `utils-must-be-pure`. If `depcruise` is not installed locally, run `npx depcruise --config .dependency-cruiser.js src` when network is available.
   - **Stage 3 (`npm test`)**: Runs `tests/**/*.test.ts` via Node's native test runner.
3. If any check fails, report the failing files/rules and resolve them before completing the task.
