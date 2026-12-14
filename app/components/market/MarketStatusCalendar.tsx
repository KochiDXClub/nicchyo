"use client";

import Link from "next/link";
import NextSundayCalendar, { nextSundayCalendarText } from "@/app/(public)/_landing/NextSundayCalendar";
import { toLandingMarketDay } from "@/app/(public)/_landing/upcomingMarketDays";
import { useLocale, useT } from "@/lib/i18n/LocaleContext";
import { getStatusPresentation, type MarketCalendarDate } from "@/lib/market/calendar";

// 日めくりカレンダーは本体（14.4rem × 15.6rem）を scale-[0.52] で小さく出し、
// 囲みの横 7.6rem × 縦 8.2rem は本体 × 0.52 の目安に合わせている
type Props = {
  date: MarketCalendarDate;
  className?: string;
};

/**
 * 近況ページの上に出す「次の開催」の案内（LP と同じ日めくりカレンダー）。カレンダーページへのリンクになる。
 *
 * 以前は MarketStatusBar の placement="page" が担っていたが、日めくりカレンダーは
 * 文字列を props で受け取る形になり、ここで useT()/useLocale() から渡す。
 * 平常の「開催」は日めくりの札に出ているので横には何も出さず、
 * 中止・休市は赤い札、特別開催は黄色の札を横に添えて目立たせる。
 */
export default function MarketStatusCalendar({ date, className = "" }: Props) {
  const t = useT();
  const locale = useLocale();

  const { day, marketName, status } = date;
  if (!status) return null;
  const { label, tone } = getStatusPresentation(status);
  const marketDay = toLandingMarketDay(date);
  // 日めくりの曜日欄には市の名前だけを出す（「木曜市」と書けば木曜だとわかる）。
  // 「日曜日 日曜市」「木曜日 木曜市」のように曜日と市名を並べない
  const baseText = nextSundayCalendarText(marketDay, t, locale, label);
  const text = { ...baseText, marketName: marketName ? t(marketName) : t("日曜市") };

  return (
    <div className={`flex items-center gap-4 ${className}`}>
      <Link
        href="/calendar"
        prefetch={false}
        aria-label={text.ariaText}
        className="shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
      >
        <span className="relative block h-[8.2rem] w-[7.6rem] shrink-0">
          <NextSundayCalendar marketDay={marketDay} text={text} className="origin-top-left scale-[0.52]" />
        </span>
      </Link>
      {(tone !== "neutral" || day?.note) && (
        <div className="min-w-0">
          {tone !== "neutral" && (
            <p className={`inline-block rounded-btn px-3 py-1.5 text-sm font-black ${
              tone === "alert" ? "bg-rose-500 text-white" : "bg-nicchyo-accent text-nicchyo-ink"
            }`}>
              {t(label)}
            </p>
          )}
          {day?.note && <p className="mt-1 text-xs leading-relaxed text-nicchyo-ink/70">{day.note}</p>}
        </div>
      )}
    </div>
  );
}
