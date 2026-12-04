import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAppVersion, formatAppVersionLabel } from '../src/utils/appInfo.ts';

test('resolveAppVersion reads the version from the Expo config', () => {
  assert.equal(resolveAppVersion({ expoConfig: { version: '1.0.4' } }), '1.0.4');
});

test('resolveAppVersion returns null when no version is available', () => {
  assert.equal(resolveAppVersion(null), null);
  assert.equal(resolveAppVersion({}), null);
  assert.equal(resolveAppVersion({ expoConfig: { version: '' } }), null);
});

test('formatAppVersionLabel shows the real version in Arabic digits', () => {
  assert.equal(formatAppVersionLabel('1.0.4'), 'إنجاز • الإصدار ١٫٠٫٤');
});

test('formatAppVersionLabel falls back to the app name without a version', () => {
  assert.equal(formatAppVersionLabel(null), 'إنجاز');
});
