import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { createAnonClient } from "@/lib/supabase/anonClient";
import { fetchMarketPeople } from "@/lib/map/illustrations/people.server";
import { fetchPublicMarkets } from "@/lib/market/publicMarkets.server";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import { createClient } from '@/utils/supabase/server';
import MapPageClient from './MapPageClient';
import MapLoadingOverlay from '../../components/MapLoadingOverlay';
import type { Shop } from './data/shops';
import { fetchPublicShopData } from './services/shopCache';
import type { ShopProfile } from './types/shopData';
import { fetchLandmarksFromDb } from './services/landmarksDb';
import type { Landmark } from './types/landmark';
import { withOptimizedLandmarkImage } from './utils/landmarkImages';
import type { MapRoute } from './types/mapRoute';
import { fetchMapRouteFromDb, getFallbackMapRoute } from './services/mapRouteDb';
import { safeJsonLd } from '@/lib/utils/jsonLd';
import { getLocale } from '@/lib/i18n/server';
import { SUNDAY_MARKET_JSON_LD } from '@/lib/seo/sundayMarketJsonLd';
import { fetchMapFeatureFlags } from '@/lib/mapFeatureFlags.server';
import { scopePublicMapRoute } from "@/lib/map/marketMapGeometry";
import { fetchMapViewSettings } from '@/lib/map/mapViewSettings.server';
import { fetchChomeBadgeSettings } from '@/lib/map/chomeBadge.server';
import { isPathVisibleToCurrentUser } from '@/lib/pageVisibility/server';

export const metadata: Metadata = {
  title: "日曜市マップ",
  description:
    "高知・日曜市をリアルタイムで探索。出店中のお店・場所・商品をインタラクティブ地図で確認できます。毎週日曜開催、追手筋一帯に約300店舗が並びます。",
  openGraph: {
    title: "日曜市マップ | nicchyo",
    description:
      "高知・日曜市をリアルタイムで探索。出店中のお店・場所・商品をインタラクティブ地図で確認できます。",
    images: [{ url: "/og-map.png", width: 1200, height: 630, alt: "高知日曜市マップ" }],
  },
};


export default async function MapPage({ searchParams }: {
  searchParams: Promise<{ market?: string | string[] }>;
}) {
  // proxy.ts で止めたうえで、ここでも確認する（店舗データを読み込む前に必ず弾く二重の守り）
  if (!(await isPathVisibleToCurrentUser('/map'))) redirect('/');

  const cookieStore = await cookies();
  // マップ動作フラグ（管理画面で切替可能。URL の ?mapFlags= はクライアント側で上書きする）と
  // マップの可動範囲（管理画面「マップの表示範囲」で設定する。MapLibre 版でのみ効く）は、
  // 店舗・建物・道の取得と独立しているので、先に開始して並列に待つ
  const featureFlagsPromise = fetchMapFeatureFlags();
  const mapViewSettingsPromise = fetchMapViewSettings();
  const chomeBadgePromise = fetchChomeBadgeSettings();
  const marketsPromise = fetchPublicMarkets();
  // 開催ステータスの帯は初回の HTML に含めたいので、取得をサーバーで済ませて渡す（失敗時は null でクライアント取得に戻す）
  const calendarPromise = loadPublicMarketCalendar().catch(() => null);
  const peoplePromise = marketsPromise.then((markets) => fetchMarketPeople(markets)).catch(() => []);
  const selectionPromise = Promise.all([marketsPromise, searchParams]).then(([markets, query]) => {
    const sunday = markets.find((market) => market.slug === "nichiyo");
    const requested = markets.find((market) => market.slug === query.market);
    return { markets, sunday, requested, initial: requested ?? sunday ?? markets[0] };
  });

  let shops: Shop[] = [];
  let profiles: ShopProfile[] = [];
  let landmarks: Landmark[] = [];
  let mapRoute: MapRoute = getFallbackMapRoute();

  const locale = await getLocale();

  const hasSupabaseEnv =
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );

  if (hasSupabaseEnv) {
    mapRoute = { ...mapRoute, points: [] };
    try {
      const supabase = createClient(cookieStore);
      const publicDb = createAnonClient();
      const route = publicDb
        ? fetchMapRouteFromDb(publicDb, false)
        : Promise.resolve({ ...getFallbackMapRoute(), points: [] });
      // 1つの取得が失敗しても他の取得結果を巻き込まないよう、allSettled で独立に扱う
      const [shopsResult, landmarksResult, mapRouteResult] = await Promise.allSettled([
        // 店舗は全員共通のキャッシュから読む（ログイン状態に関係なく同じ内容）
        fetchPublicShopData(locale, selectionPromise),
        fetchLandmarksFromDb(supabase),
        Promise.all([route, selectionPromise]).then(([data, { markets, sunday }]) => {
          const scoped = scopePublicMapRoute(data, new Set(markets.map((market) => market.id)), sunday?.id);
          return sunday && scoped.points.length < 2 ? { ...scoped, points: getFallbackMapRoute().points } : scoped;
        }),
      ]);

      if (shopsResult.status === "fulfilled") {
        shops = shopsResult.value.shops;
        // 座標のある店舗は shops に含まれるため、重複して転送しない。
        profiles = shopsResult.value.profiles.filter((profile) => profile.hasMapLocation === false);
      } else {
        console.warn("[MapPage] 店舗データの取得に失敗しました:", shopsResult.reason);
      }

      if (landmarksResult.status === "fulfilled") {
        landmarks = landmarksResult.value.map(withOptimizedLandmarkImage);
      } else {
        console.warn("[MapPage] 建物データの取得に失敗しました:", landmarksResult.reason);
      }

      if (mapRouteResult.status === "fulfilled") {
        mapRoute = mapRouteResult.value;
      } else {
        console.warn("[MapPage] 道データの取得に失敗しました:", mapRouteResult.reason);
      }
    } catch (error) {
      // createClient 自体が同期的に例外を投げるケースも含め、ここで拾ってデフォルト値のまま続行する
      console.warn("[MapPage] マップデータの取得に失敗しました:", error);
    }
  }

  const [featureFlags, mapViewSettings, chomeBadgeSettings, selection, people, marketCalendar] = await Promise.all([
    featureFlagsPromise,
    mapViewSettingsPromise,
    chomeBadgePromise,
    selectionPromise,
    peoplePromise,
    calendarPromise,
  ]);

  return (
    <>
      {selection.sunday && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(SUNDAY_MARKET_JSON_LD) }}
        />
      )}
      {/* 地図チャンクの遅延読み込み中もローディング画面を切らさない */}
      <Suspense fallback={<MapLoadingOverlay minStage="page" />}>
        <MapPageClient
        shops={shops}
        profiles={profiles}
        landmarks={landmarks}
        people={people}
        mapRoute={{ ...mapRoute, markets: selection.markets.map(({ id, name, markerColor }) => ({ id, name, markerColor })) }}
        initialMarketId={selection.initial?.id}
        initialMarketCalendar={marketCalendar}
        sundayMarketId={selection.sunday?.id}
        marketRequested={!!selection.requested}
        featureFlags={featureFlags}
        mapViewSettings={mapViewSettings}
        chomeBadgeSettings={chomeBadgeSettings}
        />
      </Suspense>
    </>
  );
}
