import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatArabicTimesCount,
  formatArabicCompletionsCount,
  formatArabicDaysCount,
} from '../src/utils/habitUtils.ts';

test('formatArabicTimesCount uses the correct Arabic number agreement', () => {
  assert.equal(formatArabicTimesCount(0), '٠ مرة');
  assert.equal(formatArabicTimesCount(1), 'مرة واحدة');
  assert.equal(formatArabicTimesCount(2), 'مرتان');
  assert.equal(formatArabicTimesCount(3), '٣ مرات');
  assert.equal(formatArabicTimesCount(10), '١٠ مرات');
  assert.equal(formatArabicTimesCount(11), '١١ مرة');
});

test('formatArabicCompletionsCount uses the correct Arabic number agreement', () => {
  assert.equal(formatArabicCompletionsCount(0), '٠ إنجاز');
  assert.equal(formatArabicCompletionsCount(1), 'إنجاز واحد');
  assert.equal(formatArabicCompletionsCount(2), 'إنجازان');
  assert.equal(formatArabicCompletionsCount(4), '٤ إنجازات');
  assert.equal(formatArabicCompletionsCount(12), '١٢ إنجازًا');
});

test('milestone day counts read as plural for 3 to 10 days', () => {
  // StreakMilestoneCard used to print "(٣ يوم)".
  assert.equal(formatArabicDaysCount(3), '٣ أيام');
  assert.equal(formatArabicDaysCount(7), '٧ أيام');
});
