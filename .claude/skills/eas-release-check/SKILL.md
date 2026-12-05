---
name: eas-release-check
description: Pre-build and pre-submit verification checklist for Enjaz Habit Tracker EAS builds and Google Play releases.
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Bash
---

# EAS & Google Play Release Check (`eas-release-check`)

Run the shared release preflight script:

```bash
bash scripts/eas-release-check.sh $ARGUMENTS
```

Verify:
1. `eas.json` profiles (`development`, `preview`, `production` with `app-bundle`).
2. `app.config.js` Google Play offline-first policy (`databaseUrl: null`) and Android hardening (`allowBackup: false`, R8 minification & resource shrinking, `EX_DEV_CLIENT_NETWORK_INSPECTOR: false`).
3. No `.env*` or `*-play-*.json` / `service-account*.json` files tracked or staged in Git.
4. `scripts/patch-expo-notifications.js` wired to `postinstall` in `package.json`.
5. `npm run typecheck` and `npm test` pass cleanly, and versions match between `package.json` and `app.config.js`.
