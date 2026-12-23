import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { createAnonClient } from "@/lib/supabase/anonClient";
import { fetchMarketPeople } from "@/lib/map/illustrations/people.server";
import { fetchPublicMarkets } from "@/lib/market/publicMarkets.server";
import { loadPublicMarketCalendar } from "@/lib/market/calendar.server";
import { logEvent } from "@/lib/observability/log";
import { isAnalyticsCollectionEnabled } from "@/lib/analytics/collectionSettings.server";
import MapPageClient from './MapPageClient';
import MapLoadingOverlay from '../../components/MapLoadingOverlay';
import type { Shop } from './data/shops';
import { fetchPublicShopData } from './services/shopCache';
import type { ShopProfile } from './types/shopData';
import { fetchPublicLandmarksCached } from './services/landmarksDb';
import { localizeLandmark, type Landmark } from './types/landmark';
import { withOptimizedLandmarkImage } from './utils/landmarkImages';
import type { MapRoute } from './types/mapRoute';
import { fetchPublicMapRouteCached, getFallbackMapRoute } from './services/mapRouteDb';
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

  // マップ動作フラグ（管理画面で切替可能。URL の ?mapFlags= はクライアント側で上書きする）と
  // マップの可動範囲（管理画面「マップの表示範囲」で設定する。MapLibre 版でのみ効く）は、
  // 店舗・建物・道の取得と独立しているので、先に開始して並列に待つ
  const featureFlagsPromise = fetchMapFeatureFlags();
  const mapViewSettingsPromise = fetchMapViewSettings();
  const chomeBadgePromise = fetchChomeBadgeSettings();
  const chomePresencePromise = isAnalyticsCollectionEnabled("chomePresence");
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
      const publicDb = createAnonClient();
      const route = publicDb
        ? fetchPublicMapRouteCached().catch((error: unknown) => {
            console.error("[MapPage] 公開の道データの取得に失敗したため、既定の道を使います:", error);
            return { ...getFallbackMapRoute(), points: [] };
          })
        : Promise.resolve({ ...getFallbackMapRoute(), points: [] });
      // 1つの取得が失敗しても他の取得結果を巻き込まないよう、allSettled で独立に扱う
      const [shopsResult, landmarksResult, mapRouteResult] = await Promise.allSettled([
        // 店舗は全員共通のキャッシュから読む（ログイン状態に関係なく同じ内容）
        fetchPublicShopData(locale, selectionPromise),
        fetchPublicLandmarksCached(),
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
        logEvent("error", "map.shops_fetch_failed", { error: shopsResult.reason });
      }

      if (landmarksResult.status === "fulfilled") {
        landmarks = landmarksResult.value.map((landmark) => withOptimizedLandmarkImage(localizeLandmark(landmark, locale)));
      } else {
        logEvent("warn", "map.landmarks_fetch_failed", { error: landmarksResult.reason });
      }

      if (mapRouteResult.status === "fulfilled") {
        mapRoute = mapRouteResult.value;
      } else {
        logEvent("error", "map.route_fetch_failed", { error: mapRouteResult.reason });
      }
    } catch (error) {
      // createClient 自体が同期的に例外を投げるケースも含め、ここで拾ってデフォルト値のまま続行する
      logEvent("error", "map.data_fetch_failed", { error });
    }
  }

  const [featureFlags, mapViewSettings, chomeBadgeSettings, selection, people, marketCalendar, chomePresenceEnabled] = await Promise.all([
    featureFlagsPromise,
    mapViewSettingsPromise,
    chomeBadgePromise,
    selectionPromise,
    peoplePromise,
    calendarPromise,
    chomePresencePromise,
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
        chomePresenceEnabled={chomePresenceEnabled}
        />
      </Suspense>
    </>
  );
}
