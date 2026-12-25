import { describe, expect, it } from 'vitest';
import { getNextSundayExpiry } from '@/lib/utils/date';
import { formatDeadlineLabel, isSameTokyoDay } from './deadlineLabel';

/** 日曜（2026-12-13）の日本時間 10:00 */
const SUNDAY_10AM = new Date('2026-12-13T10:00:00+09:00');

describe('formatDeadlineLabel', () => {
  it('「日曜まで」の投稿（日曜 23:59:59）は、当日は「今日まで」と言う', () => {
    const expiresAt = getNextSundayExpiry(SUNDAY_10AM).toISOString();
    expect(formatDeadlineLabel(expiresAt, SUNDAY_10AM)).toBe('今日まで');
  });

  it('同じ日のほかの時刻は「18時まで」（分は出さない）', () => {
    expect(formatDeadlineLabel('2026-12-13T18:00:00+09:00', SUNDAY_10AM)).toBe('18時まで');
    expect(formatDeadlineLabel('2026-12-13T23:30:00+09:00', SUNDAY_10AM)).toBe('23時まで');
  });

  it('残りが短いときは「あと〇分」「あと〇時間」', () => {
    expect(formatDeadlineLabel('2026-12-13T10:35:00+09:00', SUNDAY_10AM)).toBe('あと40分');
    expect(formatDeadlineLabel('2026-12-13T10:03:00+09:00', SUNDAY_10AM)).toBe('あと10分');
    expect(formatDeadlineLabel('2026-12-13T12:30:00+09:00', SUNDAY_10AM)).toBe('あと3時間');
  });

  it('別の日なら「月/日まで」（日本時間の日付）', () => {
    expect(formatDeadlineLabel('2026-12-20T23:59:59.999+09:00', SUNDAY_10AM)).toBe('12/20まで');
    // UTC ではまだ前日でも、日本時間の日付で言う
    expect(formatDeadlineLabel('2026-12-14T08:00:00+09:00', SUNDAY_10AM)).toBe('12/14まで');
  });

  it('過ぎた投稿・不正な値は「終了」、値が無ければ空', () => {
    expect(formatDeadlineLabel('2026-12-13T09:00:00+09:00', SUNDAY_10AM)).toBe('終了');
    expect(formatDeadlineLabel('not-a-date', SUNDAY_10AM)).toBe('終了');
    expect(formatDeadlineLabel(undefined, SUNDAY_10AM)).toBe('');
  });
});

describe('isSameTokyoDay', () => {
  it('日本時間の日付で比べる', () => {
    expect(isSameTokyoDay(new Date('2026-12-13T00:30:00+09:00'), new Date('2026-12-13T23:59:00+09:00'))).toBe(true);
    // UTC では同じ日（12/12）だが、日本時間では 12/12 と 12/13
    expect(isSameTokyoDay(new Date('2026-12-12T20:00:00+09:00'), new Date('2026-12-13T08:00:00+09:00'))).toBe(false);
  });
});
