import { canShowOutingSupport } from "./_landing/landingNavigation.server";
import type { Metadata } from "next";
import { PageShell } from "@/components/ui";
import { getLocale, getSiteText } from "@/lib/i18n/server";
import { SUNDAY_MARKET_JSON_LD } from "@/lib/seo/sundayMarketJsonLd";
import { safeJsonLd } from "@/lib/utils/jsonLd";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import { fetchPublicShops } from "./map/services/shopCache";
import { isPathVisibleToCurrentUser } from "@/lib/pageVisibility/server";
import { ChevronDown } from "lucide-react";
import PreparingNotice from "../components/PreparingNotice";
import LandingHero from "./_landing/LandingHero";
import LandingGenres from "./_landing/LandingGenres";
import LandingHowTo from "./_landing/LandingHowTo";
import LandingInfo from "./_landing/LandingInfo";
import LandingHighlights from "./_landing/LandingHighlights";
import LandingAbout from "./_landing/LandingAbout";
import LandingFigures from "./_landing/LandingFigures";
import LandingFooter from "./_landing/LandingFooter";
import { buildLandingMarketDays } from "./_landing/upcomingMarketDays";
import { pickLandingShopPhotos } from "./_landing/pickLandingShops";
import PublicMarketChoice from "@/app/components/market/PublicMarketChoice";
import { fetchPublicMarkets } from "@/lib/market/publicMarkets.server";

export async function generateMetadata(): Promise<Metadata> {
  const [locale, s] = await Promise.all([getLocale(), getSiteText()]);
  const title = s("landing.meta.title");
  // 日曜市の数字（約1.3km・およそ300の店）はマップの案内と同じ文言から作る（太字の印は外す）
  const lead = s("mapIntro.lead").replaceAll("**", "");
  // 英語では文と文の間に空白が要る（日本語はそのままつなげる）
  const description = `${lead}${locale === "en" ? " " : ""}${s("landing.meta.description")}`;
  const ogImage = { url: "/og-default.png", width: 1200, height: 630, alt: s("landing.meta.ogImageAlt") };

  return {
    // トップはサイト名を先頭に出す（各ページの「%s | nicchyo」ではなく、検索結果でいちばん目に入る形）
    title: { absolute: title },
    description,
    // openGraph・twitter は丸ごと上書きになる（layout と深くは混ざらない）ので、画像なども書き直す
    openGraph: {
      type: "website",
      locale: locale === "en" ? "en_US" : "ja_JP",
      siteName: "nicchyo（ニッチョ）",
      title,
      description,
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage.url],
    },
  };
}

/**
 * トップページ。以前は /map へリダイレクトしていたが、検索や口コミで来た人が
 * 「何のサイトか」「日曜市とは」を分かり、そのまま使い始められる案内のページにした。
 *
 * 並びは「すぐ使う → 知る → 信頼する」の順（市場の公式サイトのような案内型）:
 * 開催状況・さがす・地図（最初の画面）→ ジャンル → 使い方 → 開催のご案内 → 日曜市のいいところ → nicchyo について。
 * 装飾は足さず、情報の順番で見せる。説明は一言にして、実際の画面の形と写真で見せる。
 *
 * 「出店しているお店から」の写真は、地図と同じ公開店舗（fetchPublicShops。キャッシュ済み）から選ぶ。
 * 取れなかったときは、その帯を出さないだけでページは表示する
 */
export default async function HomePage() {
  // proxy.ts で「準備中」に差し替えたうえで、ここでも確認する（店舗の写真を読み込む前に必ず止める二重の守り）
  if (!(await isPathVisibleToCurrentUser("/"))) return <PreparingNotice />;

  const locale = await getLocale();
  const [shops, calendar, showOutingSupport] = await Promise.all([
    fetchPublicShops(locale).catch(() => []),
    loadPublicMarketCalendar().catch(() => null),
    canShowOutingSupport(),
  ]);
  const markets = calendar?.markets ?? await fetchPublicMarkets();
  const showSundayDetails = markets.some((market) => market.slug === "nichiyo");
  const marketDays = calendar ? buildLandingMarketDays(calendar) : [];
  const photos = pickLandingShopPhotos(shops);

  return (
    // 下のナビ（サブページでは「マップにもどる」の帯）は出さない。ここは入口なので「もどる」先が無い
    <PageShell bottomNav={false}>
      {/* 日曜市の開催情報（/map と同じもの）。検索結果に開催日と場所を出してもらう */}
      {showSundayDetails && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(SUNDAY_MARKET_JSON_LD) }} />}
      <main>
        <LandingHero marketDays={marketDays} showOutingSupport={showOutingSupport} />
        <PublicMarketChoice markets={markets} />
        {!calendar && <p role="status" className="mx-auto max-w-4xl px-5 py-4">開催状況を取得できませんでした。時間をおいて再度ご確認ください。</p>}
        <LandingFigures />
        <LandingGenres />
        {/* 長い説明は、押したときだけ */}
        <details className="group border-t border-nicchyo-ink">
          <summary className="mx-auto flex min-h-tap-lg max-w-[64rem] cursor-pointer list-none items-center justify-between px-gutter text-lg font-bold [&::-webkit-details-marker]:hidden">
            くわしく
            <ChevronDown aria-hidden className="h-6 w-6 transition group-open:rotate-180" />
          </summary>
          <LandingHowTo />
          <LandingInfo marketDays={marketDays} showSundayDetails={showSundayDetails} />
          <LandingHighlights shopPhotos={photos} />
          <LandingAbout />
        </details>
      </main>
      <LandingFooter />
    </PageShell>
  );
}
