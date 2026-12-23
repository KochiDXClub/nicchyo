/**
 * 丁目ごとの混み具合（chome_presence_10min、#1069 PR-8）で、端末と API が共に守る決まり。
 * 理由は docs/privacy/location-analytics-self-assessment.md の 7 章。
 */

/** 送ってよい区分。DB の public.analytics_area と揃える。outside は会場の外、unknown は丁目が分からない */
export const PRESENCE_AREAS = ["1", "2", "3", "4", "5", "6", "7", "outside", "unknown"] as const;
export type PresenceArea = (typeof PRESENCE_AREAS)[number];

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const START_HOUR = 5;
const END_HOUR = 16;

/** 日曜の 5〜16 時（日本時間）か。16:00 ちょうどは含まない */
export function isPresenceWindow(now: Date): boolean {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const hour = jst.getUTCHours();
  return jst.getUTCDay() === 0 && hour >= START_HOUR && hour < END_HOUR;
}
