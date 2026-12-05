/**
 * Actions behind the "rate the app" and "share the app" rows in Settings.
 *
 * The Settings rows open the store listing directly rather than calling the
 * in-app review API: Google limits how often that sheet appears and says not
 * to put it behind a button, so a tap could silently do nothing.
 */

import { PLAY_STORE_MARKET_URL, PLAY_STORE_SHARE_URL, PLAY_STORE_URL } from './storeLinks.ts';

export const buildAppShareMessage = (): string =>
  [
    'أستخدم تطبيق «إنجاز» لتتبع عاداتي اليومية: ورد القرآن والأذكار والرياضة والقراءة، بلا حساب وبخصوصية تامة.',
    `جرّبه من هنا: ${PLAY_STORE_SHARE_URL}`,
  ].join('\n');

/**
 * Opens the Play Store app on the listing, or the web listing when the Play
 * Store app is missing. Resolves false when neither could be opened.
 *
 * Takes the Linking object rather than its openURL function: React Native's
 * Linking.openURL reads `this`, so a detached copy throws on every call.
 */
export const openStoreForRating = async (linking: {
  openURL: (url: string) => Promise<unknown>;
}): Promise<boolean> => {
  for (const url of [PLAY_STORE_MARKET_URL, PLAY_STORE_URL]) {
    try {
      await linking.openURL(url);
      return true;
    } catch {
      // Try the next way of reaching the listing.
    }
  }
  return false;
};
