import { cn } from "@/lib/utils/cn";
import type { Locale } from "@/lib/i18n/config";
import type { Translate } from "@/lib/i18n/translate";
import { getStatusPresentation } from "@/lib/market/calendar";
import { isOff, monthLabel, type LandingMarketDay } from "./upcomingMarketDays";
import "./landing.css";

/** 日めくりカレンダーに出す、言語に合わせた文字列（呼び出し側で作って渡す） */
export type NextSundayCalendarText = {
  /** 月の見出し（「11月」 / "Nov"） */
  monthText: string;
  /** 日の後ろに付ける単位（「日」。英語は空） */
  dayUnit: string;
  /** 開催状態のチップ（「開催」 / "Open" など） */
  statusText: string;
  /** 市の名前（「日曜市」）。曜日は出さない（市の名前で日付が分かるため） */
  marketName?: string;
  /** 読み上げ用の文（「次の日曜市は11月8日、開催」） */
  ariaText: string;
};

/**
 * NextSundayCalendar に渡す文字列を組み立てる。
 * この部品はサーバー・クライアントどちらからも使うため、ここでは
 * `getT()`（next/headers）を読まず、呼び出し側が持っている t と locale で作る。
 */
export function nextSundayCalendarText(
  next: LandingMarketDay,
  t: Translate,
  locale: Locale,
  statusLabel = getStatusPresentation(next.status).label,
): NextSundayCalendarText {
  const statusText = t(statusLabel);
  const dateLabel =
    locale === "en"
      ? `${monthLabel(next.month, locale)} ${next.day}`
      : `${next.month}月${next.day}日`;
  return {
    monthText: monthLabel(next.month, locale),
    dayUnit: locale === "en" ? "" : "日",
    statusText,
    ariaText: next.marketName
      ? t("{market}は{date}、{status}")
          .replace("{market}", t(next.marketName))
          .replace("{date}", dateLabel)
          .replace("{status}", statusText)
      : t("次の日曜市は{date}、{status}")
          .replace("{date}", dateLabel)
          .replace("{status}", statusText),
    marketName: next.marketName ? t(next.marketName) : undefined,
  };
}

/**
 * 日めくりカレンダー（次の日曜）。後ろに2枚重ねる。
 * 「次の日曜市は、いつ？」と、PCのトップの写真の上で同じ見た目を使う。
 * 文字列は text で受け取る（サーバー専用の処理を持ち込まないため）
 */
export default function NextSundayCalendar({
  marketDay: next,
  className,
  text,
}: {
  marketDay: LandingMarketDay;
  className?: string;
  text: NextSundayCalendarText;
}) {
  return (
    <div
      className={cn("relative mx-auto h-[17rem] w-[14.4rem]", className)}
      role="img"
      aria-label={text.ariaText}
    >
      <span
        aria-hidden
        className="sticker absolute inset-0 -translate-x-2 translate-y-1.5 -rotate-[5deg] rounded-tile bg-white"
      />
      <span
        aria-hidden
        className="sticker absolute inset-0 translate-x-2 translate-y-2 rotate-[5deg] rounded-tile bg-sun-soft"
      />
      <span className="landing-cal-page sticker absolute inset-0 flex flex-col items-center overflow-hidden rounded-tile bg-white pt-3.5">
        <span
          aria-hidden
          className="landing-cal-rings absolute -top-1.5 inset-x-0 z-[2] flex justify-center gap-11"
        >
          <i />
          <i />
          <i />
        </span>
        <span className="landing-cal-head absolute inset-x-0 top-0 h-[3.6rem] border-b-3 border-nicchyo-ink bg-sun" />
        <span className="relative z-[1] mt-2 text-xl font-black tracking-widest text-nicchyo-ink">
          {text.monthText}
        </span>
        <span className="mt-4 flex items-baseline font-display leading-none text-nicchyo-ink">
          <span className="text-[5rem]">{next.day}</span>
          {text.dayUnit && (
            <span className="ml-1 text-2xl font-black">{text.dayUnit}</span>
          )}
        </span>
        {text.marketName && (
          <span className="mt-2 max-w-full truncate px-3 text-base font-black text-nicchyo-ink">
            {text.marketName}
          </span>
        )}
        <span
          className={cn(
            "mt-3 rounded-chip border-3 border-nicchyo-ink px-5 py-1 text-base font-black leading-6",
            isOff(next.status)
              ? "bg-nicchyo-ink/5 text-nicchyo-ink/55"
              : "bg-leaf-soft text-nicchyo-ink",
          )}
        >
          {text.statusText}
        </span>
      </span>
    </div>
  );
}
