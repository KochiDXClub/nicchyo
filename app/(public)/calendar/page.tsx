import Link from "next/link";
import SiteGuideLink from "@/app/components/SiteGuideLink";
import type { Metadata } from "next";
import NavigationBar from "../../components/NavigationBar";
import MarketCalendarView from "./components/MarketCalendarView";
import { addDaysToIso, getMarketCalendarDates, PUBLIC_CALENDAR_WEEKS } from "@/lib/market/calendar";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import { MarketStall, PageShell } from "@/components/ui";
import { findNextMarketDate } from "./marketFilter";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "市の開催カレンダー",
  description:
    "高知の市の開催状況とこれからのイベント予定。荒天中止や特別開催のお知らせもここで確認できます。",
};

export default async function MarketCalendarPage() {
  const calendar = await loadPublicMarketCalendar().catch(() => null);
  const dates = calendar ? getMarketCalendarDates(calendar, PUBLIC_CALENDAR_WEEKS.full) : [];
  const next = findNextMarketDate(dates);
  // 日曜市の月カレンダー。取得できた期間だけを確かな情報として塗る（それ以外の日曜は未定）
  const sundayMarket = calendar?.markets.find((market) => market.weekday === 0);
  const monthCalendar =
    calendar && sundayMarket
      ? {
          marketId: sundayMarket.id,
          events: sundayMarket.events,
          days: sundayMarket.days,
          knownRange: {
            from: calendar.todayIso,
            to: addDaysToIso(calendar.todayIso, PUBLIC_CALENDAR_WEEKS.landing * 7 - 1),
          },
        }
      : null;
  const title = next?.marketName ? "市の開催カレンダー" : "日曜市カレンダー";

  const heading = (
    <>
      <div className="flex items-center gap-4">
        <div className="w-24 shrink-0 rounded-panel bg-cream-raised p-2 shadow-photo">
          <MarketStall />
        </div>
        <h1 className="text-2xl font-black leading-tight tracking-tight">{title}</h1>
      </div>
    </>
  );
  const notice = !calendar ? (
    <p role="status" className="mt-5 rounded-card bg-cream-raised px-5 py-4 text-lg font-bold text-forest">開催状況を取得できませんでした</p>
  ) : dates.length === 0 ? (
    <p className="mt-5 rounded-card bg-cream-raised px-5 py-4 text-lg font-bold text-forest">公開中の予定はありません</p>
  ) : null;

  // 一覧の下に添える。当日の様子（近況）と、掲載の誤りを知らせる窓口
  const footer = (
    <div className="mt-6 border-t border-cream-line pt-4">
      <div className="flex flex-col items-start">
        <Link href="/story" className="inline-flex min-h-tap items-center text-base font-bold text-forest underline underline-offset-4">
          出店者の近況を見る
        </Link>
        <Link
          href="/contact?category=bug#corrections"
          className="inline-flex min-h-tap items-center text-base font-bold text-forest underline underline-offset-4"
        >
          掲載情報の訂正を知らせる
        </Link>
        <SiteGuideLink />
      </div>
    </div>
  );

  return (
    <PageShell as="main" topNav>
      <MarketCalendarView
        heading={heading}
        dates={dates}
        notice={notice}
        footer={footer}
        monthCalendar={monthCalendar}
      />

      <NavigationBar backBarOnTop />
    </PageShell>
  );
}
