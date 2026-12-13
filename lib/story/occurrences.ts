import type { MarketDayStatus } from "@/lib/market/calendar";

export type StoryOccurrence = {
  marketId: string;
  marketSlug: string;
  marketName: string;
  date: string;
  status: MarketDayStatus;
  note: string | null;
};

export type StoryNotice = {
  id: string;
  market_id: string;
  title: string;
  description: string | null;
  event_date: string;
  end_date: string | null;
  highlight_dates: string[];
};

export const STORY_OCCURRENCE_CHANGED_MESSAGE = "開催回が変更されました。開催回を選び直すか、指定なしで投稿してください。";

export const STORY_PAGE_SIZE = 6;
export const STORY_HISTORY_DAYS = 31;
export const STORY_FUTURE_DAYS = 28;

export function storyOccurrenceKey(market: string, date: string) {
  return `${market}:${date}`;
}

/** 単日指定または明示された見どころの日だけを開催回に載せる。開催日は補完しない。 */
export function noticeMatchesOccurrence(notice: StoryNotice, occurrence: StoryOccurrence) {
  if (notice.market_id !== occurrence.marketId) return false;
  if (occurrence.date < notice.event_date || occurrence.date > (notice.end_date ?? notice.event_date)) return false;
  return !notice.end_date || notice.event_date === notice.end_date || notice.highlight_dates.includes(occurrence.date);
}

export function storyOccurrenceStatus(status: MarketDayStatus, future: boolean): string {
  switch (status) {
    case "open": return future ? "開催予定" : "開催";
    case "special": return "特別開催";
    case "closed": return "休市";
    case "cancelled": return "中止";
  }
}
