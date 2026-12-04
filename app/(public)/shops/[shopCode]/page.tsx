import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { normalizeShopCodeToId } from "@/lib/shops/route";
import { safeJsonLd } from "@/lib/utils/jsonLd";
import { SITE_URL } from "@/lib/constants";
import { resolveShopImage } from "@/lib/shopImages";
import { fetchPublicShopProfiles } from "../../map/services/shopCache";
import type { ShopProfile } from "../../map/types/shopData";
import { getLocale } from "@/lib/i18n/server";
import ReportButton from "./ReportButton";
import ShopPageBanner from "./ShopPageBanner";
import { MarketStall } from "@/components/ui";
import { MapPin } from "lucide-react";

type ShopPageProps = {
  params: Promise<{
    shopCode: string;
  }>;
};

/**
 * 地図の配置とは独立した公開店舗プロフィールを取る。
 * 出店しない週も店舗情報を表示し、公開許可は来訪者向けの RLS で判定する。
 * generateMetadata と本文の両方から呼ぶので cache() で1リクエスト1回にする。
 */
const fetchShop = cache(async (shopId: number): Promise<ShopProfile | null> => {
  try {
    const shops = await fetchPublicShopProfiles(await getLocale(), shopId >= 1000);
    return shops.find((shop) => shop.id === shopId) ?? null;
  } catch {
    return null;
  }
});

/**
 * OGP 画像や canonical URL のためのオリジンを解決する。
 * NEXT_PUBLIC_SITE_URL が設定されていればその値を優先し、
 * 未設定のプレビュー環境等ではリクエストヘッダー（x-forwarded-host / host）から解決する。
 */
async function resolveOrigin(): Promise<string | null> {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return SITE_URL;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return SITE_URL;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function generateMetadata({ params }: ShopPageProps): Promise<Metadata> {
  const { shopCode } = await params;
  const shopId = normalizeShopCodeToId(shopCode);
  if (shopId === null) return {};

  const code = String(shopId);

  const shop = await fetchShop(shopId);
  const shopName = shop?.name?.trim() || `店舗 ${code}`;
  const products = shop?.products?.slice(0, 3).join("・") ?? "";
  const description = products
    ? `${shopName}（高知・日曜市）の出店情報。取扱商品: ${products}。`
    : shop?.hasMapLocation === false ? `${shopName}（高知・日曜市）の店舗情報。次の日曜の出店予定を確認できます。` : `${shopName}（高知・日曜市）の出店情報。インタラクティブ地図で場所を確認できます。`;

  // 共有カードの写真はバナーと同じ（登録写真 → カテゴリの既定写真）。
  // 相対パス（既定写真）は今のホストで絶対 URL にする
  const origin = await resolveOrigin();
  const imagePath = shop ? resolveShopImage(shop) : "/og-default.png";
  const imageUrl = imagePath.startsWith("/") && origin ? `${origin}${imagePath}` : imagePath;
  const images = shop
    ? [{ url: imageUrl, width: 800, height: 600, alt: shopName }]
    : [{ url: imageUrl, width: 1200, height: 630, alt: shopName }];
  const pageTitle = `${shopName} – 高知・日曜市`;

  return {
    title: pageTitle,
    description,
    // 店番は 001〜999 だが、登録のない番号は空のページになるので検索に載せない
    ...(shop ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      title: `${pageTitle} | nicchyo`,
      description,
      images,
      ...(origin ? { url: `${origin}/shops/${code}` } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description,
      images: [imageUrl],
    },
  };
}

export default async function ShopPage({ params }: ShopPageProps) {
  const { shopCode } = await params;
  const shopId = normalizeShopCodeToId(shopCode);

  if (shopId === null) {
    notFound();
  }

  const normalizedCode = String(shopId);

  const shop = await fetchShop(shopId);
  const shopName = shop?.name?.trim() || `店舗 ${normalizedCode}`;

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: shopName,
    description: shop?.shopStrength ?? "高知・日曜市の出店者",
    image: shop?.images?.main ?? undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: "追手筋",
      addressLocality: "高知市",
      addressRegion: "高知県",
      addressCountry: "JP",
    },
    url: `${SITE_URL}/shops/${normalizedCode}`,
  };

  return (
    <>
      {shop && <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(localBusinessJsonLd) }}
      />}
      <main className="mx-auto w-full max-w-2xl bg-cream">
        {shop ? (
          // 地図で屋台をタップしたときと同じバナーを、そのまま1ページとして出す
          <ShopPageBanner shop={shop} shopCode={normalizedCode} />
        ) : (
          <section className="min-h-[calc(100dvh-6rem)] rounded-b-sheet bg-forest px-gutter pb-10 pt-[calc(var(--safe-top,0px)+2.5rem)] text-cream-raised">
            <div className="mx-auto w-60 rounded-card bg-cream-raised p-5 shadow-photo">
              <MarketStall />
            </div>
            <h1 className="mt-6 text-center text-3xl font-black">{shopName}</h1>
            <p className="mt-3 text-center text-lg font-medium text-cream-raised/90">準備中です</p>
            <a
              href={`/map?shop=${normalizedCode}`}
              className="mt-8 flex h-[4.5rem] items-center justify-center gap-3 rounded-chip bg-sun text-2xl font-black text-forest-deep shadow-photo transition active:scale-95"
            >
              <MapPin aria-hidden className="h-8 w-8" strokeWidth={2.4} />
              地図で見る
            </a>
          </section>
        )}

        <div className="flex justify-end px-gutter pb-8 pt-2">
          <ReportButton shopCode={normalizedCode} shopName={shopName} />
        </div>
      </main>
    </>
  );
}
