"use client";

import Link from "next/link";
import {
  getStatusPresentation,
  shouldSurfaceOnMap,
  type MarketCalendarDate,
} from "@/lib/market/calendar";

import { useLocale, useT } from "@/lib/i18n/LocaleContext";
import { usePageVisibility } from "@/lib/pageVisibility/PageVisibilityContext";

type Props = {
  date?: MarketCalendarDate;
  className?: string;
};

const TONE_CLASS = {
  neutral: "bg-white text-nicchyo-ink ring-1 ring-black/5",
  alert: "bg-rose-500 text-white",
  highlight: "bg-nicchyo-accent text-nicchyo-ink",
} as const;

const ENGLISH_DATE = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/**
 * 「今週の日曜市：開催 / 荒天中止」を1行で伝えるバー（マップ用）。
 * 例外の詳細は同日を選択した近況で読める。
 * ページ最上部に出す日めくりカレンダー版は MarketStatusCalendar。
 * 例外（中止・臨時休市・特別開催）のときだけ出す。平常時まで常設すると
 * 検索バーを押し下げるだけのノイズになるため。
 */
export default function MarketStatusBar({ date, className = "" }: Props) {
  const { isLinkVisible } = usePageVisibility();
  const t = useT();
  const locale = useLocale();
  if (!date?.status) return null;
  const { status, day, dateLabel, marketName } = date;

  // 平常時に出さない。ステータス未登録（null）も平常扱い。
  if (!shouldSurfaceOnMap(status)) return null;

  const { label, tone } = getStatusPresentation(status);

  const canOpen = isLinkVisible("/story");
  const classNames = `flex items-center gap-2 rounded-full px-4 py-2 text-sm shadow-sm ${TONE_CLASS[tone]} ${className}`;
  const content = (
    <>
      <span className="shrink-0 font-bold">{locale === "en" ? ENGLISH_DATE.format(new Date(`${date.dateIso}T00:00:00Z`)) : dateLabel}</span>
      {marketName && <span className="min-w-0 truncate font-bold">{marketName}</span>}
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
          tone === "neutral" ? "bg-nicchyo-primary/15 text-nicchyo-ink" : "bg-black/15"
        }`}
      >
        {t(label)}
      </span>
      {day?.note && <span className="truncate opacity-90">{day.note}</span>}
      {canOpen && <svg
        className="ml-auto h-4 w-4 shrink-0 opacity-50"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
      </svg>}
    </>
  );
  return canOpen ? (
    <Link href={`/story?date=${date.dateIso}`} prefetch={false} className={`${classNames} transition active:scale-[0.99]`}>{content}</Link>
  ) : <p className={classNames}>{content}</p>;
}
