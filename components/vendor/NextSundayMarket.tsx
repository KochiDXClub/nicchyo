"use client";

import { useMemo } from "react";
import { getMarketCalendarDates, PUBLIC_CALENDAR_WEEKS, type MarketCalendar } from "@/lib/market/calendar";
import { useMarketCalendar } from "@/lib/market/useMarketCalendar";

/** A calendar date for the market, not a promise that this vendor will attend. */
export function nextSundayMarketDate(calendar: MarketCalendar) {
  const market = calendar.markets.find(({ slug }) => slug === "nichiyo");
  if (!market) return null;
  return getMarketCalendarDates(
    { ...calendar, markets: [market] },
    PUBLIC_CALENDAR_WEEKS.landing,
    { includeEventDates: false },
  ).find(({ status }) => status === "open" || status === "special") ?? null;
}

export default function NextSundayMarket() {
  const { calendar, loading, error } = useMarketCalendar();
  const next = useMemo(() => nextSundayMarketDate(calendar), [calendar]);

  const label = loading
    ? "日曜市の開催日を確認中"
    : error || !next
      ? "次の日曜市の開催日は未確認"
      : next.dateIso === calendar.todayIso
        ? `今日の日曜市：${next.dateLabel}`
        : `次の日曜市：${next.dateLabel}`;

  return <p className="inline-flex rounded-full bg-amber-100/80 px-3 py-1 text-sm font-bold text-amber-900">{label}</p>;
}
