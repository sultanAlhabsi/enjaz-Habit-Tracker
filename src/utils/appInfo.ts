import { toArabicNumerals } from './habitUtils.ts';

type ExpoConstantsLike = {
  expoConfig?: { version?: string | null } | null;
} | null;

/**
 * App version from the Expo config embedded in the build (or the running OTA
 * update), e.g. "1.0.4". Returns null when it is not available.
 */
export const resolveAppVersion = (constants: ExpoConstantsLike | undefined): string | null => {
  const version = constants?.expoConfig?.version;
  return typeof version === 'string' && version.trim() ? version.trim() : null;
};

export const formatAppVersionLabel = (version: string | null): string =>
  version ? `إنجاز • الإصدار ${toArabicNumerals(version)}` : 'إنجاز';

/* eslint-disable @typescript-eslint/no-require-imports */
export const getAppVersion = (): string | null => {
  try {
    const mod = require('expo-constants');
    return resolveAppVersion(mod?.default ?? mod);
  } catch {
    return null;
  }
};
/* eslint-enable @typescript-eslint/no-require-imports */
