import { addDaysToIso, PUBLIC_CALENDAR_WEEKS, toIsoDate, type MarketDayStatus } from "@/lib/market/calendar";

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
  start_time: string | null;
  end_time: string | null;
  location: string | null;
};

export const STORY_OCCURRENCE_CHANGED_MESSAGE = "開催回が変更されました。開催回を選び直してください。";

export const STORY_PAGE_SIZE = 6;
export const STORY_HISTORY_DAYS = 31;
export const STORY_FUTURE_DAYS = 28;

// DB の story_market_occurrences / count_story_occurrence_posts と同じ「終端 - 始端」の上限。
export const STORY_OCCURRENCE_MAX_SPAN_DAYS = 62;

export function getStoryOccurrencePeriod(now: Date) {
  const span = STORY_HISTORY_DAYS + STORY_FUTURE_DAYS - 1;
  if (span > STORY_OCCURRENCE_MAX_SPAN_DAYS) {
    throw new RangeError("近況の表示期間が開催回の取得上限を超えています");
  }
  const today = toIsoDate(now);
  return { today, p_from: addDaysToIso(today, -STORY_HISTORY_DAYS), p_to: addDaysToIso(today, STORY_FUTURE_DAYS - 1) };
}

/** 来訪者が見る開催日程は8週。投稿対象の4週上限とは別。 */
export function storyBrowseEnd(today: string) {
  return addDaysToIso(today, PUBLIC_CALENDAR_WEEKS.landing * 7 - 1);
}

export function isStoryId(value: string) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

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


/** 公開アーカイブの月送り下限。2/29 は前年の2/28に丸める。 */
export function storyArchiveStart(today: string) {
  const [year, month, day] = today.split("-").map(Number);
  const maxDay = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
  return `${year - 1}-${String(month).padStart(2, "0")}-${String(Math.min(day, maxDay)).padStart(2, "0")}`;
}

/** 月ごとに取得し、公開範囲の前後は問い合わせない。 */
export function storyArchiveMonthRange(month: string, today: string, futureEnd: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const start = storyArchiveStart(today);
  if (month < start.slice(0, 7) || month > futureEnd.slice(0, 7)) return null;
  const [year, monthNumber] = month.split("-").map(Number);
  const first = `${month}-01`;
  const last = `${month}-${new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()}`;
  return { p_from: first < start ? start : first, p_to: last > futureEnd ? futureEnd : last };
}
