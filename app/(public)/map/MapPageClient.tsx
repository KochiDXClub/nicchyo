"use client";

import { DecorativeBackdrop } from "@/components/overlay/Backdrop";
import { FadeOverlay } from "@/components/overlay/FadeOverlay";
import NavigationBar from "../../components/NavigationBar";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useRef, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { getMapLibreMap, type MapCamera } from "./types/mapCamera";
import { normalizeShopCodeToId } from "@/lib/shops/route";
import { clearSearchMapPayload, loadAiMapPayload, loadSearchMapPayload } from "../../../lib/searchMapStorage";
import { getShopPreviewImage } from "../../../lib/shopImages";
import { useAuth } from "../../../lib/auth/AuthContext";
import { useCategories, useCategorizedShops } from "@/lib/categories/CategoryContext";
import { useLocale, useT } from "@/lib/i18n/LocaleContext";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import type { Shop } from "./data/shops";
import type { ShopProfile } from "./types/shopData";
import SearchResultsSheet from "./components/SearchResultsSheet";
import { UnplacedSearchResults } from "./components/UnplacedSearchResults";
import type { Landmark } from "./types/landmark";
import type { MapRoute } from "./types/mapRoute";
import type { MapFeatureFlags } from "@/lib/mapFeatureFlags";
import { useMapLoading } from "../../components/MapLoadingProvider";
import MapLoadingOverlay from "../../components/MapLoadingOverlay";
import { grandmaEvents } from "./data/grandmaEvents";
import { recordMarketEnter, recordMarketExit } from "../../../lib/storage/marketStats";
import { recordFeatureUsage } from "@/lib/analytics/featureUsage";
import { useMapSearchFilter } from "./hooks/useMapSearchFilter";
import { SymbolSearch } from "@/components/ui";
import { GenreFilter } from "./components/GenreFilter";
import { VendorShopPrompt } from "./components/VendorShopPrompt";
import MarketStatusBar from "../../components/market/MarketStatusBar";
import AnnouncementBanner from "@/components/announcements/AnnouncementBanner";
import { getMarketCalendarDates } from "@/lib/market/calendar";
import { useMarketCalendar } from "../../../lib/market/useMarketCalendar";
import type { MarketCalendar } from "@/lib/market/calendar";
import ShopScanCards from "./components/ShopScanCards";
import NearbyExploreButton from "./components/NearbyExploreButton";
import BackToMarketButton, { useBackToMarket } from "./components/BackToMarketButton";
import NearbyExplorePanel, {
  type NearbyAreaShop,
} from "./components/NearbyExplorePanel";
import { useNearbyPromptVisibility } from "./hooks/useNearbyPromptVisibility";
import { hideWhilePanningClass, useMapPanning } from "./hooks/useMapPanning";
import { useChomePresenceCount, type PresenceFix } from "./hooks/useChomePresenceCount";
import { ChomePresenceNotice } from "./components/ChomePresenceNotice";
import { cn } from "@/lib/utils/cn";
import { hasMapDeepLink, MAP_INTRO_PANEL_VALUE, useMapIntro } from "./hooks/useMapIntro";
import GuideLayer from "./components/GuideLayer";
import OdekakeGuidePanel from "./components/OdekakeGuidePanel";
import GuideNavigationBar from "./components/GuideNavigationBar";
import OdekakeLaunchButton from "./components/OdekakeLaunchButton";
import { useOdekakeGuide } from "./hooks/useOdekakeGuide";
import { buildMapUrl, GUIDE_MENU_VALUE, parseGuideQuery, type GuideQuery } from "@/lib/guide/query";
import SpotCard from "./components/SpotCard";
import { shopToSpot, type MapSpot } from "@/lib/spots";
import { filterMapVisibleLandmarks } from "./types/landmark";
import {
  isPointInRotatedRect,
  parseCssRotationRad,
  summarizeNearbyShops,
  type NearbyViewportSummary,
} from "./utils/viewportSummary";
import { countFavoritesOnVisibleShops } from "../../../lib/favoriteShops";
import { useFavoriteShopIds } from "../../../lib/hooks/useFavorites";
import { usePageVisibility } from "@/lib/pageVisibility/PageVisibilityContext";
import { ODEKAKE_VISIBILITY_PATH } from "@/lib/pageVisibility/registry";
import { isBlockedState } from "@/lib/pageVisibility/types";
import {
  OVERVIEW_ZONE_MIN_ZOOM,
  OVERVIEW_ZONE_MAX_ZOOM,
} from "./config/displayConfig";

import { distanceMeters } from "./utils/mapRouteGeometry";

import type { MapViewSettings } from "@/lib/map/mapViewSettings";
import type { ChomeBadgeSetting } from "@/lib/map/chomeBadge";

// 現在地の state を更新する最小の移動量（m）
const USER_LOCATION_MIN_MOVE_METERS = 5;

// ssr: false にすると Next がこのチャンクの preload を HTML に出さなくなり、
// 268KB の maplibre チャンクがハイドレーション完了後にようやくダウンロードされる。
// 地図の生成自体は useEffect の中なので、サーバーでは器の div だけが描かれる。
const MapView = dynamic(() => import("./components/maplibre/MapViewMapLibre"), {
  ssr: true,
});
// 検索パネル（?panel=search のオーバーレイだけで使う）。開くまで 557 行ぶんの JS を初期表示に載せない
const SearchClient = dynamic(() => import("../search/SearchClient"), { ssr: false });
// はじめての方への案内。初回か、メニューから開いたときにだけ要る。
// 二度目以降の来訪者は一度も開かないので、その人たちに読み込ませない
const MapIntroPanel = dynamic(() => import("./components/MapIntroPanel"), { ssr: false });

type MapPageClientProps = {
  shops: Shop[];
  profiles?: ShopProfile[];
  landmarks: Landmark[];
  people?: Landmark[];
  mapRoute: MapRoute;
  initialMarketId?: string;
  /** サーバーで読んだ開催情報。あれば初回描画から使い、クライアントからの取得を省く */
  initialMarketCalendar?: MarketCalendar | null;
  sundayMarketId?: string;
  marketRequested?: boolean;
  /** 管理画面で保存したマップ動作フラグ（未指定なら既定値） */
  featureFlags?: MapFeatureFlags;
  /** 管理画面で保存したマップの可動範囲（未指定なら既定値） */
  mapViewSettings?: MapViewSettings;
  chomeBadgeSettings?: ChomeBadgeSetting[];
  /** 丁目ごとの混み具合の件数の取得設定（管理画面。既定は停止） */
  chomePresenceEnabled?: boolean;
};

/** 「このへん」パネル由来の光（ジャンル絞り込み）か。パネルを閉じたら消す */
function isNearbyMarker(payload: { source: string } | null): boolean {
  return payload?.source === 'nearby-genre';
}

