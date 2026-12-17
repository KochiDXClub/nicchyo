import Link from "next/link";
import Image from "next/image";
import { buttonClass, SymbolMap, SymbolSearch } from "@/components/ui";
import { PHOTOS } from "./content";
import { getLocale, getSiteText, getT } from "@/lib/i18n/server";
import LanguageSwitcher from "@/components/navigation/LanguageSwitcher";
import NextSundayCalendar, {
  nextSundayCalendarText,
} from "./NextSundayCalendar";
// 使い方・開催のご案内など、下のセクションの見た目もこのCSSに頼っている（消さない）
import "./landing.css";
import LandingHeroPc from "./LandingHeroPc";
import MapFab from "./MapFab";
import type { LandingMarketDay } from "./upcomingMarketDays";

/**
 * 最初の一画面（B「イラスト中心」）。通りと屋台の絵を主役にし、文字は見出しと一言だけ。
 * 上から「ヘッダー → 絵 → 見出し → マップをみる → さがす → 地図・開催日・お気に入り」の順に並べる。
 * 「マップをみる」は、この画面では大きなボタン。画面を過ぎてスクロールすると、右下の丸いボタン（MapFab）が出る。
 *
 * 広い画面（md以上）は、左に文字・右に写真と開催予定の別の構成（LandingHeroPc）。この絵の見た目はスマホ用。
 */
export default async function LandingHero({
  marketDays,
  showOutingSupport = false,
}: {
  marketDays: LandingMarketDay[];
  showOutingSupport?: boolean;
}) {
  const [locale, t, s] = await Promise.all([
    getLocale(),
    getT(),
    getSiteText(),
  ]);
  const nextText = marketDays[0]
    ? nextSundayCalendarText(marketDays[0], t, locale)
    : null;
  return (
    // MapFab は、ここ全体（スマホ・PCどちらの最初の画面）が画面の上へ出たら出す
    <div id="landing-hero">
      <LandingHeroPc
        marketDays={marketDays}
        showOutingSupport={showOutingSupport}
      />
      <section
        aria-labelledby="landing-title"
        className="flex flex-col bg-nicchyo-base md:hidden"
      >
        {/* ヘッダー：左にロゴ、右に言語 */}
        <header className="border-b-3 border-nicchyo-ink bg-nicchyo-base px-4 pt-[var(--safe-top,0px)]">
          <div className="flex h-16 items-center justify-between">
            <Link
              href="/"
              aria-label="nicchyo"
              className="flex min-h-tap items-center"
            >
              <Image
                src="/images/nicchyo-logo.webp"
                alt="nicchyo"
                width={516}
                height={240}
                priority
                className="h-11 w-auto"
              />
            </Link>
            <LanguageSwitcher tone="page" />
          </div>
        </header>

        <div className="px-4 pb-[calc(6rem+var(--safe-bottom,0px))] pt-4">
          {/* 写真：日曜市の実際の通り（市場らしさを写真で伝える） */}
          <div className="relative aspect-[4/3] overflow-hidden rounded-tile bg-sky-soft ring-1 ring-line-warm">
            <Image
              src={PHOTOS.overview.src}
              alt={s("landing.hero.photoAlt")}
              fill
              sizes="100vw"
              priority
              className="object-cover"
            />
          </div>

          <h1 id="landing-title" className="mt-6">
            <span className="sr-only">nicchyo：</span>
            <span className="inline-block rounded-chip bg-leaf-soft px-3 py-0.5 text-xs font-bold text-nicchyo-ink">
              {s("landing.hero.kicker")}
            </span>
            <span className="mt-1 block text-4xl font-black text-nicchyo-ink">
              <span className="block">{s("landing.hero.title1")}</span>
              <span className="block">{s("landing.hero.title2")}</span>
            </span>
          </h1>

          {/* いちばんしてほしいこと：地図をひらく（この画面を過ぎると、右下の丸いボタンに替わる） */}
          <Link
            href="/map"
            className={buttonClass({ size: "lg", className: "mt-6 w-full" })}
          >
            <SymbolMap aria-hidden className="h-9 w-9" />
            {s("landing.hero.mapButton")}
          </Link>

          {/* お店さがし。地図をひらき、検索バーにこの語を入れて絞り込む（/map?q=） */}
          <form
            action="/map"
            method="get"
            role="search"
            className="mt-4 flex min-w-0 items-center gap-2 rounded-chip border border-nicchyo-ink/65 bg-white py-1 pl-2 pr-1.5"
          >
            <SymbolSearch className="h-9 w-9 shrink-0" />
            <label htmlFor="landing-search" className="sr-only">
              {s("landing.hero.searchLabel")}
            </label>
            <input
              id="landing-search"
              name="q"
              type="search"
              enterKeyHint="search"
              placeholder={s("landing.hero.searchPlaceholder")}
              className="h-12 min-w-0 flex-1 bg-transparent text-base font-bold text-nicchyo-ink focus-visible:rounded-btn focus-visible:outline focus-visible:outline-2 focus-visible:outline-nicchyo-ink placeholder:font-medium placeholder:text-nicchyo-ink/70"
            />
            <button
              type="submit"
              className="min-h-tap shrink-0 rounded-chip bg-nicchyo-ink px-4 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nicchyo-ink"
            >
              {s("landing.hero.searchButton")}
            </button>
          </form>

          {/* 開催日：日めくりを原寸で、中央に。見出しは添えず、押すと開催日の画面へ */}
          {marketDays[0] && nextText && (
            <Link
              href="/calendar"
              prefetch={false}
              aria-label={s("landing.hero.calendarLink")}
              className="mt-10 flex justify-center rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
            >
              <NextSundayCalendar marketDay={marketDays[0]} text={nextText} />
            </Link>
          )}
        </div>
      </section>
      <MapFab afterId="landing-hero" />
    </div>
  );
}
