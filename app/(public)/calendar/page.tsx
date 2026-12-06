import Link from "next/link";
import SiteGuideLink from "@/app/components/SiteGuideLink";
import type { Metadata } from "next";
import NavigationBar from "../../components/NavigationBar";
import MarketCalendarView from "./components/MarketCalendarView";
import { addDaysToIso, getMarketCalendarDates, PUBLIC_CALENDAR_WEEKS } from "@/lib/market/calendar";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import { EmptyStall, PageShell, SymbolCalendar, SymbolNews } from "@/components/ui";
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
      <div className="flex items-center gap-3">
        <span className="sticker flex h-16 w-16 shrink-0 items-center justify-center rounded-tile bg-sun">
          <SymbolCalendar className="h-11 w-11" />
        </span>
        <h1 className={`font-black leading-tight text-nicchyo-ink ${"text-2xl"}`}>{title}</h1>
      </div>
      <SiteGuideLink />
    </>
  );
  const notice = !calendar ? (
    <div role="status" className="mt-5 flex flex-col items-center text-center">
      <EmptyStall className="h-36 w-auto" />
      <p className="mt-2 text-lg font-black">いま、読み込めません</p>
      <p className="mt-1 text-sm">しばらくしてから、もう一度ひらいてね。</p>
    </div>
  ) : dates.length === 0 ? (
    <div className="mt-5 flex flex-col items-center text-center">
      <EmptyStall className="h-36 w-auto" />
      <p className="mt-2 text-lg font-black">予定はまだありません</p>
    </div>
  ) : null;

  // 一覧の下に添える。当日の様子（近況）と、掲載の誤りを知らせる窓口
  const footer = (
    <div className="mt-6 border-t border-line-warm pt-4">
      <div className="flex flex-wrap gap-3">
        <Link href="/story" className="sticker inline-flex min-h-tap items-center gap-2 rounded-chip bg-white px-4 text-sm font-bold">
          <SymbolNews className="h-7 w-7" />
          近況
        </Link>
        <Link
          href="/contact?category=bug#corrections"
          className="inline-flex min-h-tap items-center px-2 text-sm font-semibold underline underline-offset-4"
        >
          情報のまちがいを知らせる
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