export default function MapPageClient({
  shops: sourceShops,
  profiles,
  landmarks,
  people,
  mapRoute,
  initialMarketId,
  initialMarketCalendar,
  sundayMarketId,
  marketRequested,
  featureFlags,
  mapViewSettings,
  chomeBadgeSettings,
  chomePresenceEnabled = false,
}: MapPageClientProps) {
  const shops = useCategorizedShops(sourceShops);
  const categories = useCategories();
  const locale = useLocale();
  const t = useT();
  // 英語表示のときだけ、ジャンルチップを英語名にする（運営の英語名 → 辞書 → 日本語の順）。絞り込みの値は日本語名のまま
  const genreLabelFor = useMemo(() => {
    if (locale === DEFAULT_LOCALE) return undefined;
    const labels = new Map(categories.map(category => [category.name, category.name_en || t(category.name)]));
    return (name: string) => labels.get(name) ?? name;
  }, [locale, categories, t]);
  const showGrandma = false;
  const searchParams = useSearchParams();
  const router = useRouter();
  const activePanel = searchParams?.get("panel") === "search" ? "search" : null;
  const { user, permissions } = useAuth();
  const { status: mapLoadingStatus, takeOverMapLoading, reportMapStage, markMapReady } = useMapLoading();
  // 直アクセスやリロードでは、ハイドレーションが済むまで Provider のオーバーレイが出せない。
  // その間はこのページ自身が同じ画面をサーバー描画に含めておき、Provider 側が立ち上がったら引き渡す
  const [mapLoadingHandedOff, setMapLoadingHandedOff] = useState(false);
  const [startedSearch, setStartedSearch] = useState(false);
  useEffect(() => {
    takeOverMapLoading();
  }, [takeOverMapLoading]);
  useEffect(() => {
    recordFeatureUsage("map");
  }, []);
  useEffect(() => {
    if (mapLoadingStatus !== "idle") setMapLoadingHandedOff(true);
  }, [mapLoadingStatus]);
  const initialShopIdParam = searchParams?.get("shop");
  const isAiFocusMode = searchParams?.get("ai") === "1";
  const searchParamsKey = searchParams?.toString() ?? "";
  // 数字だけを受け付ける（Number() だと 1e3・0x3E8 なども 1000 番として開いてしまう）
  const requestedShopId = initialShopIdParam ? normalizeShopCodeToId(initialShopIdParam) ?? undefined : undefined;
  // 001 形式の旧番号は店舗を指さないので、開く店としては使わない
  const initialShopId = requestedShopId && requestedShopId >= 1000 ? requestedShopId : undefined;
  // /map?shop=1000&navigate=1: 店舗ページの「ここへ案内」から来た。着いたらその店への道案内を始める
  const navigateParam = searchParams?.get("navigate") === "1";
  // おでかけサポート: ?guide=<プリセット|menu> または旧 ?facility=<カテゴリ> で開く
  // URL から読んだ状態。初回表示や /facilities からのリンク、共有リンクで使う
  const guideQueryFromUrl = useMemo(
    () => parseGuideQuery(searchParams ?? null),
    // searchParams オブジェクトは毎レンダー同一とは限らないので文字列で比較する
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchParamsKey]
  );
  // おでかけサポートの開閉。
  //
  // 以前は router.replace で URL を書き換えて開閉していたが、/map は cookies() を
  // 使う動的ページなので、URL が変わるたびに店舗300件を含むページ全体をサーバーから
  // 取り直していた（実測で1回あたり約380KB・数百ms）。画面の状態を変えるだけなのに
  // ページを読み直すのと同じ負荷がかかっていた。
  //
  // そこで開閉は画面内の状態で即座に反映し、URL は共有・リロード用に
  // history.replaceState で静かに合わせるだけにする。サーバーへは行かない。
  const [guideOverride, setGuideOverride] = useState<GuideQuery | null | undefined>(undefined);
  const outingLauncherRef = useRef<HTMLButtonElement>(null);
  const outingReturnRef = useRef<HTMLButtonElement>(null);
  const outingFocusTarget = useRef<"guide" | "map" | null>(null);
  const mapSearchInputRef = useRef<HTMLInputElement>(null);
  const mapControlsRef = useRef<HTMLDivElement | null>(null);
  const focusMapControls = useCallback(() => {
    mapControlsRef.current?.focus({ preventScroll: true });
  }, []);
  const focusMapSearch = useCallback(() => {
    mapSearchInputRef.current?.focus({ preventScroll: true });
  }, []);
  // おでかけサポートの公開設定（地図の一部だが、機能として単独で切り替えられる）
  //   public   : 通常どおり
  //   unlisted : 入口（起動ボタン・「ここへ案内」）を出さない。?guide= の URL からは開ける
  //   private  : 機能ごと止める。URL で指定されても開かない
  const { resolve: resolveVisibility } = usePageVisibility();
  const odekakeVisibility = resolveVisibility(ODEKAKE_VISIBILITY_PATH).state;
  const odekakeEnabled = !isBlockedState(odekakeVisibility);
  const odekakeEntryVisible = odekakeVisibility === "public";
  // 画面で開閉したらそちらを優先し、まだ触っていなければ URL の指定に従う
  const guideQuery = !odekakeEnabled
    ? null
    : guideOverride !== undefined
      ? guideOverride
      : guideQueryFromUrl;
  const isGuideActive = guideQuery !== null;
  // 現在の URL パラメータ（history.replaceState で書き換えた分も含む）を基準に、
  // 指定したパラメータを足し引きした /map URL を作る。
  // router.push や history.replaceState が他のパラメータ（guide、mapFlags、shop 等）を
  // 意図せず消してしまうのを防ぐ。
  const buildCurrentMapUrl = useCallback(
    (updates?: Record<string, string | null | undefined>) => {
      const currentSearch = typeof window !== "undefined" ? window.location.search : searchParamsKey;
      return buildMapUrl({
        currentSearch,
        guideActive: isGuideActive,
        updates,
      });
    },
    [isGuideActive, searchParamsKey]
  );
  const syncGuideUrl = useCallback(
    (value: string | null) => {
      if (typeof window === "undefined") return;
      const nextUrl = buildCurrentMapUrl({ guide: value });
      window.history.replaceState(null, "", nextUrl);
    },
    [buildCurrentMapUrl]
  );
  const closeGuide = useCallback(() => {
    setGuideOverride(null);
    syncGuideUrl(null);
  }, [syncGuideUrl]);
  const openGuideMenu = useCallback(() => {
    setGuideOverride({ kinds: [] });
    syncGuideUrl(GUIDE_MENU_VALUE);
  }, [syncGuideUrl]);

  // ── 初回案内パネル ────────────────────────────────────────────
  // 独立した LP ページを作らず、読み込み終わった地図の上に重ねて出す。
  // 地図が出きる前に被せると「LP を見てからマップへ行く」体験になるため、
  // Provider のローディングが畳まれた（= 地図が画面に出た）あとにだけ開く
  const mapArrived = mapLoadingHandedOff && mapLoadingStatus === "idle";
  const introRequested = searchParams?.get("panel") === MAP_INTRO_PANEL_VALUE;
  const introHasDeepLink = useMemo(
    () => startedSearch || !!marketRequested || hasMapDeepLink(searchParams ?? null),
    // searchParams オブジェクトは毎レンダー同一とは限らないので文字列で比較する
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [marketRequested, searchParamsKey, startedSearch]
  );
  const { open: introOpen, close: dismissIntro } = useMapIntro({
    requested: introRequested,
    hasDeepLink: introHasDeepLink,
    mapArrived,
  });
  // 一度でも開いたら、閉じる動きのために置いたままにする（読み込むのはこのとき）
  const [introEverOpened, setIntroEverOpened] = useState(false);
  useEffect(() => {
    if (introOpen) setIntroEverOpened(true);
  }, [introOpen]);
  const closeIntro = useCallback(() => {
    dismissIntro();
    // ?panel=intro を外す。router.push だと店舗300件を含むページを取り直すので、
    // URL は history.replaceState で静かに合わせるだけにする（おでかけサポートと同じ）
    if (introRequested && typeof window !== "undefined") {
      window.history.replaceState(null, "", buildCurrentMapUrl({ panel: null }));
    }
  }, [buildCurrentMapUrl, dismissIntro, introRequested]);
  // /facilities からのリンクなど、URL 側の指定が変わったら画面の状態を捨てて従う
  const guideUrlKey = guideQueryFromUrl ? `open:${guideQueryFromUrl.kinds.join(",")}` : "closed";
  const lastGuideUrlKeyRef = useRef(guideUrlKey);
  useEffect(() => {
    if (lastGuideUrlKeyRef.current === guideUrlKey) return;
    lastGuideUrlKeyRef.current = guideUrlKey;
    setGuideOverride(undefined);
  }, [guideUrlKey]);
  useEffect(() => {
    const handlePopState = () => {
      const query = parseGuideQuery(new URLSearchParams(window.location.search));
      setGuideOverride(query ?? null);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);
  // マップに常時描画するランドマーク（お手洗い・休けいなど show_on_map=false は除く）
  const mapLandmarks = useMemo(() => filterMapVisibleLandmarks(landmarks), [landmarks]);
  const mapIllustrations = useMemo(() => people?.length ? [...mapLandmarks, ...people] : mapLandmarks, [mapLandmarks, people]);
  // タップしたスポット（電停・駅・建物・施設）。店舗以外は SpotCard で表示する
  const [selectedSpot, setSelectedSpot] = useState<MapSpot | null>(null);
  const closeSpotCard = useCallback(() => setSelectedSpot(null), []);
  // おでかけサポートの一覧やプリセットを切り替えたらカードは閉じる
  useEffect(() => {
    setSelectedSpot(null);
  }, [guideQuery]);
  const [showVendorPrompt, setShowVendorPrompt] = useState(false);
  const [vendorShopName, setVendorShopName] = useState<string | null>(null);
  const [_isHoldActive, _setIsHoldActive] = useState(false);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [eventMessageIndex, setEventMessageIndex] = useState(0);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [isInMarket, setIsInMarket] = useState<boolean | null>(null);
  useEffect(() => {
    if (isInMarket === true) recordMarketEnter();
    else if (isInMarket === false) recordMarketExit();
  }, [isInMarket]);
  // スポットライトモード用（タップ時のみ、2秒で自動解除）
  const [spotlightShopId, setSpotlightShopId] = useState<number | null>(null);
  const spotlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activateSpotlight = useCallback((shopId: number) => {
    if (spotlightTimerRef.current) clearTimeout(spotlightTimerRef.current);
    setSpotlightShopId(shopId);
    spotlightTimerRef.current = setTimeout(() => {
      setSpotlightShopId(null);
      spotlightTimerRef.current = null;
    }, 2000);
  }, []);
  const [isShopBannerOpen, setIsShopBannerOpen] = useState(false);
  // 開催ステータス。マップでは平常時（開催）は出さず、中止・臨時休市・特別開催のときだけバーを出す
  const { calendar: marketCalendar, loading: marketCalendarLoading, error: marketCalendarError } = useMarketCalendar(initialMarketCalendar);
  const marketDate = useMemo(
    () => getMarketCalendarDates(marketCalendar, 1, { includeEventDates: false }).find((date) => date.marketId === initialMarketId),
    [initialMarketId, marketCalendar]
  );
  const { noticeVisible, closeNotice, onFix: countPresence } = useChomePresenceCount({
    enabled: chomePresenceEnabled && !!sundayMarketId && initialMarketId === sundayMarketId,
    openDateIso: marketDate?.status === "open" || marketDate?.status === "special" ? marketDate.dateIso : undefined,
    stalls: shops,
  });
  const [trackingButtonTop, setTrackingButtonTop] = useState(112); // 112px = top-28 (7rem) — Tailwind デフォルト基準値
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const searchAreaRef = useCallback((el: HTMLDivElement | null) => {
    mapControlsRef.current = el;
    if (resizeObserverRef.current) {
      resizeObserverRef.current.disconnect();
      resizeObserverRef.current = null;
    }
    if (!el) return;
    const observer = new ResizeObserver(() => {
      // 上端は getBoundingClientRect ではなくレイアウト上の位置（offsetTop）で測る。パン中は
      // 検索エリアを transform で上へずらして隠すので、そのあいだに高さが変わると 8px ずれて測れてしまう。
      // 高さは translate の影響を受けないので、端数まで従来と同じ値になる rect.height を使う
      setTrackingButtonTop(el.offsetTop + el.getBoundingClientRect().height + 8);
    });
    observer.observe(el);
    resizeObserverRef.current = observer;
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const updateBannerState = () => {
      setIsShopBannerOpen(document.body.classList.contains("shop-banner-open"));
    };
    updateBannerState();
    const observer = new MutationObserver(updateBannerState);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const dragControls = useDragControls();
  const [mapInstance, setMapInstance] = useState<MapCamera | null>(null);
  // 地図をドラッグしているあいだは、上に浮いている UI（検索バー・チップ・おでかけボタン・
  // 案内中のバー）をふわっと隠して地図を広く見せる。現在地ボタンは MapControls 側で同じフックを使う
  const isPanning = useMapPanning(mapInstance);
  // ShopScanCards のカードがタップされたときに、詳細バナーを開くよう地図へ渡す要求。
  // 同じ店を続けてタップしても開き直せるよう token を進める
  const [focusShopRequest, setFocusShopRequest] = useState<{ shopId: number; token: number } | null>(null);
  const handleScanCardSelect = useCallback((shop: Shop) => {
    setFocusShopRequest((prev) => ({ shopId: shop.id, token: (prev?.token ?? 0) + 1 }));
  }, []);
  const mapRef = useRef<MapCamera | null>(null);
  const introFocusTimerRef = useRef<number | null>(null);
  const [searchMarkerPayload, setSearchMarkerPayload] = useState<{
    ids: number[];
    label: string;
  } | null>(null);
  const favoriteShopIds = useFavoriteShopIds();
  const searchableCatalog = useMemo<ShopProfile[]>(() => [...sourceShops, ...(profiles ?? [])], [sourceShops, profiles]);
  const searchProfiles = useCategorizedShops(searchableCatalog);
  // ハートの件数は、地図・一覧で開ける店のお気に入りだけを数える。
  // 非公開・削除された店のお気に入りは地図の一覧に出ないので、数えると件数が合わなくなる。
  const visibleFavoriteCount = useMemo(
    () => countFavoritesOnVisibleShops(favoriteShopIds, searchableCatalog.map((shop) => shop.id)),
    [favoriteShopIds, searchableCatalog],
  );
  const {
    query: mapSearchQuery,
    setQuery: setMapSearchQuery,
    category: mapSearchCategory,
    setCategory: setMapSearchCategory,
    favoritesOnly,
    setFavoritesOnly,
    results: mapSearchResults,
    unplacedResults,
    shopIds: mapSearchShopIds,
    hasFilter: hasMapFilter,
  } = useMapSearchFilter({
    shops,
    profiles: searchProfiles,
    favoriteShopIds,
    initialQuery: searchParams?.get("q") ?? "",
    initialCategory: searchParams?.get("category") ?? null,
  });
  const mapResultCount = mapSearchShopIds ? shops.filter((shop) => mapSearchShopIds.includes(shop.id)).length : mapSearchResults.length;
  const [aiMarkerPayload, setAiMarkerPayload] = useState<{
    ids: number[];
    label: string;
    // どの導線がセットしたか（クリア判定に使う）。
    // 'nearby-genre' は「このへん」のジャンル絞り込み由来で、絞り込みを解除したら消す。
    // 'other'（AI相談・URL・エージェント由来）は nearby の開閉では消さない。
    source: 'nearby-genre' | 'other';
  } | null>(null);
  // 「このへん」の対象範囲のオレンジ枠（店舗判定の大きさを枠と揃えるために読む）
  const nearbyFrameRef = useRef<HTMLDivElement | null>(null);
  // 「このへん、なにがある？」：開いているパネルの内容
  const [nearbyState, setNearbyState] = useState<{
    summary: NearbyViewportSummary;
    /** 範囲内のすべての店（近い順）。パネルのジャンル絞り込みで使う */
    areaShops: NearbyAreaShop[];
  } | null>(null);
  const clearMapSearchState = useCallback(() => {
    clearSearchMapPayload();
    setSearchMarkerPayload(null);
    setMapSearchQuery('');
    setMapSearchCategory(null);
  }, [setMapSearchCategory, setMapSearchQuery]);
  const closeNearbyPanel = useCallback(() => {
    setNearbyState(null);
    // このパネルのカテゴリ絞り込みによるマーカーだけを消す。
    // これを消さないと hasAiMode が true のままになり「このへん」ボタンが
    // 再表示されない。一方、AI相談（consult）由来のマーカーは無関係なので残す。
    setAiMarkerPayload((prev) => (isNearbyMarker(prev) ? null : prev));
  }, []);

  /** AI のおすすめ表示を畳む。相談そのものは /consult に集約した */
  const clearAiRecommendation = useCallback(() => {
    setAiMarkerPayload(null);
  }, []);
  /** 相談は /consult に一本化した。マップ上でキャラクターと会話する形は廃止 */
  const goToConsult = useCallback(() => {
    clearMapSearchState();
    closeNearbyPanel();
    router.push('/consult');
  }, [clearMapSearchState, closeNearbyPanel, router]);
  const closeMapInteractionMode = useCallback(() => {
    clearMapSearchState();
    clearAiRecommendation();
    closeNearbyPanel();
    closeGuide();
    router.push(buildCurrentMapUrl({ panel: null, search: null, label: null, q: null, guide: null }));
  }, [buildCurrentMapUrl, clearMapSearchState, clearAiRecommendation, closeNearbyPanel, closeGuide, router]);

  // 旧 URL 互換: /map?panel=consult が来たら相談ページへ送る
  useEffect(() => {
    if (searchParams?.get("panel") === "consult") {
      goToConsult();
      return;
    }
    if (activePanel === 'search') {
      clearAiRecommendation();
    }
  }, [activePanel, clearAiRecommendation, searchParams, goToConsult]);

  const vendorShopId = user?.vendorId ?? null;
  const activeEvent = useMemo(() => {
    if (!showGrandma) return null;
    return grandmaEvents.find((event) => event.id === activeEventId) ?? null;
  }, [activeEventId, showGrandma]);
  const aiImageTargets = useMemo(() => {
    return grandmaEvents
      .map((event) => {
        const image = event.messages.find((message) => message.image)?.image;
        if (!image) return null;
        return { image, location: event.location };
      })
      .filter(Boolean) as Array<{
      image: string;
      location: { lat: number; lng: number; radiusMeters: number };
    }>;
  }, []);
  const shopById = useMemo(() => {
    const map = new Map<number, Shop>();
    shops.forEach((shop) => map.set(shop.id, shop));
    return map;
  }, [shops]);

  const prefetchShopImage = useCallback(
    (shopId: number) => {
      if (typeof window === "undefined") return;
      const shop = shopById.get(shopId);
      if (!shop) return;
      const src = getShopPreviewImage(shop);
      if (!src) return;
      const img = new Image();
      img.src = src;
    },
    [shopById]
  );
  const _activeMessage = activeEvent?.messages[eventMessageIndex] ?? null;
  const _eventTargets = useMemo(() => {
    if (!showGrandma) return [];
    return grandmaEvents.map((event) => ({
      id: event.id,
      lat: event.location.lat,
      lng: event.location.lng,
    }));
  }, [showGrandma]);
  const handleMapInstance = useCallback((map: MapCamera) => {
    mapRef.current = map;
    setMapInstance(map);
  }, []);

  const guide = useOdekakeGuide({ query: guideQuery, landmarks, mapRoute, preload: odekakeEntryVisible });
  const guideActive = guide.active;
  useEffect(() => {
    if (guideActive && outingFocusTarget.current === "guide") {
      outingFocusTarget.current = null;
      outingReturnRef.current?.focus({ preventScroll: true });
    } else if (!guideActive && outingFocusTarget.current === "map") {
      outingFocusTarget.current = null;
      if (outingLauncherRef.current) outingLauncherRef.current.focus({ preventScroll: true });
      else focusMapControls();
    }
  }, [guideActive, guide.navigating, focusMapControls]);
  const { navigating: guideNavigating, stopNavigation: stopGuideNavigation } = guide;
  const exitGuide = useCallback(() => {
    outingFocusTarget.current = "map";
    if (guideNavigating) stopGuideNavigation();
    closeSpotCard();
    closeGuide();
  }, [closeGuide, closeSpotCard, guideNavigating, stopGuideNavigation]);
  const selectGuideSpot = guide.select;
  const selectGuidePin = useCallback((spot: MapSpot) => {
    selectGuideSpot(spot.id);
    setSelectedSpot(null);
  }, [selectGuideSpot]);
  const navigationTarget = guide.navigating ? guide.selected?.spot : guide.preview?.spot;
  const guideOrigin = guide.origin?.point;
  const outsideGuideArea = guide.outsideMarket;
  // 出発時だけ地図を寄せる。測位の更新で利用者が動かした地図を戻さない。
  const routeToFrame = guide.preview?.route;
  const startedTargetRef = useRef<string | null>(null);
  useEffect(() => {
    if (!navigationTarget) {
      startedTargetRef.current = null;
      return;
    }
    if (!mapInstance || !guideOrigin || startedTargetRef.current === navigationTarget.id) return;
    startedTargetRef.current = navigationTarget.id;
    const raw = getMapLibreMap(mapInstance);
    if (raw && routeToFrame?.points.length && !outsideGuideArea) {
      const lat = routeToFrame.points.map((point) => point.lat);
      const lng = routeToFrame.points.map((point) => point.lng);
      const mobile = raw.getContainer().clientWidth < 1024;
      const bottom = mobile ? Math.min(raw.getContainer().clientHeight * 0.62, 300) : 40;
      raw.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], {
        padding: { top: 42, bottom, left: mobile ? 24 : 410, right: 26 },
        maxZoom: 17, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350,
      });
      return;
    }
    const center: [number, number] = outsideGuideArea
      ? [navigationTarget.lat, navigationTarget.lng]
      : [(guideOrigin.lat + navigationTarget.lat) / 2, (guideOrigin.lng + navigationTarget.lng) / 2];
    mapInstance.setView(center, 17, { animate: true, duration: 0.6 });
  }, [mapInstance, guideOrigin, navigationTarget, outsideGuideArea, routeToFrame]);
  // スポットカードの「ここへ案内」: 案内を開いて（URL に guide=menu）、そのスポットへ案内を始める
  const navigateToSpot = useCallback(
    (spot: MapSpot) => {
      setSelectedSpot(null);
      if (!guideActive) openGuideMenu();
      if (spot.kind === "restroom" && !guideActive) {
        guide.selectForPreview(spot);
        return;
      }
      guide.startNavigation(spot);
    },
    [guide, guideActive, openGuideMenu]
  );
  // 店舗バナーの「ここへ案内」: 店を目的地にして道案内を始める。
  // 地図（memo 済み）に渡すので参照を保つ。guide は描画のたびに作り直されるオブジェクトなので、
  // 依存に入れず最新値を ref から読む
  const guideRef = useRef(guide);
  guideRef.current = guide;
  const navigateToShop = useCallback(
    (shop: Shop) => {
      setSelectedSpot(null);
      if (!guideActive) openGuideMenu();
      guideRef.current.startNavigation(shopToSpot(shop));
    },
    [guideActive, openGuideMenu]
  );
  // 以下も地図に渡すコールバック。インラインで書くと毎回別の関数になり、地図の memo が効かない
  const handleUserLocationUpdate = useCallback(
    (coords: PresenceFix) => {
      countPresence(coords);
      // 位置は毎秒届くが、使い道は徒歩時間の目安だけ。数 m の揺れでページ全体を再描画しない
      setUserLocation((prev) =>
        prev && distanceMeters(prev, coords) < USER_LOCATION_MIN_MOVE_METERS
          ? prev
          : { lat: coords.lat, lng: coords.lng }
      );
      setIsInMarket(coords.inMarket);
    },
    [countPresence]
  );
  const handleClearSearch = useCallback(() => {
    clearSearchMapPayload();
    setSearchMarkerPayload(null);
    setMapSearchQuery('');
    setMapSearchCategory(null);
    setFavoritesOnly(false);
    setAiMarkerPayload(null);
  }, [setMapSearchQuery, setMapSearchCategory, setFavoritesOnly]);
  // 案内中の目的地が店なら、その屋台マーカーを目立たせる（GuideLayer は店のピンを置かない）
  const guideTargetShopId =
    guideActive && guide.navigating && guide.selected?.spot.kind === "shop"
      ? guide.selected.spot.shopId
      : undefined;
  // 店舗ページから ?navigate=1 で来たときは、着いてすぐその店への案内を始める（1回だけ）
  const autoNavigateDoneRef = useRef(false);
  useEffect(() => {
    if (!navigateParam || !initialShopId || autoNavigateDoneRef.current) return;
    const shop = shopById.get(initialShopId);
    if (!shop) return;
    autoNavigateDoneRef.current = true;
    navigateToShop(shop);
  }, [navigateParam, initialShopId, shopById, navigateToShop]);

  const vendorShop = useMemo(() => {
    if (!vendorShopId) return null;
    return shops.find((shop) => shop.vendorId === vendorShopId) ?? null;
  }, [shops, vendorShopId]);

  // 出店者パネルに出す写真。店が見つからないときも既定のバナーが返る（従来と同じ）
  const vendorShopImage = getShopPreviewImage(vendorShop ?? {});

  useEffect(() => {
    if (!searchParams) return;
    const enabled = searchParams.get("search");
    if (!enabled) {
      setSearchMarkerPayload(null);
      return;
    }
    const labelParam = searchParams.get("label") ?? "";
    const payload = loadSearchMapPayload();
    if (payload) {
      setSearchMarkerPayload(payload);
    } else if (labelParam) {
      setSearchMarkerPayload({ ids: [], label: labelParam });
    }
  }, [searchParams, searchParamsKey]);

  useEffect(() => {
    if (!searchParams) return;
    const enabled = searchParams.get("ai");
    if (!enabled) {
      setAiMarkerPayload(null);
      return;
    }
    const labelParam = searchParams.get("label") ?? "AIおすすめ";
    const payload = loadAiMapPayload();
    if (payload) {
      setAiMarkerPayload({ ids: payload.ids, label: payload.label, source: 'other' });
    } else {
      setAiMarkerPayload({ ids: [], label: labelParam, source: 'other' });
    }
  }, [searchParams, searchParamsKey]);

  // When opening map with ?walkPlan=1, try to load a previously generated walk plan
  useEffect(() => {
    if (!searchParams) return;
    const enabled = searchParams.get('walkPlan');
    if (!enabled) return;
    try {
      const raw = localStorage.getItem('nicchyo-walk-plan');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        title?: string;
        shops?: Array<{ id?: number }>;
      } | null;
      if (!parsed || !Array.isArray(parsed.shops)) return;
      // id: 0 は実店舗に突合できなかった立ち寄り（マップでは表示できない）
      const ids = parsed.shops
        .map((shop) => Number(shop?.id))
        .filter((id) => Number.isInteger(id) && id > 0);
      if (ids.length > 0) {
        setAiMarkerPayload({ ids, label: parsed.title ?? 'おさんぽプラン', source: 'other' });
      }
    } catch {
      // ignore
    }
  }, [searchParams]);

  useEffect(() => {
    if (!permissions.isVendor || !vendorShopId) return;
    if (!vendorShop) return;
    const key = `nicchyo-vendor-prompt-${vendorShopId}`;
    const already = typeof window !== "undefined" && localStorage.getItem(key);
    if (already) return;
    setVendorShopName(vendorShop.name);
    setShowVendorPrompt(true);
    localStorage.setItem(key, "dismissed");
  }, [permissions.isVendor, vendorShopId, vendorShop]);

  const _handleGrandmaDrop = useCallback(
    (position: { x: number; y: number }) => {
      if (!showGrandma) return;
      if (!mapRef.current) return;
      const container = mapRef.current.getContainer();
      const rect = container.getBoundingClientRect();
      const point: [number, number] = [
        position.x - rect.left,
        position.y - rect.top,
      ];
      const latlng = mapRef.current.containerPointToLatLng(point);
      const hit = grandmaEvents.find((event) => {
        const target = { lat: event.location.lat, lng: event.location.lng };
        const dist = mapRef.current?.distance(latlng, target) ?? Infinity;
        return dist <= event.location.radiusMeters;
      });
      if (!hit) return;
      setActiveEventId(hit.id);
      setEventMessageIndex(0);
    },
    [showGrandma]
  );

  const _handleEventAdvance = () => {
    if (!activeEvent) return;
    if (eventMessageIndex < activeEvent.messages.length - 1) {
      setEventMessageIndex((prev) => prev + 1);
    } else {
      setActiveEventId(null);
      setEventMessageIndex(0);
    }
  };

  const _handleEventBack = () => {
    if (!activeEvent) return;
    if (eventMessageIndex > 0) {
      setEventMessageIndex((prev) => prev - 1);
    }
  };

  const handleCommentShopFocus = useCallback(
    (shopId: number) => {
      const map = mapRef.current;
      const shop = shopById.get(shopId);
      if (!map || !shop) return;
      prefetchShopImage(shopId);
      activateSpotlight(shopId);
      const maxZoom = map.getMaxZoom() ?? 19;
      map.flyTo([shop.lat, shop.lng], maxZoom, {
        animate: true,
        duration: 0.8,
        easeLinearity: 0.25,
      });
    },
    [activateSpotlight, prefetchShopImage, shopById]
  );

  // 検索結果 / AI おすすめで対象が絞れているときの店舗 ID。
  // 優先順位は MapView 側の activeHighlightShopIds と同じ（検索が先、次に AI）
  const highlightShopIds = useMemo(() => {
    const search = searchMarkerPayload?.ids ?? mapSearchShopIds;
    if (search && search.length > 0) return search;
    const ai = aiMarkerPayload?.ids;
    if (ai && ai.length > 0) return ai;
    return undefined;
  }, [searchMarkerPayload, mapSearchShopIds, aiMarkerPayload]);

  const handleCommentShopOpen = useCallback(
    (shopId: number) => {
      handleCommentShopFocus(shopId);
      if (introFocusTimerRef.current !== null) {
        window.clearTimeout(introFocusTimerRef.current);
        introFocusTimerRef.current = null;
      }
      // 寄り終わったら（flyTo は 0.8 秒）マーカーをタップしたときと同じ方法で店のバナーを開く。
      // 以前は URL に ?shop= を足していたが、地図は最初の表示でしかこの値を読まないためバナーが開かず、
      // 先に付けた body の shop-banner-open だけが残って下のナビが消えたままになっていた
      introFocusTimerRef.current = window.setTimeout(() => {
        setFocusShopRequest((prev) => ({ shopId, token: (prev?.token ?? 0) + 1 }));
        introFocusTimerRef.current = null;
      }, 900);
    },
    [handleCommentShopFocus]
  );

  // 出店者向けの案内の「開く」。URL に ?shop= を足すと、地図は最初の表示でしかこの値を読まないためバナーが開かない
  const handleOpenVendorBanner = () => {
    if (!vendorShop) return;
    handleCommentShopOpen(vendorShop.id);
    setShowVendorPrompt(false);
  };
  const _handleAiImageClick = useCallback(
    (imageUrl: string) => {
      const target = aiImageTargets.find((entry) => entry.image === imageUrl);
      if (!target || !mapRef.current) return;
      const maxZoom = mapRef.current.getMaxZoom() ?? 19;
      mapRef.current.flyTo([target.location.lat, target.location.lng], maxZoom, {
        animate: true,
        duration: 0.8,
        easeLinearity: 0.25,
      });
    },
    [aiImageTargets]
  );

  useEffect(() => {
    if (initialShopId) {
      prefetchShopImage(initialShopId);
    }
    return () => {
      if (introFocusTimerRef.current !== null) {
        window.clearTimeout(introFocusTimerRef.current);
      }
    };
  }, [initialShopId, prefetchShopImage]);

  const hasSearchMode =
    activePanel === 'search' ||
    !!searchMarkerPayload ||
    hasMapFilter ||
    !!mapSearchShopIds?.length;
  const hasAiMode = !!aiMarkerPayload;

  // ── 「このへん、なにがある？」──────────────────────
  // 他のモード（検索・AI相談・店舗バナー・パネル表示中）ではボタンを出さない
  // フリックで日曜市の道が画面から外れたら「日曜市にもどる」を出す。
  // 「このへん、なにがある？」と同じ場所に出るので、そのあいだは「このへん」を出さない
  const backToMarket = useBackToMarket(mapInstance, mapRoute);
  const mapModeActive =
    !!nearbyState || hasSearchMode || hasAiMode || isShopBannerOpen || guideActive || introOpen;
  const nearbySuppressed = mapModeActive || backToMarket.offscreen;
  // 回転のみのジェスチャーは move/zoom を発火させないことがあるため、
  // MapView から素通しで受け取ってボタンの静止判定に反映する
  const [isMapGestureActive, setIsMapGestureActive] = useState(false);
  const nearbyButtonVisible = useNearbyPromptVisibility({
    map: mapInstance,
    suppressed: nearbySuppressed,
    minZoom: OVERVIEW_ZONE_MIN_ZOOM,
    maxZoom: OVERVIEW_ZONE_MAX_ZOOM,
    isGestureActive: isMapGestureActive,
  });

  const openNearbyPanel = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    // マップコンテナは画面より大きい回転シェルいっぱいに広がっているため、
    // 店舗の判定は、画面中央に描いているオレンジ枠（「このへん」の対象範囲）と同じ大きさの長方形で行う。
    // 枠の大きさは描画された要素から読む（枠の見た目と判定範囲をずらさないため）。
    // シェルの CSS 回転角を打ち消して判定する
    const container = map.getContainer();
    const shell = container.parentElement;
    const frame = nearbyFrameRef.current;
    if (!shell || !frame) return;
    const rect = {
      center: { x: container.clientWidth / 2, y: container.clientHeight / 2 },
      halfWidth: frame.offsetWidth / 2,
      halfHeight: frame.offsetHeight / 2,
      rotationRad: parseCssRotationRad(getComputedStyle(shell).transform),
    };
    const center = map.getCenter();
    const summary = summarizeNearbyShops(
      shops,
      { lat: center.lat, lng: center.lng },
      (point) =>
        isPointInRotatedRect(
          map.latLngToContainerPoint([point.lat, point.lng]),
          rect
        )
    );
    const inAreaShops = summary.shopIds
      .map((id) => shopById.get(id))
      .filter((shop): shop is Shop => !!shop);
    // カテゴリを開いたときに使う、範囲内の店舗（中心から近い順）
    const areaShops: NearbyAreaShop[] = inAreaShops
      .map((shop) => ({ shop, d: distanceMeters(center, { lat: shop.lat, lng: shop.lng }) }))
      .sort((a, b) => a.d - b.d)
      .map(({ shop }) => ({
        shopId: shop.id,
        name: shop.name,
        category: shop.category,
        imageUrl: getShopPreviewImage(shop),
      }));
    setNearbyState({
      summary,
      areaShops,
    });
  }, [shopById, shops]);

  // パネル表示中にマップが動いたら閉じる（オレンジ枠は画面固定のため、
  // 移動すると要約と実際の範囲がズレてしまう）
  useEffect(() => {
    if (!nearbyState || !mapInstance) return;
    mapInstance.on('move', closeNearbyPanel);
    mapInstance.on('zoom', closeNearbyPanel);
    return () => {
      mapInstance.off('move', closeNearbyPanel);
      mapInstance.off('zoom', closeNearbyPanel);
    };
  }, [nearbyState, mapInstance, closeNearbyPanel]);

  const shouldShowNavigationBar = !isShopBannerOpen && !guideActive;
  const resultIds = searchMarkerPayload?.ids ?? mapSearchShopIds;
  const sheetIds = resultIds?.length ? resultIds : aiMarkerPayload?.ids;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50">
      {/* 背景デコレーション */}
      <DecorativeBackdrop className="overflow-hidden opacity-30 z-0">
        <div className="absolute -top-20 -left-20 w-60 h-60 bg-gradient-to-br from-amber-200 to-orange-200 rounded-full blur-3xl opacity-20"></div>
        <div className="absolute -bottom-20 -right-20 w-80 h-80 bg-gradient-to-tl from-yellow-200 to-amber-200 rounded-full blur-3xl opacity-20"></div>
      </DecorativeBackdrop>

      {/*
        メイン: NavigationBar(h-14=3.5rem) + safe-area-inset-bottom 分だけ下に余白。
        lg 以上（PC・ノートPC）のナビは地図の上に浮かぶ小さな丸いバーなので、余白は取らず
        地図を画面の下端まで広げる
      */}
      <main
        className={`relative z-10 flex-1 overflow-hidden ${
          shouldShowNavigationBar ? 'pb-[calc(4rem+var(--safe-bottom,0px))] lg:pb-0' : ''
        }`}
      >
        <div className="relative h-full overflow-hidden">
            {(!mapLoadingHandedOff || mapLoadingStatus !== "idle") && (
              <MapLoadingOverlay mapOnly minStage="page" leaving={mapLoadingStatus === "leaving"} />
            )}
            {!guideActive && showVendorPrompt && vendorShopName && (
              <VendorShopPrompt
                shopName={vendorShopName}
                shopImage={vendorShopImage}
                onOpen={handleOpenVendorBanner}
                onDismiss={() => setShowVendorPrompt(false)}
              />
            )}

            {/* 検索バー・ジャンルフィルター周辺の地図をぼかし、UIの視認性を高める（白要素は使わない） */}
            {!nearbyState && !guideActive && (
              <div
                aria-hidden
                className={cn(
                  "pointer-events-none absolute inset-x-0 top-0 z-[1000] h-[100px] backdrop-blur-[1.5px] [mask-image:linear-gradient(to_bottom,black,black_55%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,black,black_55%,transparent)]",
                  // 上の UI を隠しているあいだは、ぼかしも外して地図をそのまま見せる
                  hideWhilePanningClass(isPanning)
                )}
              />
            )}

            {/* 全幅検索バー + ジャンルフィルター（AI相談・このへん・おでかけサポートモード時は非表示） */}
            {!nearbyState && !guideActive && (
              <div
                ref={searchAreaRef}
                role="group"
                aria-label={t("地図の検索と絞り込み")}
                tabIndex={-1}
                className={cn(
                  "absolute left-3 right-3 top-3 z-[1001] flex flex-col gap-1.5 lg:left-4 lg:right-auto lg:top-4 lg:w-[22rem] lg:gap-3 lg:rounded-card lg:bg-white/95 lg:p-3 lg:shadow-card lg:ring-1 lg:ring-line lg:backdrop-blur",
                  hideWhilePanningClass(isPanning)
                )}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                {/* サイト内のお知らせ（公開中のものがあるときだけ。無ければ何も出さないので検索バーは動かない） */}
                <AnnouncementBanner />

                {/* 開催ステータス（例外時のみ表示。平常時は null を返すので検索バーは動かない） */}
                {marketCalendarError ? <p role="status" className="sticker rounded-chip bg-sun-soft px-4 py-2 text-sm font-bold">{t("開催状況を取得できません")}</p> : !marketCalendarLoading && <MarketStatusBar date={marketDate} />}

                {noticeVisible && <ChomePresenceNotice onClose={closeNotice} />}

                {/* 検索バー */}
                <div className={`map-search-entrance flex min-h-[2.75rem] items-center gap-2 rounded-chip border border-line py-0.5 pl-2 pr-2.5 shadow-chip has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-amber-700 lg:rounded-btn ${
                  hasMapFilter ? 'bg-sun' : 'bg-white'
                }`}>
                  <SymbolSearch className="h-7 w-7 shrink-0" />
                  <input
                    ref={mapSearchInputRef}
                    type="text"
                    placeholder={t("お店をさがす")}
                    aria-label={t("お店をさがす")}
                    onFocus={() => setStartedSearch(true)}
                    value={mapSearchQuery}
                    onChange={(e) => setMapSearchQuery(e.target.value)}
                    className="min-h-tap min-w-0 flex-1 bg-transparent text-base font-bold text-nicchyo-ink focus:[outline-style:none] placeholder:font-medium placeholder:text-nicchyo-ink/60"
                  />
                  <span role="status" aria-atomic="true" className={hasMapFilter
                    ? "shrink-0 rounded-full bg-nicchyo-ink px-2 py-0.5 text-xs font-bold text-white"
                    : "sr-only"}>
                    {hasMapFilter && <><span className="sr-only">{t("検索結果")} </span>{t("{count}件").replace("{count}", String(mapResultCount + unplacedResults.length))}</>}
                  </span>
                  {hasMapFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setMapSearchQuery('');
                        setMapSearchCategory(null);
                        setFavoritesOnly(false);
                        focusMapSearch();
                      }}
                      // 表示がコンパクトでもタップ領域は44pxを保つ。
                      className="flex h-tap w-tap shrink-0 items-center justify-center rounded-chip bg-nicchyo-ink/[0.06] text-nicchyo-ink transition-colors hover:bg-nicchyo-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                      aria-label={t("検索をクリア")}
                    >
                      <svg width="14" height="14" viewBox="0 0 12 12" fill="none">
                        <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                      </svg>
                    </button>
                  )}
                </div>

                <UnplacedSearchResults shops={unplacedResults} />
                {hasMapFilter && mapResultCount + unplacedResults.length === 0 && (
                  <p className="rounded-btn bg-white px-3 py-2 text-sm shadow-chip">
                    {t("条件に合うお店はありません。キーワードや絞り込みを変えてみてください。")}
                  </p>
                )}

                {/* ジャンルフィルター */}
                <GenreFilter
                  categories={categories.map(category => category.name)}
                  labelFor={genreLabelFor}
                  selected={mapSearchCategory}
                  onSelect={(cat) => setMapSearchCategory(mapSearchCategory === cat ? null : cat)}
                  favoritesActive={favoritesOnly}
                  favoriteCount={visibleFavoriteCount}
                  onToggleFavorites={() => setFavoritesOnly((prev) => !prev)}
                  trailing={
                    odekakeEntryVisible && !isShopBannerOpen ? (
                      <OdekakeLaunchButton buttonRef={outingLauncherRef} onClick={() => {
                        outingFocusTarget.current = "guide";
                        openGuideMenu();
                      }} />
                    ) : null
                  }
                />
              </div>
            )}

            <MapView
              key={initialMarketId}
              initialMarketId={initialMarketId}
              sundayMarketId={sundayMarketId}
              shops={shops}
              landmarks={mapIllustrations}
              mapRoute={mapRoute}
              featureFlags={featureFlags}
              mapViewSettings={mapViewSettings}
              chomeBadgeSettings={chomeBadgeSettings}
              initialShopId={initialShopId}
              openInitialShopBanner={!isAiFocusMode && !navigateParam}
              searchShopIds={guideActive ? undefined : resultIds}
              aiShopIds={guideActive ? undefined : aiMarkerPayload?.ids}
              onMapReady={markMapReady}
              onMapStage={reportMapStage}
              onMapInstance={handleMapInstance}
              onSpotSelect={setSelectedSpot}
              onNavigateToShop={navigateToShop}
              guideTargetShopId={guideTargetShopId}
              selectedSpotId={selectedSpot?.id}
              onUserLocationUpdate={handleUserLocationUpdate}
              spotlightShopId={spotlightShopId ?? undefined}
              // おでかけサポート表示中は施設に合わせた画角を優先し、
              // 現在地取得時の自動ズームで上書きされないようにする。
              // ?shop= で店を指定して開いたときも、その店の表示を現在地への移動で上書きしない
              suppressInitialLocationFocus={marketRequested || isAiFocusMode || guideActive || initialShopId !== undefined}
              // ガイドの測位と別に、地図が先回りして許可を聞かない。
              suppressAutomaticLocation={guideActive && !guideOrigin}
              hideMapUI={!!nearbyState || guideActive}
              releaseTracking={!!nearbyState}
              // おでかけサポート案内中は GuideLayer 側のマーカーだけを見せる
              suppressLandmarks={guideActive}
              focusShopRequest={focusShopRequest}
              trackingButtonTop={trackingButtonTop}
              onGestureActiveChange={setIsMapGestureActive}
              overlaySlot={
                nearbyState ? (
                  <NearbyExplorePanel
                    summary={nearbyState.summary}
                    areaShops={nearbyState.areaShops}
                    onSelectShop={handleCommentShopOpen}
                    onGenreFilter={(genre, shopIds) => {
                      // 絞り込んだジャンルの店を地図でも光らせる。解除時は絞り込みの光だけ消す。
                      setAiMarkerPayload((prev) =>
                        genre
                          ? { ids: shopIds, label: genre, source: 'nearby-genre' }
                          : prev?.source === 'nearby-genre'
                            ? null
                            : prev
                      );
                    }}
                    onClose={closeNearbyPanel}
                    onFocusFallback={focusMapControls}
                  />
                ) : undefined
              }
            />

            {!guideActive && sheetIds && sheetIds.length > 0 && (
              <SearchResultsSheet
                shops={shops}
                searchShopIds={sheetIds}
                map={mapInstance}
                onClearSearch={handleClearSearch}
                badgeBottom={nearbyState ? "calc(4.5rem + env(safe-area-inset-bottom,0px) + 5.5rem + 25px)" : undefined}
                highlightQuery={mapSearchQuery || (searchMarkerPayload?.label.split(" / ")[0] ?? "")}
              />
            )}

            {/* 地図を動かしているあいだだけ、屋台マーカーの上に写真と名前を重ねる。
                静止時は地図の絵を優先し、探しているときだけ情報を前に出す。
                出すかどうかの判定は中で行っている */}
            <ShopScanCards
              map={mapInstance}
              shops={shops}
              highlightShopIds={highlightShopIds}
              onSelectShop={handleScanCardSelect}
              enabled={
                !nearbyState &&
                !guideActive &&
                !isShopBannerOpen
              }
            />

            {/* 「このへん」の対象範囲を示すオレンジ枠。
                スマホは画面中央・幅80%×高さ48%の横長。PC（lg以上）は画面の高さの60%四方の正方形（幅を超えない）。
                ボタンと同時にフェードで浮き出て、パネル表示中も残る */}
            <div
              ref={nearbyFrameRef}
              className={`pointer-events-none absolute left-1/2 top-1/2 z-[1140] h-[48%] w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-sheet border-2 border-dashed border-orange-400/80 bg-orange-300/[0.06] transition-opacity duration-500 ease-out-soft lg:h-auto lg:w-[min(60dvh,80%)] lg:aspect-square ${
                nearbyButtonVisible || nearbyState ? 'opacity-100' : 'opacity-0'
              }`}
              aria-hidden
            />

            {/* 「このへん、なにがある？」ボタン（対象ズーム帯で静止時にフェード表示） */}
            <NearbyExploreButton
              visible={nearbyButtonVisible}
              onClick={openNearbyPanel}
            />

            {/* フリックで日曜市の道が画面の外に出たとき、道へ戻るボタン */}
            <BackToMarketButton
              visible={backToMarket.offscreen && !mapModeActive && !isPanning}
              onClick={backToMarket.goBack}
            />

            {/* おでかけサポート：表示中の種別のスポットと経路を描き、一覧・案内を出す */}
            {guideActive && (
              <>
                <GuideLayer
                  map={mapInstance}
                  spots={guide.visibleSpots}
                  selectedSpotId={guide.selectedId ?? guide.nearest?.spot.id}
                  routes={guide.routes}
                  onSelectSpot={guide.navigating ? undefined : selectGuidePin}
                />
                {!nearbyState && (
                  <OdekakeGuidePanel
                    guide={guide}
                    hidden={Boolean(selectedSpot)}
                    onOpenSpot={setSelectedSpot}
                    onNavigateSpot={navigateToSpot}
                    onClose={exitGuide}
                    closeButtonRef={outingReturnRef}
                  />
                )}
              </>
            )}

            {/* スポットカード：店舗以外のスポット（電停・駅・建物・施設）をタップしたとき */}
            <AnimatePresence>
              {selectedSpot && !nearbyState && (
                <SpotCard
                  key={selectedSpot.id}
                  spot={selectedSpot}
                  map={mapInstance}
                  origin={isInMarket && userLocation ? userLocation : null}
                  onClose={closeSpotCard}
                  guideDetail={guideActive ? {
                    onExit: exitGuide,
                    canStart: guide.canNavigateTo(selectedSpot),
                    outsideMarket: guide.outsideMarket,
                    hasOrigin: Boolean(guide.origin),
                    onRequestLocation: ['prompt', 'error'].includes(guide.geoStatus) ? guide.requestLocation : undefined,
                    locationRequestLabel: guide.geoStatus === 'error' ? t('現在地を取得し直す') : t('現在地から探す'),
                  } : undefined}
                  onNavigate={odekakeEntryVisible ? navigateToSpot : undefined}
                />
              )}
            </AnimatePresence>
          </div>
      </main>

      {guideActive && guide.navigating && (
        <div className="relative z-20 shrink-0 border-t border-line bg-nicchyo-base px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]">
          {guide.selected && (
            <GuideNavigationBar
              target={guide.selected}
              originLabel={guide.origin?.label ?? "現在地"}
              arrived={guide.arrived}
              progress={guide.progress}
              pauseReason={guide.navigationPauseReason}
              onStop={() => {
                outingFocusTarget.current = "guide";
                guide.stopNavigation();
              }}
              placement="stacked"
              className="mb-2 max-h-[40dvh] overflow-y-auto lg:max-w-96"
            />
          )}
          <button type="button" onClick={exitGuide}
            className="min-h-tap rounded-chip px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-nicchyo-ink">
            {t("地図に戻る")}
          </button>
        </div>
      )}

      {/* ── パネルオーバーレイ（検索のみ） ── */}
      <AnimatePresence>
        {!guideActive && activePanel === 'search' && (
          <>
            {/* マップ暗幕 */}
            <FadeOverlay
              key="backdrop"
              transition={{ duration: 0.25 }}
              className="z-[9989] bg-black/60"
            />

            {/* パネル本体（半透明背景） */}
            <motion.div
              key={activePanel}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 320 }}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.3 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 100 || info.velocity.y > 500) {
                  router.push(buildCurrentMapUrl({ panel: null }));
                }
              }}
              className="fixed inset-x-0 bottom-0 z-[9990] overflow-hidden rounded-t-3xl bg-black/50 backdrop-blur-xl"
              style={{ height: "92dvh" }}
            >
              {/* ドラッグハンドル */}
              <div
                className="absolute left-1/2 top-0 z-10 flex h-8 w-full -translate-x-1/2 cursor-grab items-center justify-center active:cursor-grabbing"
                onPointerDown={(e) => dragControls.start(e)}
                style={{ touchAction: "none" }}
              >
                <div className="h-1 w-10 rounded-full bg-white/40" />
              </div>
              <div className="h-full overflow-hidden pt-6">
                <Suspense fallback={null}>
                  <SearchClient
                    shops={shops}
                    profiles={searchProfiles}
                    landmarks={mapLandmarks}
                    embedded
                    onOpenShopOnMap={handleCommentShopOpen}
                    initialQuery={mapSearchQuery}
                    initialCategory={mapSearchCategory}
                    onQueryChange={(q, cat) => {
                      setMapSearchQuery(q);
                      setMapSearchCategory(cat);
                      if (searchMarkerPayload) {
                        clearSearchMapPayload();
                        setSearchMarkerPayload(null);
                      }
                      if (aiMarkerPayload) {
                        setAiMarkerPayload(null);
                      }
                    }}
                  />
                </Suspense>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {shouldShowNavigationBar && (
        <NavigationBar
          onMenuOpenChange={(open) => {
            if (open) {
              clearAiRecommendation();
              closeNearbyPanel();
            }
          }}
          onConsultClick={goToConsult}
          // 「このへん」パネルは閉じるを×としてパネル内に置くので、緑の閉じるバーは出さない
          closeModeActive={hasSearchMode || (hasAiMode && !isNearbyMarker(aiMarkerPayload))}
          onCloseMode={closeMapInteractionMode}
        />
      )}

      {/* 初来訪者への案内。地図が出たあとに下から重なり、上には地図が見えたままになる */}
      {/* 開閉の動きは MapIntroPanel の中の AnimatePresence が受け持つ */}
      {introEverOpened && (
        <MapIntroPanel
          open={introOpen}
          shops={shops}
          landmarks={landmarks}
          mapRoute={mapRoute}
          showOdekake={odekakeEntryVisible}
          onClose={closeIntro}
        />
      )}

    </div>
  );
}
