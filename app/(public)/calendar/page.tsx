import Link from "next/link";
import SiteGuideLink from "@/app/components/SiteGuideLink";
import type { Metadata } from "next";
import NavigationBar from "../../components/NavigationBar";
import MarketCalendarView from "./components/MarketCalendarView";
import { getMarketCalendarDates, PUBLIC_CALENDAR_WEEKS } from "@/lib/market/calendar";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import { EmptyStall, PageShell, SymbolCalendar, SymbolNews } from "@/components/ui";
import { getLocale } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/config";
import { findNextMarketDate } from "./marketFilter";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "市の開催カレンダー",
  description:
    "高知の市の開催状況とこれからのイベント予定。荒天中止や特別開催のお知らせもここで確認できます。",
};

export default async function MarketCalendarPage({ searchParams }: { searchParams: Promise<{ date?: string; market?: string }> }) {
  const [calendar, locale, params] = await Promise.all([loadPublicMarketCalendar().catch(() => null), getLocale(), searchParams]);
  const storyPath = localizePath("/story", locale);
  const dates = calendar ? getMarketCalendarDates(calendar, PUBLIC_CALENDAR_WEEKS.full) : [];
  // 月カレンダー「開催予定」は一覧より長い期間を塗る。取得できた期間の外の日は未定として空けて描く
  const monthDates = calendar ? getMarketCalendarDates(calendar, PUBLIC_CALENDAR_WEEKS.landing) : [];
  const next = findNextMarketDate(dates);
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
        <Link href={storyPath} className="sticker inline-flex min-h-tap items-center gap-2 rounded-chip bg-white px-4 text-sm font-bold">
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
        monthDates={monthDates}
        initialDate={typeof params.date === "string" ? params.date : undefined}
        initialMarket={typeof params.market === "string" ? params.market : undefined}
        story={calendar ? { path: storyPath, today: calendar.todayIso, markets: calendar.markets.map(({ id, name, slug }) => ({ id, name, slug })) } : undefined}
      />

      <NavigationBar backBarOnTop />
    </PageShell>
  );
}
