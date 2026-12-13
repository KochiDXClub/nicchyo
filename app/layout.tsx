import { fetchCategories } from "@/lib/categories/server";
import { CategoryProvider } from "@/lib/categories/CategoryContext";
import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Mochiy_Pop_One } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/AuthContext";
import { MenuProvider } from "@/lib/ui/MenuContext";
import FavoritesBagMigration from "@/app/components/FavoritesBagMigration";
import { PageVisibilityProvider } from "@/lib/pageVisibility/PageVisibilityContext";
import { fetchEffectivePageVisibility } from "@/lib/pageVisibility/server";
import AppHeader from "./components/AppHeader";
import MapLoadingProvider from "./components/MapLoadingProvider";
import ClientErrorReporter from "./components/ClientErrorReporter";
import PageVisitTracker from "./components/PageVisitTracker";
import { readEffectiveWebVitalsSampleRate } from "@/lib/observability/webVitalsSampling.server";
import { isSecretTokenPath } from "@/lib/analytics/secretPaths";
import WebVitalsReporter from "./components/WebVitalsReporter";
import ViewportHeightUpdater from "./components/ViewportHeightUpdater";
import { Toaster } from "@/components/admin";
import { safeJsonLd } from "@/lib/utils/jsonLd";
import { SITE_URL } from "@/lib/constants";
import { LOCALE_HEADER, LOCALE_PATH_HEADER, toLocale } from "@/lib/i18n/config";
import { englishAlternateLanguages, englishRobotsFor } from "@/lib/i18n/seo";
import { SiteCopyProvider } from "@/lib/site-copy/Context";
import { getPublishedSiteCopy } from "@/lib/site-copy/server";
import { resolveSiteTexts } from "@/lib/siteCopy";
import { LocaleProvider } from "@/lib/i18n/LocaleContext";

// 見出し用の丸文字。以前は globals.css の @import で Google Fonts から読んでいたが、
// それだと「ページの CSS → Google の CSS（約110KB）」を読み終えるまで画面が描かれず、
// 遅い回線では最初の表示が数秒遅れていた。next/font でビルド時に取り込み、自サイトから配信する。
// 使う画面が限られるので先読み（preload）はしない（地図などの読み込みと回線を取り合わないため）
const mochiyPopOne = Mochiy_Pop_One({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-mochiy",
});

const baseMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // "./" は各ページ自身のパスに展開される（クエリは含まない）。
  // www や ?utm_ 付きなど複数のURLで開けても、評価を https://nicchyo.jp/… に集約する
  alternates: { canonical: "./" },
  title: {
    default: "nicchyo | 高知の日曜市を、未来へつなぐ",
    template: "%s | nicchyo",
  },
  description:
    "高知の日曜市を舞台に、観光客・地元・市場がつながるデジタルプラットフォーム。毎週日曜開催の路上市場をインタラクティブ地図・AI案内で楽しもう。",
  openGraph: {
    type: "website",
    locale: "ja_JP",
    siteName: "nicchyo（ニッチョ）",
    title: "nicchyo | 高知の日曜市を、未来へつなぐ",
    description:
      "高知の日曜市を舞台に、観光客・地元・市場がつながるデジタルプラットフォーム。毎週日曜開催の路上市場をインタラクティブ地図・AI案内で楽しもう。",
    images: [
      {
        url: "/og-default.png",
        width: 1200,
        height: 630,
        alt: "nicchyo – 高知の日曜市マップ",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "nicchyo | 高知の日曜市を、未来へつなぐ",
    description:
      "高知の日曜市を舞台に、観光客・地元・市場がつながるデジタルプラットフォーム。",
    images: ["/og-default.png"],
  },
};

/**
 * 英語のページ（/en/…）は、本文の翻訳がそろったページだけ検索エンジンに出す（lib/i18n/seo.ts の EN_INDEXABLE_PATHS）。
 * 対象外の /en/ は noindex のまま（ほぼ日本語のページが別URLとして索引に載るのを避けるため）。
 * 対象のページには hreflang（alternates.languages）を出す。
 */
export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const locale = toLocale(requestHeaders.get(LOCALE_HEADER));
  const path = requestHeaders.get(LOCALE_PATH_HEADER) ?? "/";
  const languages = englishAlternateLanguages(path);
  const robots = englishRobotsFor(locale, path);
  return {
    ...baseMetadata,
    ...(languages ? { alternates: { canonical: "./", languages } } : {}),
    ...(robots ? { robots } : {}),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "nicchyo（ニッチョ）",
  url: SITE_URL,
  description:
    "高知の日曜市を舞台に、観光客・地元・市場がつながるデジタルプラットフォーム。",
  logo: `${SITE_URL}/icon.png`,
  areaServed: {
    "@type": "Place",
    name: "高知県高知市",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // proxy.ts が発行した CSP nonce を読む。
  // headers() を呼ぶことで全ページがリクエスト時描画（dynamic）になり、Next.js が
  // <script> に nonce を付与できる。静的生成された HTML には nonce が無く、
  // script-src 'nonce-…' 'strict-dynamic' の CSP で全スクリプトがブロックされて
  // ハイドレーションしない（近況ページが提灯ローディングで止まる等）ため必須。
  // https://nextjs.org/docs/app/guides/content-security-policy#nonces
  const incoming = headers();
  const [categories, requestHeaders, siteCopy, pageVisibility, initialRate] = await Promise.all([
    fetchCategories().catch(() => []),
    incoming,
    getPublishedSiteCopy(),
    // ナビのリンク表示用。サーバーで読んで初期値にすると、起動後の取得待ちでリンクが出入りしない
    fetchEffectivePageVisibility().catch(() => null),
    // 初回の文書だけで既存の公開設定値を渡す。RSC・先読みでは設定を読まない。
    incoming.then((h) => {
      if (h.get("sec-fetch-dest") !== "document" || h.has("rsc") || h.has("next-router-prefetch")) return undefined;
      if (isSecretTokenPath(h.get(LOCALE_PATH_HEADER) ?? "/")) return 0;
      return readEffectiveWebVitalsSampleRate();
    }),
  ]);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const locale = toLocale(requestHeaders.get(LOCALE_HEADER));

  return (
    <html lang={locale} className={mochiyPopOne.variable}>
      <head>
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(organizationJsonLd) }}
        />
      </head>
      <body className="bg-nicchyo-base text-nicchyo-ink">
        <ViewportHeightUpdater />
        <ClientErrorReporter />
        <WebVitalsReporter initialRate={initialRate} />
        <SiteCopyProvider initial={resolveSiteTexts(siteCopy, locale)}>
        <LocaleProvider locale={locale}>
        <CategoryProvider initial={categories}>
        <AuthProvider>
          <PageVisibilityProvider initial={pageVisibility}>
            <MenuProvider>
              <MapLoadingProvider>
                <AppHeader />
                <FavoritesBagMigration />
                <Suspense fallback={null}>
                  <PageVisitTracker />
                </Suspense>
                {children}
                <Toaster />
              </MapLoadingProvider>
            </MenuProvider>
          </PageVisibilityProvider>
        </AuthProvider>
        </CategoryProvider>
        </LocaleProvider>
        </SiteCopyProvider>
      </body>
    </html>
  );
}
