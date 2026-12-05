---
name: arch-check
description: Run Enjaz Habit Tracker TypeScript strict check, Dependency Cruiser architecture boundary check, and Node test suite. Use before committing or finalizing changes.
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Bash
---

# Architecture & Quality Check (`arch-check`)

Run the project's shared architecture, typecheck, and test gate:

```bash
bash scripts/arch-check.sh $ARGUMENTS
```

1. Confirm `tsc --noEmit` passes (`strict: true` in `tsconfig.json`).
2. Review `.dependency-cruiser.js` violations (`no-circular`, `components-not-to-screens`, `services-not-to-screens`, `utils-must-be-pure`). If `depcruise` is missing locally and `--strict-deps` is requested, run `npx depcruise --config .dependency-cruiser.js src`.
3. Confirm all tests in `tests/**/*.test.ts` pass via `npm test`.
4. Summarize pass/fail status per stage without modifying unrelated code.
