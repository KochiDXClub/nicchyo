import Link from "next/link";
import Image from "next/image";
import { MapPin, Search } from "lucide-react";
import MarketEmblem from "@/components/MarketEmblem";
import { buttonClass } from "@/components/ui";
import { getLocale, getSiteText, getT } from "@/lib/i18n/server";
import LanguageSwitcher from "@/components/navigation/LanguageSwitcher";
import { nextSundayCalendarText } from "./NextSundayCalendar";
// 使い方・開催のご案内など、下のセクションの見た目もこのCSSに頼っている（消さない）
import "./landing.css";
import LandingHeroPc from "./LandingHeroPc";
import MapFab from "./MapFab";
import type { LandingMarketDay } from "./upcomingMarketDays";

/**
 * 最初の一画面。写真を地にして、上から「ヘッダー（nicchyoのロゴ・言語）→ 見出し →（下に）マップをみる → 今週の開催日 → 検索」の順に並べる。
 * 「マップをみる」は、この画面では大きなボタン。画面を過ぎてスクロールすると、右下の丸いボタン（MapFab）が出る。
 * 飾り（旗・判子・キャラクター・柑橘・葉）は置かない。写真と白い文字だけで、落ち着いた入口にする。
 *
 * 広い画面（md以上）は、左に文字・右に写真と開催予定の別の構成（LandingHeroPc）。この写真地の見た目はスマホ用。
 *
 * 内容は上から積む（下端には貼りつけない）。ブラウザの下のツールバーが重なっても、検索が隠れない。
 * 写真は画面の向きで出し分ける。スマートフォンは縦長の「上から見た通り」、
 * 広い画面は横長の「屋台の通り」。<picture> で、見ない方の写真は読み込まない
 */
export default async function LandingHero({ marketDays, showOutingSupport = false }: { marketDays: LandingMarketDay[]; showOutingSupport?: boolean }) {
  const [locale, t, s] = await Promise.all([getLocale(), getT(), getSiteText()]);
  const nextText = marketDays[0] ? nextSundayCalendarText(marketDays[0], t, locale) : null;

  return (
    // MapFab は、ここ全体（スマホ・PCどちらの最初の画面）が画面の上へ出たら出す
    <div id="landing-hero">
      <LandingHeroPc marketDays={marketDays} showOutingSupport={showOutingSupport} />
      <section
        aria-labelledby="landing-title"
        className="relative flex min-h-[100svh] flex-col bg-nicchyo-base md:hidden"
      >
        {/* ヘッダー：ロゴと言語だけ */}
        <header className="relative z-20 px-gutter pt-[var(--safe-top,0px)]">
          <div className="mx-auto flex h-16 max-w-[64rem] items-center justify-between">
            <Link href="/" aria-label="nicchyo" className="flex min-h-tap items-center">
              <Image src="/images/nicchyo-logo.webp" alt="nicchyo" width={516} height={240} priority className="h-11 w-auto" />
            </Link>
            <LanguageSwitcher tone="page" />
          </div>
        </header>

        {/* ひとつの画面、ひとつの言葉、ひとつの操作 */}
        <div className="flex flex-1 flex-col items-center justify-center px-gutter pb-[calc(2rem+var(--safe-bottom,0px))] text-center">
          <MarketEmblem className="h-auto w-52 text-nicchyo-ink" />
          <h1 id="landing-title" className="mt-6 text-nicchyo-ink">
            <span className="sr-only">nicchyo：</span>
            <span className="block text-4xl font-black leading-[1.15]">
              {s("landing.hero.title1")}
              <br />
              {s("landing.hero.title2")}
            </span>
          </h1>

          {/* 大きな数字：次の日曜はいつ */}
          {marketDays[0] && nextText && (
            <Link
              href="/calendar"
              aria-label={s("landing.hero.calendarLink")}
              className="mt-6 flex min-h-tap items-baseline gap-3 text-nicchyo-ink"
            >
              <span className="font-display text-fig-lg">
                {marketDays[0].month}/{marketDays[0].day}
              </span>
              <span className="text-lg font-bold">
                {nextText.weekdayText}・{nextText.statusText}
              </span>
            </Link>
          )}

          <div className="mt-8 w-full max-w-[24rem]">
            {/* いちばんしてほしいこと：地図をひらく */}
            <Link href="/map" className={buttonClass({ size: "lg", className: "h-16 w-full text-xl" })}>
              <MapPin aria-hidden className="h-6 w-6" />
              {s("landing.hero.mapButton")}
            </Link>

            {/* お店さがし。地図をひらき、検索バーにこの語を入れて絞り込む（/map?q=） */}
            <form
              action="/map"
              method="get"
              role="search"
              className="mt-3 flex min-w-0 items-center gap-1 rounded-chip border-2 border-nicchyo-ink bg-white pl-5 pr-1"
            >
              <label htmlFor="landing-search" className="sr-only">
                {s("landing.hero.searchLabel")}
              </label>
              <input
                id="landing-search"
                name="q"
                type="search"
                enterKeyHint="search"
                placeholder={s("landing.hero.searchPlaceholder")}
                className="h-12 min-w-0 flex-1 bg-transparent text-base text-nicchyo-ink outline-none placeholder:text-nicchyo-ink/45"
              />
              <button type="submit" aria-label={s("landing.hero.searchButton")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-nicchyo-ink text-white">
                <Search aria-hidden className="h-5 w-5" />
              </button>
            </form>
          </div>
        </div>
      </section>
      <MapFab afterId="landing-hero" />
    </div>
  );
}
