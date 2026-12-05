import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAY_STORE_URL,
  PLAY_STORE_MARKET_URL,
  PLAY_STORE_SHARE_URL,
} from '../src/utils/storeLinks.ts';
import { buildAppShareMessage, openStoreForRating } from '../src/utils/appPromotion.ts';

test('storeLinks: market URL opens the Play Store app on the published package', () => {
  assert.equal(PLAY_STORE_MARKET_URL, 'market://details?id=com.enjaz.habittracker');
});

test('buildAppShareMessage: invites a friend and ends with the tagged store link', () => {
  const message = buildAppShareMessage();
  assert.ok(message.includes('إنجاز'));
  assert.ok(message.trimEnd().endsWith(PLAY_STORE_SHARE_URL));
});

test('openStoreForRating: opens the Play Store app first', async () => {
  const opened: string[] = [];
  await openStoreForRating({
    openURL: async (url) => {
      opened.push(url);
    },
  });
  assert.deepEqual(opened, [PLAY_STORE_MARKET_URL]);
});

test('openStoreForRating: falls back to the web listing when the Play Store app is missing', async () => {
  const opened: string[] = [];
  await openStoreForRating({
    openURL: async (url) => {
      opened.push(url);
      if (url === PLAY_STORE_MARKET_URL) throw new Error('No activity found');
    },
  });
  assert.deepEqual(opened, [PLAY_STORE_MARKET_URL, PLAY_STORE_URL]);
});

test('openStoreForRating: reports failure instead of throwing when nothing can open', async () => {
  const result = await openStoreForRating({
    openURL: async () => {
      throw new Error('No browser');
    },
  });
  assert.equal(result, false);
});

test('openStoreForRating: calls openURL as a method, which React Native Linking needs', async () => {
  // Linking.openURL reads `this`, so a detached copy of it throws on every call.
  class FakeLinking {
    opened: string[] = [];
    async openURL(url: string) {
      this.opened.push(url);
    }
  }
  const linking = new FakeLinking();
  assert.equal(await openStoreForRating(linking), true);
  assert.deepEqual(linking.opened, [PLAY_STORE_MARKET_URL]);
});
