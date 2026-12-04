import Link from "next/link";
import SiteGuideLink from "@/app/components/SiteGuideLink";
import type { Metadata } from "next";
import NavigationBar from "../../components/NavigationBar";
import MarketCalendarView from "./components/MarketCalendarView";
import { addDaysToIso, getMarketCalendarDates, PUBLIC_CALENDAR_WEEKS } from "@/lib/market/calendar";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import MarketEmblem from "@/components/MarketEmblem";
import { PageShell } from "@/components/ui";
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
      <h1 className="font-black leading-none text-3xl">{title}</h1>
      <p className="sr-only">各市の開催状況と、これからの予定を確認できます。</p>
    </>
  );
  const notice = !calendar ? (
    <div className="mt-10 flex flex-col items-center text-center">
      <MarketEmblem className="h-auto w-40 text-nicchyo-ink" />
      <p role="status" className="mt-4 text-lg font-bold">開催状況を取得できませんでした</p>
      <p className="text-base text-nicchyo-ink/70">時間をおいて、もう一度ひらいてください</p>
    </div>
  ) : dates.length === 0 ? (
    <p className="mt-5">公開中の市の予定はありません。</p>
  ) : null;

  // 一覧の下に添える。当日の様子（近況）と、掲載の誤りを知らせる窓口
  const footer = (
    <div className="mt-6 border-t-2 border-nicchyo-ink pt-4">
      <SiteGuideLink />
      <div className="mt-1 flex flex-wrap gap-x-5">
        <Link href="/story" className="inline-flex min-h-tap items-center text-base font-semibold underline underline-offset-4">
          出店者の近況を見る
        </Link>
        <Link
          href="/contact?category=bug#corrections"
          className="inline-flex min-h-tap items-center text-base font-semibold underline underline-offset-4"
        >
          掲載情報の訂正を知らせる
        </Link>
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
