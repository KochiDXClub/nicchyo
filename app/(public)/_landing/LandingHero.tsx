import Link from "next/link";
import Image, { getImageProps } from "next/image";
import { ArrowRight, CalendarDays, MapPin, Search } from "lucide-react";
import { getLocale, getSiteText, getT } from "@/lib/i18n/server";
import LanguageSwitcher from "@/components/navigation/LanguageSwitcher";
import NextSundayCalendar, { nextSundayCalendarText } from "./NextSundayCalendar";
import { PHOTOS } from "./content";
import { PHOTO_TEXT_SHADOW } from "@/lib/ui/photoText";
// 使い方・開催のご案内など、下のセクションの見た目もこのCSSに頼っている（消さない）
import "./landing.css";
import LandingHeroPc from "./LandingHeroPc";
import MapFab from "./MapFab";
import RevealOnScroll from "./RevealOnScroll";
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
  const common = { alt: s("landing.hero.photoAlt"), sizes: "100vw", priority: true } as const;
  const {
    props: { srcSet: tallSrcSet, ...imgProps },
  } = getImageProps({ ...common, src: PHOTOS.overview.src, width: PHOTOS.overview.width, height: PHOTOS.overview.height });

  return (
    // MapFab は、ここ全体（スマホ・PCどちらの最初の画面）が画面の上へ出たら出す
    <div id="landing-hero">
      <LandingHeroPc marketDays={marketDays} showOutingSupport={showOutingSupport} />
      <section
        aria-labelledby="landing-title"
        className="relative flex min-h-[100svh] flex-col overflow-hidden bg-forest-deep md:hidden"
      >
      <picture>
        <source media="(min-width: 768px)" srcSet="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" />
        <source srcSet={tallSrcSet} />
        {/* getImageProps で最適化済みの <img>（art direction のため next/image ではなく <picture> で組む） */}
        <img {...imgProps} alt={common.alt} className="absolute inset-0 h-full w-full object-cover brightness-105" />
      </picture>
      {/* 下から深緑でうっすら暗くして、写真の上でも白い文字と大きなボタンが読めるようにする */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-forest-deep/60 to-transparent" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[26rem] bg-gradient-to-t from-forest-deep via-forest-deep/70 to-transparent" />

      {/* ヘッダー：写真の上にクリームの札を2つ浮かべる（ロゴ・言語） */}
      <header className="relative z-20 px-gutter pt-[calc(var(--safe-top,0px)+0.75rem)] md:px-10">
        <div className="mx-auto flex max-w-[64rem] items-center justify-between">
          <Link href="/" aria-label="nicchyo" className="flex h-tap items-center rounded-chip bg-cream-raised px-4 shadow-photo">
            <Image
              src="/images/nicchyo-logo.webp"
              alt="nicchyo"
              width={516}
              height={240}
              priority
              className="h-9 w-auto"
            />
          </Link>
          <LanguageSwitcher tone="page" className="rounded-chip bg-cream-raised p-1 shadow-photo" />
        </div>
      </header>

      {/* 見出しは短く。下に大きな主ボタン、その下に検索（親指の届く側） */}
      <div className="relative z-10 flex flex-1 flex-col justify-end px-gutter pb-[calc(6rem+var(--safe-bottom,0px))] pt-10 md:px-10 md:pb-16">
        <div className="mx-auto flex w-full max-w-[64rem] flex-col gap-5">
          <RevealOnScroll when="enter" className="max-w-[28rem] md:max-w-[34rem]">
            <h1 id="landing-title" className={`text-cream-raised ${PHOTO_TEXT_SHADOW}`}>
              <span className="sr-only">nicchyo：</span>
              <span className="inline-flex items-center gap-2 rounded-chip bg-sun px-4 py-1 text-base font-black text-forest-deep">
                <CalendarDays aria-hidden className="h-5 w-5" />
                {t("毎週日曜")}
              </span>
              <span className="mt-3 block text-[3.5rem] font-black leading-[1.05] tracking-tight">
                {t("日曜市")}
              </span>
            </h1>
          </RevealOnScroll>

          <RevealOnScroll when="enter" delayMs={150} className="flex max-w-[28rem] flex-col gap-4 md:max-w-[34rem]">
            {marketDays[0] && (
              <Link href="/calendar" aria-label={s("landing.hero.calendarLink")} className="relative mx-auto block h-[10.2rem] w-[9.4rem] focus-visible:outline focus-visible:outline-2 focus-visible:outline-sun">
                {nextText && <NextSundayCalendar marketDay={marketDays[0]} text={nextText} className="origin-top-left scale-[0.65]" />}
              </Link>
            )}
            {/* いちばんしてほしいこと：地図をひらく（この画面を過ぎると、右下の丸いボタンに替わる） */}
            <Link
              href="/map"
              className="flex h-[4.5rem] w-full items-center justify-center gap-3 rounded-chip bg-sun text-2xl font-black text-forest-deep shadow-photo transition active:scale-95"
            >
              <MapPin aria-hidden className="h-8 w-8" strokeWidth={2.4} />
              {t("地図をひらく")}
            </Link>

            {/* お店さがし。地図をひらき、検索バーにこの語を入れて絞り込む（/map?q=） */}
            <form
              action="/map"
              method="get"
              role="search"
              className="flex min-w-0 items-center gap-2 rounded-chip bg-cream-raised py-1 pl-4 pr-1 shadow-photo"
            >
              <Search aria-hidden className="h-6 w-6 shrink-0 text-forest" />
              <label htmlFor="landing-search" className="sr-only">
                {s("landing.hero.searchLabel")}
              </label>
              <input
                id="landing-search"
                name="q"
                type="search"
                enterKeyHint="search"
                placeholder={t("お店をさがす")}
                className="h-12 min-w-0 flex-1 bg-transparent text-base text-nicchyo-ink outline-none placeholder:text-nicchyo-ink/55"
              />
              <button type="submit" aria-label={s("landing.hero.searchButton")} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-forest text-cream-raised">
                <ArrowRight aria-hidden className="h-6 w-6" />
              </button>
            </form>
          </RevealOnScroll>
        </div>
      </div>

      </section>
      <MapFab afterId="landing-hero" />
    </div>
  );
}
