import { addDaysToDateString, nextWeekdayJstString, todayJstString } from "@/lib/time/jstDate";
import { WEEKDAY_JA } from "@/lib/market/marketPick";
import type { ScheduleAdminData, ScheduleMarket } from "./adminTypes";
import { marketOccurrences, type MarketOccurrence } from "./calendar";

/** 開催日ごとの編集で並べる期間。最初の開催曜日から6回分と、その間の特別開催。 */
const SPAN_DAYS = 41;

export function weekdayOf(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** from（省略時は今日）以降の開催回。休市・中止の回も状態付きで含む。 */
export function upcomingOccurrences(data: Pick<ScheduleAdminData, "marketDays"> & { market: ScheduleMarket }, from = todayJstString()): MarketOccurrence[] {
  const first = addDaysToDateString(from, (data.market.weekday - weekdayOf(from) + 7) % 7);
  return marketOccurrences(data.market.weekday, data.marketDays ?? [], from, addDaysToDateString(first, SPAN_DAYS));
}

export function isHeld({ status }: MarketOccurrence) {
  return status !== "closed" && status !== "cancelled";
}

/** 「2026-12-24（木） 休市・中止」のような、開催回の表示名。 */
export function occurrenceLabel(day: MarketOccurrence) {
  const note = !isHeld(day) ? " 休市・中止" : day.status === "special" ? " 特別開催" : "";
  return `${day.date}（${WEEKDAY_JA[weekdayOf(day.date)]}）${note}`;
}

/** 公開地図が対象にする次の開催日。公開地図と同じく、開催曜日だけを数える。 */
export function nextPublicDate(market: ScheduleMarket) {
  return nextWeekdayJstString(market.weekday);
}

/** 保存した予定が公開地図に出るかの説明。マップ編集と出店予定管理で同じ文を使う。 */
export function publicationText({ market, enabled }: { market: ScheduleMarket; enabled: boolean }, date?: string) {
  if (!market.is_public) return `${market.name}は非公開です。予定を保存しても公開地図には出ません。`;
  if (!enabled) return "公開地図は旧配置を使用中です。予定を保存しても公開されません。";
  if (date && weekdayOf(date) !== market.weekday) return "公開地図は開催曜日の予定だけを使います。曜日外の特別開催の予定は出ません。";
  return "公開地図は対象日になると掲載条件を満たす店舗の予定を反映します。";
}
