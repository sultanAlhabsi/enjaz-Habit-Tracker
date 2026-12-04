---
name: eas-release-check
description: Pre-build and pre-submit verification checklist for Enjaz Habit Tracker EAS builds and Google Play releases. Use before running eas build, eas submit, or preparing a new app version.
---

# EAS & Google Play Release Check (`eas-release-check`)

Validate release configuration, offline-first privacy invariants, Android hardening settings, and secret hygiene before running `eas build` or `eas submit`.

## Steps

1. Run the release preflight script from the repository root:
   ```bash
   bash scripts/eas-release-check.sh
   ```
   - Pass `--skip-tests` only for a quick static configuration check.
2. Confirm every check passes:
   - `eas.json` contains valid `development`, `preview`, and `production` profiles (`production` builds `app-bundle`).
   - `app.config.js` keeps `extra.databaseUrl: null` (strictly offline & local-first for Google Play), `allowBackup: false`, `android.enableMinifyInReleaseBuilds: true`, `android.enableShrinkResourcesInReleaseBuilds: true`, and `EX_DEV_CLIENT_NETWORK_INSPECTOR: false`.
   - No `.env*`, `*-play-*.json`, `pc-api-*.json`, or `service-account*.json` files are tracked or staged in Git.
   - `scripts/patch-expo-notifications.js` exists and remains wired to `postinstall` in `package.json`.
   - `npm run typecheck` and `npm test` pass cleanly.
3. Verify version bump alignment between `package.json` (`version`) and `app.config.js` (`version`, `android.versionCode`) if cutting a new Play Store release.
