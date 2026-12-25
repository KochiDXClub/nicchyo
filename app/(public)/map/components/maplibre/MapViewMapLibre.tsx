"use client";

/**
 * マップ本体（MapLibre GL JS）
 *
 * 【持っているもの】
 * - 背景地図（CARTO ラスター / OpenFreeMap ベクター）、市場の色かぶせ、道（ポリゴン・中心線）
 * - 店舗マーカー: シンボルレイヤーで GPU 描画。屋台パーツを Canvas で描き起こしたスプライトを使い、
 *   検索 / AI / 買い物袋 / 選択の状態は画像を差し替えて表現
 * - 木札（店名、text-field ＋ 伸縮する下地画像）、屋根の上の写真窓（styleimagemissing で遅延生成）、
 *   お気に入り・買い物袋バッジ。表示倍率は LOD（stall / photo / nameplate）の境界で切り替える
 * - ランドマーク画像と地名ラベル、丁目バッジ（HTML マーカー）、店舗タップで詳細バナー
 * - 回転・ピンチ・ドラッグは MapLibre 標準（自作ジェスチャー不要）
 * - ページ側の部品（「このへん」の出現判定、ズームスライダー、おでかけサポート、検索結果シート）は
 *   MapCamera アダプタ経由で使う
 * - 現在地と追従は MapLibre 標準の GeolocateControl（useMapLibreUserLocation）、道への吸着（after / integrated）
 * - 出店者のカスタム SVG 屋台（サニタイズして店ごとに 1 枚描き起こし、全状態で共有）
 * - WebGL が使えない端末では地図の代わりに案内を出す（MapWebglUnsupported）
 * - 計測の橋渡し（?perf=1 で window.__nicchyoMapBench）
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type {
  ExpressionSpecification,
  LngLatBoundsLike,
  StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/lib/map/maplibreWorker";
import { isWebGLAvailable } from "@/lib/map/webgl";
import MapWebglUnsupported from "./MapWebglUnsupported";
import { prepareBasemapWithoutSprite } from "./deferredBasemapSprite";
import type { MapViewProps } from "../../types/mapView";
import type { Shop } from "../../data/shops";
import type { Landmark } from "../../types/landmark";
import type { MapRoutePoint } from "../../types/mapRoute";
import { landmarkToSpot } from "@/lib/spots";
import ShopDetailBanner from "../ShopDetailBanner";
import { useFavoriteShopIds } from "../../../../../lib/hooks/useFavorites";
import { resolveMapFeatureFlags, type MapFeatureFlags } from "@/lib/mapFeatureFlags";
import { useT } from "@/lib/i18n/LocaleContext";
import { runFullBenchmark, type BenchMapLike } from "@/lib/perf/mapBenchmark";
import { readPerfShopCount, synthesizeShops } from "@/lib/perf/syntheticShops";
import {
  buildRoadEdges,
  clipLineOutsideRings,
  buildRoadPolygon,
  densifyPath,
  getDefaultMapRoutePoints,
  getEffectiveMapRouteConfig,
  getRouteCenter,
  getRouteChains,
  normalizeMapRoutePoints,
  projectPointOntoRoute,
  smoothRoutePath,
} from "../../utils/mapRouteGeometry";
import { getMarketMapGeometry, resolveMarketMapBounds } from "@/lib/map/marketMapGeometry";
import { mapMarketColor } from "@/lib/market/markerColor";
import { getRecommendedZoomBounds } from "../../config/roadConfig";
import {
  ROAD_EDGE_WEIGHT_STOPS,
  ROAD_LANE_DASH_ZOOM_RANGE,
  ROAD_LANE_DASH_ZOOM_STEP,
  ROAD_LANE_WEIGHT_STOPS,
  ROAD_STYLE,
  getRoadCorridorHalfWidthMeters,
  getPixelsPerMeter,
  getRoadLaneDashUnits,
} from "../../config/roadStyle";
import {
  DEFAULT_MAP_VIEW_SETTINGS,
  normalizeMapViewSettings,
  toLngLatBoundsPair,
} from "@/lib/map/mapViewSettings";
import { resolveChomeBadge, type ChomeBadgeSetting } from "@/lib/map/chomeBadge";
import { REDUCED_MOTION_QUERY, revealLandmarkLayers } from "./landmarkEntrance";
import { PUBLIC_VECTOR_STYLE_PATH } from "../../config/basemap";
import { applyIllustratedBasemap } from "./illustratedBasemap";
import {
  DETAIL_STALL_SCALE,
  DETAIL_ZOOM_OFFSET,
  ILLUSTRATION_SIZES,
  OVERVIEW_ZONE_MAX_ZOOM,
  OVERVIEW_ZONE_MIN_ZOOM,
  SHOP_COLUMN_SPACING_METERS,
  SHOP_MARKER_LOD_OFFSETS,
} from "../../config/displayConfig";
import { buildCrowdSprites } from "./crowdSprites";
import { buildCrowdPeople, crowdToGeoJSON } from "../../utils/crowdPlacement";
import { CROWD_FRAME_COUNT } from "../../config/crowdParts";
import {
  buildFavoriteBadgeSprite,
  buildNameplateSprite,
  buildStallSprites,
  PHOTO_STALL_PX,
  rasterizeImageUrl,
  rasterizeStallWithPhoto,
  STALL_STATES,
  type StallState,
} from "./stallSprites";
import { STALL_PHOTO_HEIGHT_RATIO } from "../../config/stallParts";
import { buildPhotoStallScale } from "./photoStallScale";
import { PhotoSpriteRegistry } from "./photoSpriteRegistry";
import { getShopMapPhotoImage, getShopPreviewImage, getShopThumbnailImage } from "../../../../../lib/shopImages";
import { MAPLIBRE_MAP_KEY, type MapCamera, type MapCameraEvent } from "../../types/mapCamera";
import { LiveZoomMapControls } from "../MapControls";
import { SpotlightCountdownBar } from "../SearchResultsSheet";
import { useMapLibreUserLocation } from "./useMapLibreUserLocation";
import {
  buildShopFeatures,
  diffShopDisplay,
  shopsToGeoJSON,
  type ShopDisplayState,
  type ShopFeature,
  type ShopStateMap,
} from "./shopFeatures";
import { ROAD_SNAP_DELAY_MS, ROAD_SNAP_MIN_DISTANCE_METERS } from "@/lib/constants";

import { brandColors } from "@/lib/design/brandColors";
const ZOOM_BOUNDS = getRecommendedZoomBounds();
/**
 * MapLibre は 512px タイル基準なので、同じ縮尺でもズーム値が Leaflet（256px 基準）より 1 小さい。
 * 表示境界（LOD・丁目バッジ・タイル不透明度など）は Leaflet 版の定数を 1 ずらして使う。
 */
const ZOOM_OFFSET = -1;
/**
 * パンの慣性。既定（linearity 0.3 / maxSpeed 1400 / deceleration 2500 / bezier(0,0,0.3,1)）だと
 * 強いフリックで 1,300px ほど流れて市場の外へ飛び、止まり際は急に止まって見える。
 * 上限を下げて飛びすぎを抑え、止まり際を長めに減速する easeOutQuart で滑りを目に見せる
 */
const DRAG_PAN_INERTIA = {
  linearity: 0.3,
  maxSpeed: 1000,
  deceleration: 2200,
  easing: (t: number) => 1 - Math.pow(1 - t, 4),
};
/**
 * 屋台が本来の大きさ（等倍）になるズーム。LOD（stall / photo / nameplate）の境界と、
 * 開いたとき・店へ寄るときの倍率の基準でもある（市場を歩いて見て回る倍率）。
 */
const MAX_ZOOM = ZOOM_BOUNDS.max + ZOOM_OFFSET;
/**
 * 写真を大きく見るための一段。地図はここまで寄れて、屋台（写真）は DETAIL_STALL_SCALE 倍になる
 * （段数と倍率は displayConfig.ts。パン中の写真カードも同じ倍率で大きくする）。
 * 縮尺は 1 段で 2 倍になるので店舗間隔も 2 倍に広がり、2 倍の屋台でも隣と重ならない。
 * 開いたときや店へ寄るときはここまでは寄らない（写真を見たい人がさらにピンチで寄る）
 */
const DETAIL_ZOOM = MAX_ZOOM + DETAIL_ZOOM_OFFSET;
/**
 * 写真入りの屋台を細かい版で描き直し始めるズーム（MAX_ZOOM からの差）。
 * ここまでは等倍版を少し拡大して見せる（1.25 倍程度ならほぼ粗さは分からない）
 */
const DETAIL_SPRITE_ZOOM_OFFSET = 0.25;
/** 細かい版で持っておく写真入りの屋台の上限（dpr 3 で 1 枚約 1.1MB）。超えたら長く見ていないものから等倍に戻す */
const MAX_DETAIL_PHOTO_SPRITES = 24;
/** 木札の文字の大きさ（px）と、屋台からの離し方（em）。一段先では屋台と一緒に離す量を広げる */
const NAMEPLATE_TEXT_SIZE = 11;
const NAMEPLATE_OFFSET_EM: [number, number] = [3.2, -2.4];
/** 初期表示で、道の範囲の外に空ける余白（px）。丁目バッジや端の屋台が画面の縁・操作部品に隠れないようにする */
const INITIAL_VIEW_PADDING_LAPTOP = { top: 32, right: 32, bottom: 32, left: 32 };
const INITIAL_VIEW_PADDING_PHONE = { top: 84, right: 24, bottom: 104, left: 24 };
const OVERVIEW_MIN = OVERVIEW_ZONE_MIN_ZOOM + ZOOM_OFFSET;
const OVERVIEW_MAX = OVERVIEW_ZONE_MAX_ZOOM + ZOOM_OFFSET;

const CARTO_TILES = ["a", "b", "c", "d"].map(
  (s) => `https://${s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}.png`
);
const CARTO_ATTRIBUTION =
  '&copy; OpenStreetMap contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';


/** 市場エリアの色かぶせ画像（BackgroundOverlay と同じ範囲・画像） */
const MARKET_TINT_URL = "/images/maps/market-tint.webp";
const MARKET_TINT_COORDS: [[number, number], [number, number], [number, number], [number, number]] = [
  [133.5265, 33.565],
  [133.545, 33.565],
  [133.545, 33.5555],
  [133.5265, 33.5555],
];

const SRC_ROAD = "nicchyo-road";
const SRC_SHOPS = "nicchyo-shops";
const SRC_LANDMARKS = "nicchyo-landmarks";
const SRC_TINT = "nicchyo-tint";
const SRC_CROWD = "nicchyo-crowd";
const LAYER_SHOPS = "nicchyo-shops";
const LAYER_CROWD = "nicchyo-crowd";
/** 人影の歩きのコマ送り。2〜3fps のゆっくりした切り替えで「動いている」ことだけ伝える */
const CROWD_FRAME_INTERVAL_MS = 440;

/**
 * 人影の icon-image。コマ送りは全体で 1 回の setLayoutProperty で済ませる
 * （何体いてもコストは一定）。frame は 0 か 1 を交互に渡す。
 */
function crowdIconImage(frame: number): ExpressionSpecification {
  return [
    "concat",
    "person:",
    ["get", "kind"],
    ":",
    ["to-string", ["get", "flip"]],
    ":",
    ["to-string", ["%", ["+", ["get", "phase"], frame], CROWD_FRAME_COUNT]],
  ];
}

const CHOME_KANJI: Record<string, string> = {
  一丁目: "一",
  二丁目: "二",
  三丁目: "三",
  四丁目: "四",
  五丁目: "五",
  六丁目: "六",
  七丁目: "七",
};

const LAYER_SHOP_PHOTOS = "nicchyo-shop-photos";
const LAYER_SHOP_NAMEPLATES = "nicchyo-shop-nameplates";
const LAYER_SHOP_BADGES_FAVORITE = "nicchyo-shop-badge-favorite";
const LAYER_LANDMARK_LABELS = "nicchyo-landmark-labels";
const LAYER_LANDMARK_DETAIL_LABELS = "nicchyo-landmark-detail-labels";
const LAYER_MARKET_HIGHLIGHT_CASING = "nicchyo-market-highlight-casing";
const LAYER_MARKET_HIGHLIGHT = "nicchyo-market-highlight";
const LAYER_MARKET_HIGHLIGHT_LABEL = "nicchyo-market-highlight-label";
/** 縮小時の日曜市の強調が薄れ始める／消えるズーム（MapLibre 基準）。丁目バッジ（OVERVIEW_MIN）より手前で消す */
const MARKET_HIGHLIGHT_FADE_ZOOMS = [OVERVIEW_MIN - 1.5, OVERVIEW_MIN + 0.5] as const;
/** 建物の名前を出し始めるズーム（MapLibre 基準）。下限ズームを下げて最大縮小付近まで引いたときは、「日曜市」の文字だけを主役にする */
const LANDMARK_NAME_MIN_ZOOM = 13;
const PEOPLE_ILLUSTRATION_LAYER = "nicchyo-people-illustrations";
const SPOT_ILLUSTRATION_FILTER: ExpressionSpecification = ["==", ["get", "decorative"], false];
const LANDMARK_ICON_LAYERS = ["nicchyo-landmarks-min", "nicchyo-landmarks", "nicchyo-landmarks-minor"];

/** 停留場・電車。絵が小さく、縮小すると高知城などの大きな絵に重なって崩れる */
function isMinorLandmark(key: string): boolean {
  return key.startsWith("tram-") || key === "densha";
}
/**
 * 副次的な建物・停留場・電車を出さない縮小側の境目（MapLibre 基準）。
 * ふだんの下限ズームより下げたときだけ効く（下限ズーム 15 なら MapLibre で 14 なので、この境目より上で今までどおり）。
 */
const LANDMARK_DETAIL_MIN_ZOOM = 13.5;

/** ランドマークの GeoJSON。selectedKey に一致するものは properties.selected = 1（拡大表示） */
function buildLandmarkFeatures(
  specs: Landmark[],
  selectedKey: string | null
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: specs.map((spec) => ({
      type: "Feature",
      properties: {
        key: spec.key,
        image: `landmark:${spec.key}`,
        name: spec.name,
        decorative: spec.decorative === true,
        showAtMinZoom: spec.showAtMinZoom ? 1 : 0,
        minor: isMinorLandmark(spec.key) ? 1 : 0,
        selected: spec.key === selectedKey ? 1 : 0,
      },
      geometry: { type: "Point", coordinates: [spec.lng, spec.lat] },
    })),
  };
}
const IMG_NAMEPLATE = "nameplate-bg";
const IMG_BADGE_FAVORITE = "badge:favorite";
const TEXT_FONT = ["Noto Sans Bold"];

function buildRasterStyle(tileOpacityByZoom: boolean, minZoom: number): StyleSpecification {
  return {
    version: 8,
    // 文字を出すレイヤーを足すときのためにグリフだけ用意しておく（現状は未使用）
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      carto: {
        type: "raster",
        tiles: CARTO_TILES,
        tileSize: 256,
        attribution: CARTO_ATTRIBUTION,
        maxzoom: 20,
      },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": brandColors.base } },
      {
        id: "basemap",
        type: "raster",
        source: "carto",
        paint: {
          // Leaflet 版と同じ: 最小ズーム付近は 0.44、それ以外は 0.22
          "raster-opacity": tileOpacityByZoom
            ? (["step", ["zoom"], 0.44, minZoom + 0.5, 0.22] as ExpressionSpecification)
            : 0.22,
          "raster-fade-duration": 0,
        },
      },
    ],
  };
}

/**
 * 中央線の破線を step 式で組み立てる。
 *
 * 破線の長さは実寸（メートル）で決まるのでズームに連続で変わるが、
 * line-dasharray は interpolate に対応していない。Leaflet 側と同じ刻みで
 * 段階を刻み、両者の見え方を揃える。
 */
function buildLaneDashExpression(): ExpressionSpecification {
  // 出力が配列なので ["literal", [...]] で包む。そのまま渡すと MapLibre が
  // 式として解釈しようとして "Expression name must be a string" で落ちる
  const dash = (zoom: number) => ["literal", getRoadLaneDashUnits(zoom)];
  const [minZoom, maxZoom] = ROAD_LANE_DASH_ZOOM_RANGE;
  const stops: unknown[] = [];
  for (let zoom = minZoom + ROAD_LANE_DASH_ZOOM_STEP; zoom <= maxZoom; zoom += ROAD_LANE_DASH_ZOOM_STEP) {
    stops.push(zoom + ZOOM_OFFSET, dash(zoom));
  }
  return [
    "step",
    ["zoom"],
    dash(minZoom),
    ...stops,
  ] as unknown as ExpressionSpecification;
}

/** 道の向きに合わせた bearing（Leaflet 版の自動回転と同じく、道が縦になる向き） */
function computeRoadBearing(routePoints: MapRoutePoint[], center: [number, number]): number {
  const pts = normalizeMapRoutePoints(routePoints);
  if (pts.length < 2) return 0;
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < pts.length - 1; i++) {
    const midLat = (pts[i].lat + pts[i + 1].lat) / 2;
    const midLng = (pts[i].lng + pts[i + 1].lng) / 2;
    const d = Math.hypot(midLat - center[0], (midLng - center[1]) * Math.cos((center[0] * Math.PI) / 180));
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  const a = pts[best];
  const b = pts[best + 1];
  const dx = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180);
  const dy = b.lat - a.lat;
  const compass = (Math.atan2(dx, dy) * 180) / Math.PI; // 北 = 0、時計回り
  // Leaflet 版は「道の進行方向 + 180」を上にしていたので合わせる
  return ((compass + 180) % 360 + 360) % 360;
}

function MapViewMapLibre({
  shops: initialShops,
  landmarks,
  mapRoute,
  initialMarketId,
  sundayMarketId,
  featureFlags: featureFlagsProp,
  mapViewSettings: mapViewSettingsProp,
  chomeBadgeSettings,
  searchShopIds,
  aiShopIds,
  commentShopId,
  onMapReady,
  onMapStage,
  onMapInstance,
  initialShopId,
  openInitialShopBanner = true,
  trackingButtonTop,
  hideMapUI = false,
  releaseTracking = false,
  suppressLandmarks = false,
  focusShopRequest = null,
  onUserLocationUpdate,
  suppressInitialLocationFocus = false,
  suppressAutomaticLocation = false,
  overlaySlot,
  spotlightShopId,
  onShopSelect,
  onSpotSelect,
  onNavigateToShop,
  guideTargetShopId,
  selectedSpotId,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const t = useT();
  const mapRef = useRef<maplibregl.Map | null>(null);
  // WebGL が使えない端末では地図を作らず、代わりの案内を出す
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  // ランドマークのクリックは map.on で一度だけ登録するので、最新のコールバックは ref で持つ
  const onSpotSelectRef = useRef(onSpotSelect);
  onSpotSelectRef.current = onSpotSelect;
  // 店のタップも同じ。渡されていれば、地図の中のバナーは出さず親に任せる（検索ページが右の列に出す）
  const onShopSelectRef = useRef(onShopSelect);
  onShopSelectRef.current = onShopSelect;
  const landmarksRef = useRef(landmarks);
  landmarksRef.current = landmarks;
  // 画像の登録に成功したランドマーク（ソースに載せたもの）。選択の切り替え時に setData で使う
  const landmarkSpecsRef = useRef<Landmark[]>([]);
  const selectedSpotRef = useRef(selectedSpotId);
  selectedSpotRef.current = selectedSpotId;
  // ページ側（「このへん」の出現判定、施設案内の flyTo、ズームスライダー）に渡すカメラ操作
  const [camera, setCamera] = useState<MapCamera | null>(null);
  // ズームスライダーは操作中とその直後だけ出す（Leaflet 版と同じ 3 秒）
  const [zoomSliderVisible, setZoomSliderVisible] = useState(false);
  const zoomSliderHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepZoomSliderAlive = useCallback(() => {
    if (zoomSliderHideTimerRef.current) clearTimeout(zoomSliderHideTimerRef.current);
    setZoomSliderVisible(true);
    zoomSliderHideTimerRef.current = setTimeout(() => setZoomSliderVisible(false), 3000);
  }, []);
  const chomeMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const favoriteShopIds = useFavoriteShopIds();

  const featureFlags = useMemo<MapFeatureFlags>(
    () =>
      resolveMapFeatureFlags(
        featureFlagsProp,
        typeof window === "undefined" ? "" : window.location.search
      ),
    [featureFlagsProp]
  );

  const routePoints = useMemo(() => {
    const normalized = normalizeMapRoutePoints(mapRoute?.points ?? []);
    return mapRoute ? normalized : getDefaultMapRoutePoints();
  }, [mapRoute]);
  const routeConfig = useMemo(() => getEffectiveMapRouteConfig(mapRoute?.config), [mapRoute]);

  // 管理画面「マップの表示範囲」の設定。未設定・壊れた値なら既定値に落ちる
  const viewSettings = useMemo(
    () => normalizeMapViewSettings(mapViewSettingsProp ?? DEFAULT_MAP_VIEW_SETTINGS),
    [mapViewSettingsProp]
  );
  // 引ける下限（MapLibre 基準）。建物・地名ラベルの表示境界もここを起点にする
  const minZoom = viewSettings.minZoom + ZOOM_OFFSET;

  const handleUserLocationUpdate = useCallback(
    (inMarket: boolean, position: [number, number], accuracyMeters?: number) => {
      onUserLocationUpdate?.({ lat: position[0], lng: position[1], inMarket, accuracyMeters });
    },
    [onUserLocationUpdate]
  );
  // 現在地と追従（MapLibre 標準の GeolocateControl。ユーザーが地図を動かしたら追従をやめる）
  const { isTracking, toggleTracking } = useMapLibreUserLocation({
    map: mapLoaded ? mapRef.current : null,
    zoomOffset: ZOOM_OFFSET,
    onLocationUpdate: handleUserLocationUpdate,
    suppressInitialFocus: suppressInitialLocationFocus,
    suppressAutomaticLocation,
    routePoints,
    routeConfig,
  });

  // 追従中は吸着しない。吸着のパンは control から「ユーザーが地図を動かした」に見えて追従が外れるうえ、
  // 次の測位でまた現在地へ戻されるので意味もない
  const isTrackingRef = useRef(isTracking);
  isTrackingRef.current = isTracking;

  // 呼び出し側が求めたら追従を止める（「このへん」パネルを開いたときなど。Issue 868）。
  // 子の effect は親より先に走るので、止めるときの長さゼロの移動は、親がパネルを閉じる move の購読を始める前に済む
  useEffect(() => {
    if (releaseTracking && isTrackingRef.current) toggleTracking();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- releaseTracking が true になった瞬間だけ反応する
  }, [releaseTracking]);

  // 道への吸着: 中心を道の上へ投影した点を返す。もともと道の上（ずれが小さい）なら null
  const roadSnapModeRef = useRef(featureFlags.roadSnap);
  roadSnapModeRef.current = featureFlags.roadSnap;
  const snapToRoad = useCallback(
    (lat: number, lng: number): [number, number] | null => {
      const projection = projectPointOntoRoute({ lat, lng }, routePoints);
      if (!projection) return null;
      const from = new maplibregl.LngLat(lng, lat);
      const to = new maplibregl.LngLat(projection.point.lng, projection.point.lat);
      if (from.distanceTo(to) < ROAD_SNAP_MIN_DISTANCE_METERS) return null;
      return [projection.point.lat, projection.point.lng];
    },
    [routePoints]
  );
  const snapToRoadRef = useRef(snapToRoad);
  snapToRoadRef.current = snapToRoad;

  const shops = useMemo(() => {
    const real = initialShops ?? [];
    const perfCount =
      typeof window !== "undefined" ? readPerfShopCount(window.location.search) : null;
    return perfCount ? synthesizeShops(real, routePoints, perfCount) : real;
  }, [initialShops, routePoints]);
  const shopsRef = useRef(shops);
  shopsRef.current = shops;
  const chomeBadgeSettingsRef = useRef<ChomeBadgeSetting[]>(chomeBadgeSettings ?? []);
  chomeBadgeSettingsRef.current = chomeBadgeSettings ?? [];

  // ---- 店舗の状態（検索 / AI / 選択）→ GeoJSON の state 属性 ----
  const shopStates = useMemo<ShopStateMap>(() => {
    const m: ShopStateMap = new Map();
    for (const id of aiShopIds ?? []) m.set(id, "ai");
    for (const id of searchShopIds ?? []) m.set(id, "search");
    if (commentShopId) m.set(commentShopId, "ai");
    if (selectedShop) m.set(selectedShop.id, "selected");
    if (guideTargetShopId) m.set(guideTargetShopId, "selected");
    return m;
  }, [aiShopIds, searchShopIds, commentShopId, selectedShop, guideTargetShopId]);
  const display = useMemo<ShopDisplayState>(
    () => ({ states: shopStates, favorites: new Set(favoriteShopIds) }),
    [shopStates, favoriteShopIds]
  );
  const displayRef = useRef(display);
  displayRef.current = display;

  // 店舗リストで決まる部分（屋台の見た目・道のどちら側か・写真）は店舗リストごとに 1 回だけ作る
  const shopFeatures = useMemo(() => buildShopFeatures(shops), [shops]);
  const shopFeaturesRef = useRef(shopFeatures);
  shopFeaturesRef.current = shopFeatures;
  const extraFeatureIds = useMemo(() => {
    const ids = new Map<number, ShopFeature["id"][]>();
    for (const feature of shopFeatures) {
      if (feature.id === feature.properties.id) continue;
      const list = ids.get(feature.properties.id) ?? [];
      list.push(feature.id);
      ids.set(feature.properties.id, list);
    }
    return ids;
  }, [shopFeatures]);
  const extraFeatureIdsRef = useRef(extraFeatureIds);
  extraFeatureIdsRef.current = extraFeatureIds;
  // ソースに最後に反映した内容。次の反映はここからの差分だけ送る
  const appliedShopDataRef = useRef<{ features: ShopFeature[]; display: ShopDisplayState } | null>(null);

  const applyShopData = useCallback((next: ShopDisplayState) => {
    const map = mapRef.current;
    const src = map?.getSource(SRC_SHOPS) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features = shopFeaturesRef.current;
    const applied = appliedShopDataRef.current;
    if (applied && applied.features === features) {
      // 変わった店だけ送る。setData だと全タイルを作り直すが、
      // updateData ならその店を含むタイルだけで済む
      const update = diffShopDisplay(features, applied.display, next);
      if (update.length > 0) src.updateData({ update });
    } else {
      src.setData(shopsToGeoJSON(features, next));
    }
    appliedShopDataRef.current = { features, display: next };
  }, []);

  useEffect(() => {
    if (!mapLoaded) return;
    applyShopData(display);
  }, [mapLoaded, display, applyShopData]);

  // ---- 地図の初期化 ----
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const withPerfMarks = new URLSearchParams(window.location.search).get("perf") === "1";
    const mark = (phase: string) => {
      if (withPerfMarks) performance.mark(`nicchyo-map:${phase}`);
    };
    mark("init");

    const { initialPoints, ensureMarketBounds } = getMarketMapGeometry(routePoints, mapRoute?.roads, initialMarketId, sundayMarketId);
    const center = getRouteCenter(initialPoints);
    // 初期表示は市場全体（道の範囲）が画面に収まる俯瞰。中心は道の範囲の中央
    const initialCenter: [number, number] = [center[1], center[0]];
    // 可動範囲。MapLibre の maxBounds は「範囲が画面に収まる倍率まで」しか縮小できなくなるので、
    // 最小ズーム（市場全体が見える倍率）まで引けるよう Leaflet 版より広めに取る。
    // 広さは管理画面「マップの表示範囲」で決める（既定値は従来と同じ道の範囲＋720m）
    const maxBoundsLngLat: LngLatBoundsLike = toLngLatBoundsPair(
      resolveMarketMapBounds(routePoints, viewSettings, ensureMarketBounds)
    );

    // WebGL が無いと Map の生成で例外になり、ローディングが畳まれないまま固まる。
    // 先に確かめ、使えなければ案内を出してローディングを畳む
    if (!isWebGLAvailable()) {
      setWebglUnsupported(true);
      onMapReady?.();
      return;
    }

    const useVector = featureFlags.basemap === "vector-openfreemap";
    // 判定を通っても、GPU の都合で生成に失敗することがある。その場合も同じ案内にする
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: useVector ? undefined : buildRasterStyle(featureFlags.tileOpacityByZoom, minZoom),
        center: initialCenter,
        zoom: minZoom,
        minZoom,
        maxZoom: DETAIL_ZOOM,
        bearing: computeRoadBearing(initialPoints, center),
        pitch: 0,
        maxBounds: maxBoundsLngLat,
        attributionControl: { compact: true },
        // 傾き（3D）は日曜市の案内には不要
        touchPitch: false,
        pitchWithRotate: false,
        fadeDuration: 0,
      });
    } catch (error) {
      console.error("[MapViewMapLibre] 地図を作れませんでした", error);
      setWebglUnsupported(true);
      onMapReady?.();
      return;
    }
    // 道全体が画面に収まる倍率に合わせる（最初の描画の前に、アニメーション無しで）。
    // 道は傾けて（bearing）縦長に表示するので、画面上の座標で道の外接矩形を測って倍率と中心を決める。
    // 検索欄・下のナビに隠れないよう、スマホでは上下に余白を取る。minZoom より引けない画面でも、そこで止まる
    {
      const isLaptop = window.matchMedia?.("(min-width: 1024px)").matches ?? false;
      const pad = isLaptop ? INITIAL_VIEW_PADDING_LAPTOP : INITIAL_VIEW_PADDING_PHONE;
      const points = initialPoints.map((p) => map.project([p.lng, p.lat]));
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const extentX = Math.max(...xs) - Math.min(...xs);
      const extentY = Math.max(...ys) - Math.min(...ys);
      const availX = container.clientWidth - pad.left - pad.right;
      const availY = container.clientHeight - pad.top - pad.bottom;
      if (points.length >= 2 && (extentX > 0 || extentY > 0) && availX > 0 && availY > 0) {
        const fitCenter = map.unproject([
          (Math.max(...xs) + Math.min(...xs)) / 2,
          (Math.max(...ys) + Math.min(...ys)) / 2,
        ]);
        const fitZoom = map.getZoom() + Math.log2(Math.min(availX / extentX, availY / extentY));
        map.jumpTo({ center: fitCenter, zoom: Math.max(minZoom, Math.min(MAX_ZOOM, fitZoom)) });
        // 余白が左右・上下で違うぶん、道の中央を画面の中央からずらす
        map.panBy(
          [
            -(pad.left + availX / 2 - container.clientWidth / 2),
            -(pad.top + availY / 2 - container.clientHeight / 2),
          ],
          { duration: 0 }
        );
      }
    }
    map.touchZoomRotate.enableRotation();
    map.dragRotate.enable();
    // フリックしたあとの滑り（慣性）。指を離した直後はしっかり流れ、最後はゆっくり止まるようにして
    // 「投げた」感触を見せる。一方で、強く払うと日曜市の道を一気に飛び越えてしまうので、速さの上限は下げる
    map.dragPan.enable(DRAG_PAN_INERTIA);
    // MapLibre 標準のズーム・コンパスボタンは出さない（ズームはスライダー、回転は 2 本指操作で行う）
    mapRef.current = map;

    let disposed = false;
    let readyTimer: number | null = null;

    // 屋台は操作に必要なので先に準備。ランドマーク・人影は最初の操作を待たせない。
    const pixelRatio = Math.min(3, window.devicePixelRatio || 2);
    const stallSpritesPromise = buildStallSprites(shopsRef.current, pixelRatio);
    let hydrateCrowd: (() => Promise<void>) | undefined;
    let hydrateLandmarks: (() => Promise<void>) | undefined;
    let decorationTimer: number | null = null;
    let stopLandmarkEntrance: (() => void) | undefined;
    let backgroundSprite: ReturnType<typeof prepareBasemapWithoutSprite>["deferred"];
    // load が来る前に破棄された場合の未処理の拒否を防ぐ（拒否は load 側の await で従来どおり扱う）
    stallSpritesPromise.catch(() => {});

    // ローディングのゲージ用。スタイルを読み終えた時点を最初の節目として報告する
    map.once("styledata", () => {
      if (!disposed) {
        mark("style");
        onMapStage?.("style");
      }
    });

    map.on("load", async () => {
      if (disposed) return;
      mark("basemap-loaded");
      try {
        await setupOverlays();
      } catch (error) {
        console.error("[MapViewMapLibre] 初期化に失敗しました", error);
      }
      if (disposed) return;
      mark("critical-layers");
      setMapLoaded(true);
      onMapStage?.("loaded");
      // ページ側の部品に渡すカメラ操作（ズーム値は Leaflet 換算に揃える）
      const cameraAdapter: MapCamera & { [MAPLIBRE_MAP_KEY]: maplibregl.Map } = {
        getContainer: () => map.getContainer(),
        getCenter: () => {
          const c = map.getCenter();
          return { lat: c.lat, lng: c.lng };
        },
        getZoom: () => map.getZoom() - ZOOM_OFFSET,
        // ページ側の「店へ寄る」（検索結果のタップなど）の行き先。写真を大きく見る一段（DETAIL_ZOOM）ではなく、
        // 屋台が等倍で並ぶ倍率に寄せる（寄りすぎると周りの店が見えず、どこにいるか分からなくなる）
        getMaxZoom: () => MAX_ZOOM - ZOOM_OFFSET,
        setZoom: (zoom, options) => {
          const target = zoom + ZOOM_OFFSET;
          if (options?.animate === false) {
            map.setZoom(target);
            return;
          }
          // integrated: アニメーション付きの拡大は、目標中心をあらかじめ道の上に差し替えて 1 回の動きで済ませる
          // （MapLibre は中心とズームを同時に動かせるので Leaflet 版のような画面内チェックは不要）
          if (roadSnapModeRef.current === "integrated" && target > map.getZoom() + 0.01) {
            const c = map.getCenter();
            const snapped = snapToRoadRef.current(c.lat, c.lng);
            if (snapped) {
              map.easeTo({ zoom: target, center: [snapped[1], snapped[0]], duration: 250 });
              return;
            }
          }
          map.zoomTo(target, { duration: 250 });
        },
        flyTo: (latlng, zoom, options) => {
          map.flyTo({
            center: [latlng[1], latlng[0]],
            zoom: zoom === undefined ? undefined : zoom + ZOOM_OFFSET,
            duration: options?.animate === false ? 0 : (options?.duration ?? 0.8) * 1000,
          });
        },
        setView: (center, zoom, options) => {
          const target = {
            center: [center[1], center[0]] as [number, number],
            zoom: zoom === undefined ? undefined : zoom + ZOOM_OFFSET,
          };
          if (options?.animate === false) map.jumpTo(target);
          else map.easeTo({ ...target, duration: (options?.duration ?? 0.6) * 1000 });
        },
        // MapLibre 専用レイヤー（施設案内など）を載せる部品が生の map を取り出せるようにする
        [MAPLIBRE_MAP_KEY]: map,
        latLngToContainerPoint: (latlng) => {
          const p = map.project([latlng[1], latlng[0]]);
          return { x: p.x, y: p.y };
        },
        containerPointToLatLng: (point) => {
          const xy: [number, number] = Array.isArray(point) ? point : [point.x, point.y];
          const ll = map.unproject(xy);
          return { lat: ll.lat, lng: ll.lng };
        },
        distance: (a, b) => {
          const toLngLat = (v: { lat: number; lng: number } | [number, number]) =>
            Array.isArray(v) ? new maplibregl.LngLat(v[1], v[0]) : new maplibregl.LngLat(v.lng, v.lat);
          return toLngLat(a).distanceTo(toLngLat(b));
        },
        on: (event: MapCameraEvent, handler) => map.on(event, handler),
        off: (event: MapCameraEvent, handler) => map.off(event, handler),
      };
      setCamera(cameraAdapter);
      onMapInstance?.(cameraAdapter);
      // ズーム操作中はスライダーを出す
      map.on("zoomstart", keepZoomSliderAlive);
      map.on("zoom", keepZoomSliderAlive);
      // ローディングを畳むのはタイルやグリフまで描き終えた（idle）とき。
      // タブが裏にあると idle が来ないことがあるので、load から少し待ったら畳む
      let readyReported = false;
      const reportReady = () => {
        if (disposed || readyReported) return;
        readyReported = true;
        if (readyTimer !== null) {
          window.clearTimeout(readyTimer);
          readyTimer = null;
        }
        mark("interactive");
        onMapReady?.();
        // 準備完了の描画と演出の開始を先に反映してから、任意の飾りを読み込む。
        decorationTimer = window.setTimeout(() => {
          if (disposed) return;
          if (backgroundSprite) {
            mark("background-sprite-start");
            map.setSprite(backgroundSprite.sprite);
            for (const id of backgroundSprite.layers) {
              // 自前の丁目の札に重なるラベルは従来どおり非表示。
              if (!/poi|place|housenumber|label_city/.test(id) && map.getLayer(id)) {
                map.setLayoutProperty(id, "visibility", "visible");
              }
            }
          }
          void hydrateCrowd?.().catch(() => {});
          void hydrateLandmarks?.().catch(() => {});
        }, 0);
      };
      map.once("idle", reportReady);
      readyTimer = window.setTimeout(reportReady, 2500);
    });

    const setupOverlays = async () => {

      // ベクター背景は施設名などのラベルが自前の丁目バッジと重なるので、POI を消す
      if (useVector) {
        for (const layer of map.getStyle().layers ?? []) {
          // label_city は「高知市」が日曜市の文字と同じ場所に出て主役を奪うので、これも消す
          if (layer.type === "symbol" && /poi|place|housenumber|label_city/.test(layer.id)) {
            map.setLayoutProperty(layer.id, "visibility", "none");
          }
        }
      }

      if (useVector && featureFlags.illustratedBasemap) {
        try {
          applyIllustratedBasemap(map);
        } catch (error) {
          // 外部スタイルが変わっても、市場レイヤーの初期化は続ける。
          console.warn("[MapViewMapLibre] 背景のイラストスタイルを適用できませんでした", error);
        }
      }

      // 市場の色かぶせ
      if (featureFlags.backgroundOverlay !== "off") {
        map.addSource(SRC_TINT, { type: "image", url: MARKET_TINT_URL, coordinates: MARKET_TINT_COORDS });
        map.addLayer({ id: "nicchyo-tint", type: "raster", source: SRC_TINT, paint: { "raster-opacity": 1, "raster-fade-duration": 0 } });
      }

      // 道（Leaflet 版 RoadSurface と同じ形・色。値は config/roadStyle.ts が唯一の定義元）
      const chains = getRouteChains(routePoints);
      const polygons: GeoJSON.Feature[] = [];
      const corridors: GeoJSON.Feature[] = [];
      const edgeLines: GeoJSON.Feature[] = [];
      const laneLines: GeoJSON.Feature[] = [];
      const toPolygonFeature = (ring: Array<[number, number]>, properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({
        type: "Feature",
        properties,
        geometry: { type: "Polygon", coordinates: [[...ring, ring[0]].map(([lat, lng]) => [lng, lat])] },
      });
      const toLineFeature = (line: Array<[number, number]>, properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({
        type: "Feature",
        properties,
        geometry: { type: "LineString", coordinates: line.map(([lat, lng]) => [lng, lat]) },
      });
      // 市ごとに最も長い通りの中ほどへ名前を置く。
      const roadsById = new Map(mapRoute?.roads?.map((road) => [road.id, road]));
      const marketNames = new Map(mapRoute?.markets?.map((market) => [market.id, market.name]));
      const marketLabels = new Map<string, { point: [number, number]; length: number; textColor: string }>();
      // 先に全チェーンの形を作り、交差・分岐する他の道の面の内側では縁を引かない
      const built = chains
        .map((chain) => {
          const anchor = chain.points.map((p) => ({ lat: p.lat, lng: p.lng }));
          const centerline = densifyPath(anchor, 6);
          const smoothed = chain.points.length >= 3 ? smoothRoutePath(centerline, 2) : centerline;
          const road = chain.points.map((point) => roadsById.get(point.roadId ?? "")).find(Boolean);
          const marketId = road?.marketId;
          // 日曜市では従来の描画幅を維持し、新しい市では、編集画面の道幅を反映する。
          const halfWidth = marketId && marketId !== sundayMarketId && road && road.widthMeters > 0
            ? road.widthMeters / 2
            : routeConfig.roadHalfWidthMeters;
          const polygon = buildRoadPolygon(smoothed, halfWidth);
          if (polygon.length < 3 || smoothed.length < 2) return null;
          // 市の色（日曜市は従来の緑。ほかの市は管理画面で設定した色）
          const tintColor = mapMarketColor(marketId, mapRoute?.markets ?? [], sundayMarketId, ROAD_STYLE.overviewTintColor);
          return { key: chain.key, smoothed, polygon, marketId, halfWidth, tintColor };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      for (const road of built) {
        const { smoothed, polygon, halfWidth, tintColor } = road;
        polygons.push(toPolygonFeature(polygon, { tintColor }));

        const corridor = buildRoadPolygon(
          smoothed,
          getRoadCorridorHalfWidthMeters(halfWidth)
        );
        if (corridor.length >= 3) corridors.push(toPolygonFeature(corridor));

        // 縁は左右2本の独立した線。閉じたポリゴンの stroke だと道の両端にも
        // 線が回り込み、先へ続いている道が切り取った紙のように見えるため
        const edges = buildRoadEdges(smoothed, halfWidth);
        const otherRings = built.filter((o) => o.key !== road.key).map((o) => o.polygon);
        for (const side of [edges.left, edges.right]) {
          for (const run of clipLineOutsideRings(side, otherRings)) {
            edgeLines.push(toLineFeature(run));
          }
        }

        laneLines.push(toLineFeature(smoothed, { tintColor }));
        const id = road.marketId ?? sundayMarketId ?? "";
        if (smoothed.length > (marketLabels.get(id)?.length ?? 0)) {
          const mid = smoothed[Math.floor(smoothed.length / 2)];
          // 文字は日曜市だけ従来の濃い緑。ほかの市は市の色で書く
          const isSunday = !road.marketId || road.marketId === sundayMarketId;
          marketLabels.set(id, { point: [mid[1], mid[0]], length: smoothed.length, textColor: isSunday ? ROAD_STYLE.highlightLabelColor : tintColor });
        }
      }
      map.addSource(SRC_ROAD, { type: "geojson", data: { type: "FeatureCollection", features: polygons } });
      map.addSource(`${SRC_ROAD}-corridor`, { type: "geojson", data: { type: "FeatureCollection", features: corridors } });
      map.addSource(`${SRC_ROAD}-edges`, { type: "geojson", data: { type: "FeatureCollection", features: edgeLines } });
      map.addSource(`${SRC_ROAD}-lane`, { type: "geojson", data: { type: "FeatureCollection", features: laneLines } });
      map.addLayer({
        id: "nicchyo-road-fill",
        type: "fill",
        source: SRC_ROAD,
        paint: { "fill-color": ROAD_STYLE.surfaceColor, "fill-opacity": 1 },
      });
      map.addLayer({
        id: "nicchyo-road-corridor",
        type: "fill",
        source: `${SRC_ROAD}-corridor`,
        paint: { "fill-color": ROAD_STYLE.corridorColor, "fill-opacity": 1 },
      });
      // 中央線（車道の白い破線）。俯瞰時はこの上のタイントに隠れるよう先に足す
      map.addLayer({
        id: "nicchyo-road-lane",
        type: "line",
        source: `${SRC_ROAD}-lane`,
        layout: { "line-cap": "butt", "line-join": "round" },
        paint: {
          "line-color": ROAD_STYLE.laneColor,
          "line-opacity": ROAD_STYLE.laneOpacity,
          // Leaflet 版の getRoadLaneWeight と同じ段階
          "line-width": [
            "step",
            ["zoom"],
            ROAD_LANE_WEIGHT_STOPS[0][1],
            ...ROAD_LANE_WEIGHT_STOPS.slice(1).flatMap(([zoom, width]) => [
              zoom + ZOOM_OFFSET,
              width,
            ]),
          ] as ExpressionSpecification,
          // 破線は実寸（メートル）なのでズームで長さが変わる。line-dasharray は
          // interpolate に対応していないため、Leaflet 側と同じ刻みの step で近似する
          "line-dasharray": buildLaneDashExpression(),
        },
      });
      map.addLayer({
        id: "nicchyo-road-overview-tint",
        type: "fill",
        source: SRC_ROAD,
        maxzoom: OVERVIEW_MAX,
        paint: {
          // 市ごとの色（道のプロパティ tintColor。日曜市は overviewTintColor）
          "fill-color": ["get", "tintColor"] as ExpressionSpecification,
          "fill-opacity": ROAD_STYLE.overviewTintOpacity,
        },
      });
      // 縮小時の日曜市の強調。実寸の道幅は縮小すると 1px 未満になって地図に埋もれるので、
      // 中心線を画面上の太さで描く（寄るほど太くなり、薄れて実寸の道に引き継ぐ）。
      // 道の絵は highlightFadeEnd で消える
      const [highlightFadeStart, highlightFadeEnd] = MARKET_HIGHLIGHT_FADE_ZOOMS;
      const highlightOpacity: ExpressionSpecification = [
        "interpolate",
        ["linear"],
        ["zoom"],
        highlightFadeStart,
        1,
        highlightFadeEnd,
        0,
      ];
      map.addLayer({
        id: LAYER_MARKET_HIGHLIGHT_CASING,
        type: "line",
        source: `${SRC_ROAD}-lane`,
        maxzoom: highlightFadeEnd,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ROAD_STYLE.highlightCasingColor,
          "line-opacity": highlightOpacity,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 9, highlightFadeStart, 16] as ExpressionSpecification,
        },
      });
      map.addLayer({
        id: LAYER_MARKET_HIGHLIGHT,
        type: "line",
        source: `${SRC_ROAD}-lane`,
        maxzoom: highlightFadeEnd,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "tintColor"] as ExpressionSpecification,
          "line-opacity": highlightOpacity,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 5, highlightFadeStart, 12] as ExpressionSpecification,
        },
      });
      // 通りの名前。縮小時はランドマークより「日曜市」が先に目に入るようにする。
      // 倍率で置き場所が変わらないよう、通りの中ほどの 1 点に、通りの右側へ横書きで置く
      // （線に沿わせると、最大縮小付近は線が短くて文字が収まらず消え、置き場所も縦書きに変わってしまう）
      if (marketLabels.size > 0) {
        map.addSource(`${SRC_ROAD}-label`, {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: [...marketLabels].map(([id, { point, textColor }]) => ({
              type: "Feature",
              properties: { name: t(marketNames.get(id) ?? "日曜市"), textColor },
              geometry: { type: "Point", coordinates: point },
            })),
          },
        });
        map.addLayer({
          id: LAYER_MARKET_HIGHLIGHT_LABEL,
          type: "symbol",
          source: `${SRC_ROAD}-label`,
          // 文字は丁目バッジが出る（OVERVIEW_MIN）までに消す。線より先に消えないと、バッジの裏に文字が透けて見える
          maxzoom: OVERVIEW_MIN,
          layout: {
            "text-field": ["get", "name"],
            "text-font": TEXT_FONT,
            // 字間を詰める。ズームで文字が大きくなると 0.2em の字間が広がり、横に間延びして読みにくかったため
            "text-letter-spacing": 0.02,
            "text-size": ["interpolate", ["linear"], ["zoom"], 9, 20, highlightFadeStart, 18] as ExpressionSpecification,
            "text-anchor": "left",
            "text-offset": [1.1, 0],
            // 背景の地名や建物の名前と重なっても、日曜市の文字は消さない
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": ["get", "textColor"] as ExpressionSpecification,
            "text-halo-color": ROAD_STYLE.highlightLabelHaloColor,
            "text-halo-width": 2,
            "text-opacity": [
              "interpolate",
              ["linear"],
              ["zoom"],
              highlightFadeStart,
              1,
              OVERVIEW_MIN,
              0,
            ] as ExpressionSpecification,
          },
        });
      }
      map.addLayer({
        id: "nicchyo-road-edges",
        type: "line",
        source: `${SRC_ROAD}-edges`,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ROAD_STYLE.edgeColor,
          "line-opacity": ROAD_STYLE.edgeOpacity,
          // Leaflet 版の getRoadEdgeWeight と同じ段階。線形補間にすると片方だけ
          // なめらかに太くなって見た目がズレるので、あちらと同じ step で揃える
          "line-width": [
            "step",
            ["zoom"],
            ROAD_EDGE_WEIGHT_STOPS[0][1],
            ...ROAD_EDGE_WEIGHT_STOPS.slice(1).flatMap(([zoom, width]) => [
              zoom + ZOOM_OFFSET,
              width,
            ]),
          ] as ExpressionSpecification,
        },
      });

      // 屋台（通常）と人影の倍率。stall LOD で 0.6、最大ズームで 1.0、一段先で DETAIL_STALL_SCALE 倍
      const stallScale: ExpressionSpecification = [
        "interpolate",
        ["linear"],
        ["zoom"],
        MAX_ZOOM + SHOP_MARKER_LOD_OFFSETS.stall,
        0.6,
        MAX_ZOOM,
        1,
        DETAIL_ZOOM,
        DETAIL_STALL_SCALE,
      ];

      // お客さん（人影）。道の上にまばらに散らして「にぎわい」を出す。
      // 店舗より下のレイヤーに置き、不透明度を落として背景に沈める。
      // クリックハンドラは付けない（触れるものが増えると「主役は屋台」の原則が崩れる）
      if (featureFlags.crowd === "sprite") {
        map.addSource(SRC_CROWD, { type: "geojson", data: crowdToGeoJSON([]) });
        hydrateCrowd = async () => {
          mark("crowd-start");
          const sprites = await buildCrowdSprites(pixelRatio);
          if (disposed) return;
          for (const sprite of sprites) {
            if (!map.hasImage(sprite.id)) {
              map.addImage(sprite.id, sprite.image, { pixelRatio: sprite.pixelRatio });
            }
          }
          const people = buildCrowdPeople(routePoints, { halfWidthMeters: routeConfig.roadHalfWidthMeters });
          map.getSource<maplibregl.GeoJSONSource>(SRC_CROWD)?.setData(crowdToGeoJSON(people));
          mark("crowd-registered");
        };
        map.addLayer({
          id: LAYER_CROWD,
          type: "symbol",
          source: SRC_CROWD,
          // 屋台が出るズームから。俯瞰では点にしかならないので出さない
          minzoom: OVERVIEW_MAX,
          layout: {
            "icon-image": crowdIconImage(0),
            "icon-size": stallScale,
            "icon-anchor": "bottom",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-rotation-alignment": "viewport",
          },
          // 背景として沈ませる（濃いと屋台と主役争いになる）
          paint: { "icon-opacity": 0.72 },
        });
      }

      // ランドマーク画像（ズームに応じて 1.22^(z-18) 倍、Leaflet 版と同じ式）。
      // SVG も混ざるので、表示幅 × pixelRatio で描き起こしてから登録する
      landmarkSpecsRef.current = [];
      const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
      const fadeLandmarks = !reducedMotion.matches;
      // 縮小時の既存の濃さを、フェード後も維持する。
      const iconOpacity: ExpressionSpecification = [
        "interpolate", ["linear"], ["zoom"], 9, 0.7, LANDMARK_DETAIL_MIN_ZOOM, 1,
      ];
      map.addSource(SRC_LANDMARKS, { type: "geojson", data: buildLandmarkFeatures([], null) });
      hydrateLandmarks = async () => {
        mark("landmarks-start");
        const loaded = await Promise.all((landmarksRef.current ?? []).map(async (spec) => {
          try {
            const image = await rasterizeImageUrl(spec.url, spec.widthPx, pixelRatio);
            return { spec, image };
          } catch {
            return { spec, image: null };
          }
        }));
        if (disposed) return;
        landmarkSpecsRef.current = loaded.flatMap(({ spec, image }) => {
          if (!image) return [];
          const id = `landmark:${spec.key}`;
          if (!map.hasImage(id)) map.addImage(id, image, { pixelRatio });
          return [spec];
        });
        // 生成待ちの間に選択が変わった場合は最新の選択を使う。
        const spot = selectedSpotRef.current;
        const key = spot?.startsWith("landmark:") ? spot.slice("landmark:".length) : null;
        const source = map.getSource<maplibregl.GeoJSONSource>(SRC_LANDMARKS);
        if (!source || landmarkSpecsRef.current.length === 0) return;
        await source.setData(buildLandmarkFeatures(landmarkSpecsRef.current, key));
        if (disposed) return;
        mark("landmarks-registered");
        if (fadeLandmarks) {
          stopLandmarkEntrance = revealLandmarkLayers(map, {
            sourceId: SRC_LANDMARKS,
            iconLayers: LANDMARK_ICON_LAYERS,
            labelLayers: [LAYER_LANDMARK_LABELS, LAYER_LANDMARK_DETAIL_LABELS],
            iconOpacity,
            getReducedMotion: () => reducedMotion.matches,
          });
        }
      };
      // 画像は表示幅で登録済みなので、倍率は 1.22^(z-18) だけ（0.5〜2.8 に制限）。
      // スポットカードで選択中のランドマークは 1.18 倍にして目立たせる
      // （"zoom" は interpolate の直下でしか使えないので、選択倍率は各出力側に掛ける）
      const selectedScale: ExpressionSpecification = [
        "case",
        ["==", ["get", "selected"], 1],
        1.18,
        1,
      ];
      const landmarkSize: ExpressionSpecification = [
        "interpolate",
        ["exponential", 1.22],
        ["zoom"],
        // 下限ズームを下げて大きく縮小したとき、絵が地図に比べて巨大にならないよう、
        // 13.5 より下も縮め続ける（13.5 以上は従来どおり）
        9,
        ["*", 0.07, selectedScale],
        11,
        ["*", 0.11, selectedScale],
        13.5,
        ["*", 0.5, selectedScale],
        17,
        selectedScale,
        20,
        ["*", 1.816, selectedScale],
      ];
      const landmarkLayout = {
        "icon-image": ["get", "image"] as ExpressionSpecification,
        "icon-size": landmarkSize,
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport" as const,
      };
      // 大きく縮小したときだけ薄くして背景に退ける（13.5 以上は従来どおり不透明）
      const landmarkPaint = {
        "icon-opacity": fadeLandmarks ? 0 : iconOpacity,
      };
      // 主要な建物（showAtMinZoom）は常に出す。副次的な建物は従来どおり minZoom + 0.8 から、
      // 停留場・電車（minor）は従来どおり minZoom から。どちらも LANDMARK_DETAIL_MIN_ZOOM より縮小したときは出さない
      map.addLayer({
        id: "nicchyo-landmarks-min",
        type: "symbol",
        source: SRC_LANDMARKS,
        filter: ["all", SPOT_ILLUSTRATION_FILTER, ["==", ["get", "showAtMinZoom"], 1], ["==", ["get", "minor"], 0]],
        layout: landmarkLayout,
        paint: landmarkPaint,
      });
      map.addLayer({
        id: "nicchyo-landmarks",
        type: "symbol",
        source: SRC_LANDMARKS,
        minzoom: Math.max(LANDMARK_DETAIL_MIN_ZOOM, minZoom + 0.8),
        filter: ["all", SPOT_ILLUSTRATION_FILTER, ["==", ["get", "showAtMinZoom"], 0], ["==", ["get", "minor"], 0]],
        layout: landmarkLayout,
        paint: landmarkPaint,
      });
      map.addLayer({
        id: "nicchyo-landmarks-minor",
        type: "symbol",
        source: SRC_LANDMARKS,
        minzoom: Math.max(LANDMARK_DETAIL_MIN_ZOOM, minZoom),
        filter: ["all", SPOT_ILLUSTRATION_FILTER, ["==", ["get", "minor"], 1]],
        layout: landmarkLayout,
        paint: landmarkPaint,
      });
      map.addLayer({
        id: PEOPLE_ILLUSTRATION_LAYER,
        type: "symbol",
        source: SRC_LANDMARKS,
        minzoom: LANDMARK_DETAIL_MIN_ZOOM,
        maxzoom: DETAIL_ZOOM,
        filter: ["==", ["get", "decorative"], true],
        layout: landmarkLayout,
        paint: { "icon-opacity": iconOpacity },
      });
      // ランドマークのタップ → スポットカード（店舗バナーは閉じる）
      const handleLandmarkClick = (e: maplibregl.MapLayerMouseEvent) => {
        const key = e.features?.[0]?.properties?.key;
        if (typeof key !== "string") return;
        const landmark = landmarksRef.current?.find((spec) => spec.key === key);
        if (!landmark) return;
        setSelectedShop(null);
        onSpotSelectRef.current?.(landmarkToSpot(landmark));
      };
      for (const layerId of LANDMARK_ICON_LAYERS) {
        map.on("click", layerId, handleLandmarkClick);
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
      }
      // 地名ラベル（俯瞰時 zoom ≤ MIN+2.5 だけ。Leaflet 版の主要地名ラベルに相当）
      const landmarkLabelLayer = {
        type: "symbol" as const,
        source: SRC_LANDMARKS,
        layout: {
          "text-field": ["get", "name"] as ExpressionSpecification,
          "text-font": TEXT_FONT,
          // 縮小するほど少し小さくして、背景の地名・道路番号との競合を減らす
          "text-size": ["interpolate", ["linear"], ["zoom"], 9, 10, 13.5, 12] as ExpressionSpecification,
          "text-anchor": "top" as const,
          "text-offset": [0, 1.6] as [number, number],
          "text-rotation-alignment": "viewport" as const,
          "text-pitch-alignment": "viewport" as const,
        },
        paint: {
          "text-color": brandColors.ink,
          "text-halo-color": "rgba(255,255,255,0.92)",
          "text-halo-width": 1.6,
          "text-opacity": fadeLandmarks ? 0 : 1,
        },
      };
      // 最大縮小付近は「日曜市」の文字が主役なので、建物の名前は LANDMARK_NAME_MIN_ZOOM まで寄ってから出す
      // （ふだんの下限ズームでは minZoom の方が大きいので従来どおり）
      const landmarkNameMinZoom = Math.max(LANDMARK_NAME_MIN_ZOOM, minZoom);
      if (landmarkNameMinZoom < minZoom + 2.5) {
        map.addLayer({
          ...landmarkLabelLayer,
          id: LAYER_LANDMARK_LABELS,
          minzoom: landmarkNameMinZoom,
          maxzoom: minZoom + 2.5,
          filter: ["all", SPOT_ILLUSTRATION_FILTER, ["==", ["get", "showAtMinZoom"], 1], ["==", ["get", "minor"], 0]],
        });
      }
      // 副次的な建物・停留場・電車の名前は、LANDMARK_DETAIL_MIN_ZOOM より縮小したときは出さない
      // （ふだんの下限ズームでは従来どおり、縮小側の端から出る）
      const detailLabelMinZoom = Math.max(LANDMARK_DETAIL_MIN_ZOOM, minZoom);
      if (detailLabelMinZoom < minZoom + 2.5) {
        map.addLayer({
          ...landmarkLabelLayer,
          id: LAYER_LANDMARK_DETAIL_LABELS,
          minzoom: detailLabelMinZoom,
          maxzoom: minZoom + 2.5,
          filter: ["all", SPOT_ILLUSTRATION_FILTER, ["any", ["==", ["get", "showAtMinZoom"], 0], ["==", ["get", "minor"], 1]]],
        });
      }

      // 店舗スプライト
      mark("stall-sprites-wait");
      const sprites = await stallSpritesPromise;
      mark("stall-sprites-ready");
      if (disposed) return;
      for (const sprite of sprites) {
        if (!map.hasImage(sprite.id)) map.addImage(sprite.id, sprite.image, { pixelRatio: sprite.pixelRatio });
      }
      // バッジと木札の下地
      const uiRatio = Math.min(3, window.devicePixelRatio || 2);
      // 写真入りの屋台を細かい版で描き直すときの pixelRatio（一段先で DETAIL_STALL_SCALE 倍になる分）
      const detailRatio = uiRatio * DETAIL_STALL_SCALE;
      if (!map.hasImage(IMG_BADGE_FAVORITE)) {
        map.addImage(IMG_BADGE_FAVORITE, buildFavoriteBadgeSprite(uiRatio), { pixelRatio: uiRatio });
      }
      if (!map.hasImage(IMG_NAMEPLATE)) {
        const plate = buildNameplateSprite(uiRatio);
        map.addImage(IMG_NAMEPLATE, plate.image, {
          pixelRatio: uiRatio,
          stretchX: plate.stretchX,
          stretchY: plate.stretchY,
          content: plate.content,
        });
      }

      // 写真入りの屋台は店舗×状態ごとに違うので、必要になった時点で遅延生成する（まず等倍で描く）。
      // 一段先（DETAIL_ZOOM）では屋台を 2 倍に描くので、等倍用の絵では粗くなる。全店ぶんを最初から
      // 細かく描くと端末の記憶を食うため、最大ズームを越えて寄っているときに画面に見えている店だけ
      // detailRatio で描き直す（同じ ID のまま pixelRatio を上げて差し替える。表示上の大きさは変わらない）。
      // 細かい版は MAX_DETAIL_PHOTO_SPRITES 枚までにして、超えたら長く見ていないものから等倍に戻す。
      // 細かい版にするのは upgradeVisiblePhotoSprites だけで、画面の中心に近い店から上限の数までにする
      // （見えている店が上限より多いときに、細かい版にしては等倍に戻すのを繰り返さないため）
      const isDetailZoom = () => map.getZoom() > MAX_ZOOM + DETAIL_SPRITE_ZOOM_OFFSET;
      const photoSprites = new PhotoSpriteRegistry({ baseRatio: uiRatio, maxDetail: MAX_DETAIL_PHOTO_SPRITES });
      const findShopForPhotoId = (id: string): { shop: Shop; state: StallState } | null => {
        const [, shopIdText, stateText] = id.split(":");
        const state = STALL_STATES.find((s) => s === stateText);
        const shop = shopsRef.current.find((s) => s.id === Number(shopIdText));
        return shop && state ? { shop, state } : null;
      };
      const requestPhotoSprite = (shop: Shop, state: StallState, ratio: number, downgrade = false) => {
        const id = `photo:${shop.id}:${state}`;
        if (!photoSprites.want(id, ratio, downgrade)) return;
        // 仮画像を同期で登録しておく（無いままだと MapLibre が警告を出す）。読み込めたら中身を差し替える。
        // 状態が変わった店（選択・検索など）は、同じ写真の通常状態の絵を仮に使う。
        // 透明にすると、新しい絵ができるまで写真が一瞬消えて見える（細かさが違っても表示上の大きさは同じ）
        if (!map.hasImage(id)) {
          const normalId = `photo:${shop.id}:normal`;
          const normal = state !== "normal" && map.hasImage(normalId) ? map.getImage(normalId) : null;
          if (normal) {
            map.addImage(id, normal.data, { pixelRatio: normal.pixelRatio });
          } else {
            const width = Math.round((PHOTO_STALL_PX / STALL_PHOTO_HEIGHT_RATIO) * ratio);
            const height = Math.round(PHOTO_STALL_PX * ratio);
            map.addImage(id, new ImageData(width, height), { pixelRatio: ratio });
          }
        }
        // 細かい版（一段先）は軽いサムネイルでは画素が足りないので、元の写真から切り出す。
        // 読めなかったときはサムネイル、それもだめなら元の写真へ控えを回す
        const highRes = ratio > uiRatio;
        const photoUrl = getShopMapPhotoImage(shop, highRes);
        const thumbUrl = getShopThumbnailImage(shop);
        rasterizeStallWithPhoto(shop, state, photoUrl, PHOTO_STALL_PX, ratio, photoUrl !== thumbUrl ? thumbUrl : getShopPreviewImage(shop))
          .then((data) => {
            // 後から別の細かさを頼んでいたら、こちらは捨てる
            if (disposed || !photoSprites.done(id, ratio) || !map.hasImage(id)) return;
            const current = map.getImage(id);
            if (current && current.pixelRatio === ratio && current.data.width === data.width && current.data.height === data.height) {
              map.updateImage(id, data);
            } else {
              // 細かさが違う（等倍版 ⇄ 細かい版、通常状態の絵を借りた仮画像）ときは updateImage が使えないので登録し直す
              map.removeImage(id);
              map.addImage(id, data, { pixelRatio: ratio });
            }
            // 写真入りの絵ができた店は、下に重ねている通常の屋台を消す（下の屋台の脚や影がはみ出すため）
            map.setFeatureState({ source: SRC_SHOPS, id: shop.id }, { photoReady: true });
            for (const featureId of extraFeatureIdsRef.current.get(shop.id) ?? []) {
              map.setFeatureState({ source: SRC_SHOPS, id: featureId }, { photoReady: true });
            }
            for (const evictedId of photoSprites.overflow()) {
              const evicted = findShopForPhotoId(evictedId);
              if (evicted) requestPhotoSprite(evicted.shop, evicted.state, uiRatio, true);
            }
          })
          .catch(() => {
            // 読めない写真は通常の屋台のまま（透明のままにして下の屋台を見せる）。次の機会に頼み直せるようにする
            photoSprites.failed(id, ratio);
          });
      };
      // v6 から styleimagemissing は「起きたことを知らせるだけ」になり、
      // リスナーの中で addImage しても要求は解決されない。画像を用意する側は resolver を使う
      map.setMissingStyleImageResolver((id) => {
        if (!id.startsWith("photo:") || photoSprites.has(id)) return;
        const target = findShopForPhotoId(id);
        if (!target) return;
        // まず等倍で描く。一段先で見えている店は、落ち着いたときに upgradeVisiblePhotoSprites が細かい版にする
        requestPhotoSprite(target.shop, target.state, uiRatio);
      });
      // 最大ズームを越えて寄ったら、画面に見えている写真入りの屋台を細かい版に描き直す。
      // 描き終わって落ち着いたとき（idle）だけ見る（ピンチやスライダーの途中は等倍版を拡大したまま）
      const upgradeVisiblePhotoSprites = () => {
        if (disposed || !isDetailZoom() || !map.getLayer(LAYER_SHOP_PHOTOS)) return;
        const canvas = map.getCanvas();
        const centerX = canvas.clientWidth / 2;
        const centerY = canvas.clientHeight / 2;
        const visible = new Map<string, { shop: Shop; state: StallState; distance: number }>();
        for (const feature of map.queryRenderedFeatures({ layers: [LAYER_SHOP_PHOTOS] })) {
          const id = `photo:${feature.properties?.id}:${feature.properties?.state}`;
          const target = visible.get(id) ?? findShopForPhotoId(id);
          if (!target) continue;
          if (feature.geometry.type !== "Point") continue;
          const [lng, lat] = feature.geometry.coordinates;
          const point = map.project([lng, lat]);
          const distance = Math.hypot(point.x - centerX, point.y - centerY);
          if (distance < (visible.get(id)?.distance ?? Infinity)) visible.set(id, { ...target, distance });
        }
        // 画面の中心に近い店から、上限の数まで（上限より多く見えている広い画面でも、描き直しが止まるように）
        const nearest = Array.from(visible.entries())
          .sort((a, b) => a[1].distance - b[1].distance)
          .slice(0, MAX_DETAIL_PHOTO_SPRITES);
        for (const [id] of nearest) photoSprites.touch(id);
        for (const [, target] of nearest) requestPhotoSprite(target.shop, target.state, detailRatio);
      };
      map.on("idle", upgradeVisiblePhotoSprites);

      map.addSource(SRC_SHOPS, {
        type: "geojson",
        data: shopsToGeoJSON(shopFeaturesRef.current, displayRef.current),
        // ベクタータイル化で文字列 ID が数値に変換されないよう、区画 ID を属性から読む
        promoteId: "placementId",
        // 既定（18）のままだと、寄ったときも z18 のタイル（約 130m 四方）を拡大して使うので、
        // 画面外の店の画像までまとめて要求される。寄る上限までタイルを作って、画面の近くの店だけにする
        maxzoom: DETAIL_ZOOM,
      });
      appliedShopDataRef.current = { features: shopFeaturesRef.current, display: displayRef.current };
      // 写真入りは通常の屋台より大きいので、引いたときに隣と重ならないよう倍率を絞る
      const photoStallScale = buildPhotoStallScale({
        maxZoom: MAX_ZOOM,
        photoStallPx: PHOTO_STALL_PX,
        baseStallPx: ILLUSTRATION_SIZES.medium.height,
        spacingPxAtMax: SHOP_COLUMN_SPACING_METERS * getPixelsPerMeter(MAX_ZOOM - ZOOM_OFFSET),
        stallLodOffset: SHOP_MARKER_LOD_OFFSETS.stall,
        photoLodOffset: SHOP_MARKER_LOD_OFFSETS.photo,
        detailOffset: DETAIL_ZOOM - MAX_ZOOM,
        detailScale: DETAIL_STALL_SCALE,
      });
      map.addLayer({
        id: LAYER_SHOPS,
        type: "symbol",
        source: SRC_SHOPS,
        minzoom: OVERVIEW_MAX,
        layout: {
          "icon-image": ["concat", "stall:", ["get", "spriteKey"], ":", ["get", "state"]],
          "icon-size": stallScale,
          "icon-anchor": "bottom",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-rotation-alignment": "viewport",
          "symbol-sort-key": ["case", ["==", ["get", "state"], "selected"], 0, 1],
        },
        paint: {
          // photo LOD 以上では写真入りの屋台が上に重なる。写真入りの絵ができた店（photoReady）では
          // 下の通常の屋台を消す（写真入りは脚が短いので、下の屋台の脚や影がはみ出して見えるため）。
          // 写真を読めなかった店は通常の屋台のまま見せる
          "icon-opacity": [
            "step",
            ["zoom"],
            1,
            MAX_ZOOM + SHOP_MARKER_LOD_OFFSETS.photo,
            ["case", ["boolean", ["feature-state", "photoReady"], false], 0, 1],
          ],
        },
      });

      // 写真入りの屋台: photo LOD（maxZoom-1.4）以上で、通常の屋台に重ねて出す
      map.addLayer({
        id: LAYER_SHOP_PHOTOS,
        type: "symbol",
        source: SRC_SHOPS,
        minzoom: MAX_ZOOM + SHOP_MARKER_LOD_OFFSETS.photo,
        layout: {
          "icon-image": ["concat", "photo:", ["get", "id"], ":", ["get", "state"]],
          "icon-size": photoStallScale,
          "icon-anchor": "bottom",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-rotation-alignment": "viewport",
        },
      });

      // 木札（店名）: 対象が絞れている店だけに出す。
      //
      // 以前は nameplate LOD 以上の全店に出していたが、店名は「すでに対象を持っている
      // とき（検索・AI・選択）」に要るもので、通りを流し見しているときに答えになるのは
      // 写真のほう。日曜市には店名を持たない店も多い。全店に出すと、道の外側へ伸びた札が
      // 画面端で切れる（390px 幅では中心から 238px 必要なのに 195px しかない）うえ、
      // 静止時の地図が文字で埋まる。探しているあいだは ShopScanCards が写真ごと前に出す。
      //
      // 札は屋台の横（道の外側）に添える。一段先では屋台が大きくなるので、離す量も屋台と同じだけ広げる
      // （文字の大きさは変えない）。text-offset は layout なのでタイルのズーム（整数）でしか変わらず、
      // 寄る途中で札が写真にかぶる。描画のたびに計算される text-translate / icon-translate で広げる。
      // translate は店ごとに変えられないので、北側・南側で層を分ける
      for (const side of ["north", "south"] as const) {
        const dir = side === "north" ? 1 : -1;
        const extraPx: [number, number] = [
          NAMEPLATE_OFFSET_EM[0] * NAMEPLATE_TEXT_SIZE * dir * (DETAIL_STALL_SCALE - 1),
          NAMEPLATE_OFFSET_EM[1] * NAMEPLATE_TEXT_SIZE * (DETAIL_STALL_SCALE - 1),
        ];
        const translate: ExpressionSpecification = [
          "interpolate",
          ["linear"],
          ["zoom"],
          MAX_ZOOM,
          ["literal", [0, 0]],
          DETAIL_ZOOM,
          ["literal", extraPx],
        ];
        map.addLayer({
          id: side === "north" ? LAYER_SHOP_NAMEPLATES : `${LAYER_SHOP_NAMEPLATES}-south`,
          type: "symbol",
          source: SRC_SHOPS,
          minzoom: MAX_ZOOM + SHOP_MARKER_LOD_OFFSETS.nameplate,
          // 検索 / AI の結果は ShopScanCards がカードで名前ごと出すので、ここでは出さない
          // （同じ店の名前が木札とカードで二重になる）
          filter: [
            "all",
            ["match", ["get", "state"], ["selected"], true, false],
            side === "north" ? ["==", ["get", "side"], "north"] : ["!=", ["get", "side"], "north"],
          ],
          layout: {
            "text-field": ["get", "name"],
            "text-font": TEXT_FONT,
            "text-size": NAMEPLATE_TEXT_SIZE,
            "text-max-width": 9,
            "text-anchor": side === "north" ? "left" : "right",
            "text-offset": [NAMEPLATE_OFFSET_EM[0] * dir, NAMEPLATE_OFFSET_EM[1]],
            "text-rotation-alignment": "viewport",
            "text-pitch-alignment": "viewport",
            "icon-image": IMG_NAMEPLATE,
            "icon-text-fit": "both",
            "icon-text-fit-padding": [3, 8, 3, 8],
            "icon-rotation-alignment": "viewport",
            "symbol-sort-key": ["case", ["==", ["get", "state"], "selected"], 0, 1],
          },
          paint: {
            "text-color": "#4a3826",
            "text-translate": translate,
            "text-translate-anchor": "viewport",
            "icon-translate": translate,
            "icon-translate-anchor": "viewport",
          },
        });
      }

      // お気に入りバッジ（photo LOD 以上で、写真入りの屋台の角に。屋台と同じ倍率で動かす）
      map.addLayer({
        id: LAYER_SHOP_BADGES_FAVORITE,
        type: "symbol",
        source: SRC_SHOPS,
        minzoom: MAX_ZOOM + SHOP_MARKER_LOD_OFFSETS.photo,
        filter: ["==", ["get", "favorite"], true],
        layout: {
          "icon-image": IMG_BADGE_FAVORITE,
          "icon-size": photoStallScale,
          "icon-anchor": "center",
          "icon-offset": ["case", ["==", ["get", "side"], "north"], ["literal", [-34, -78]], ["literal", [34, -78]]],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-rotation-alignment": "viewport",
        },
      });

      // 写真入りの屋台は通常の屋台より大きく、その上に重なるので、両方の層で受ける
      for (const layerId of [LAYER_SHOPS, LAYER_SHOP_PHOTOS]) {
        map.on("click", layerId, (e) => {
          const f = e.features?.[0];
          const id = f?.properties?.id;
          if (typeof id !== "number") return;
          const primary = shopsRef.current.find((s) => s.id === id);
          const marketId = f?.properties?.marketId;
          const location = primary?.otherMarketLocations?.find((item) => item.marketId === marketId);
          const shop = primary && location ? { ...primary, ...location } : primary ?? null;
          if (shop && onShopSelectRef.current) {
            onShopSelectRef.current(shop);
            setSelectedShop(null);
            return;
          }
          setSelectedShop(shop);
        });
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
      }

      // 丁目バッジ（HTML マーカー、17 ≤ zoom < 19 のときだけ表示）
      const chomeGroups = new Map<string, { lats: number[]; lngs: number[] }>();
      for (const s of shopsRef.current) {
        if (!s.chome) continue;
        const g = chomeGroups.get(s.chome) ?? { lats: [], lngs: [] };
        g.lats.push(s.lat);
        g.lngs.push(s.lng);
        chomeGroups.set(s.chome, g);
      }
      const chomeSettingByLabel = new Map(chomeBadgeSettingsRef.current.map((item) => [item.label, item]));
      chomeMarkersRef.current = Array.from(chomeGroups.entries()).map(([chome, g]) => {
        const average = {
          lat: g.lats.reduce((a, b) => a + b, 0) / g.lats.length,
          lng: g.lngs.reduce((a, b) => a + b, 0) / g.lngs.length,
        };
        // 丁目ごとの設定（表示位置・ズーム範囲）があればそれを、無ければ店の平均位置と既定のズーム範囲を使う
        const { lat, lng, minZoom, maxZoom } = resolveChomeBadge(
          chomeSettingByLabel.get(chome),
          average,
          { min: OVERVIEW_MIN, max: OVERVIEW_MAX }
        );
        const el = document.createElement("div");
        el.className = "chome-area-badge";
        el.dataset.minZoom = String(minZoom);
        el.dataset.maxZoom = String(maxZoom);
        el.innerHTML =
          `<div class="chome-area-kanji">${t(CHOME_KANJI[chome] ?? chome[0])}</div>` +
          `<div class="chome-area-sublabel">${t("丁目")}</div>` +
          `<div class="chome-area-count">${t("{count}店").replace("{count}", String(g.lats.length))}</div>`;
        el.addEventListener("click", () => {
          map.flyTo({ center: [lng, lat], zoom: OVERVIEW_MAX + 0.2, duration: 600 });
        });
        return new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(map);
      });
      const updateChomeVisibility = () => {
        const z = map.getZoom();
        for (const m of chomeMarkersRef.current) {
          const el = m.getElement();
          const minZoom = Number(el.dataset.minZoom);
          const maxZoom = Number(el.dataset.maxZoom);
          el.style.display = z >= minZoom && z < maxZoom ? "" : "none";
        }
      };
      updateChomeVisibility();
      map.on("zoom", updateChomeVisibility);

      if (initialShopId) {
        const target = shopsRef.current.find((s) => s.id === initialShopId);
        if (target) {
          map.jumpTo({ center: [target.lng, target.lat], zoom: MAX_ZOOM });
          // 店舗ページや検索結果から `?shop=` で来たときは、寄るだけでなくバナーも開く。
          // 開かないと「どの店を見ていたのか」が分からなくなる（Leaflet 版と同じ挙動）
          if (openInitialShopBanner) setSelectedShop(target);
        }
      }
    };

    if (useVector) {
      map.setStyle(PUBLIC_VECTOR_STYLE_PATH, {
        transformStyle: (_previous, style) => {
          const prepared = prepareBasemapWithoutSprite(style);
          backgroundSprite = prepared.deferred;
          return prepared.style;
        },
      });
    }

    return () => {
      disposed = true;
      if (readyTimer !== null) window.clearTimeout(readyTimer);
      if (decorationTimer !== null) window.clearTimeout(decorationTimer);
      stopLandmarkEntrance?.();
      chomeMarkersRef.current.forEach((m) => m.remove());
      chomeMarkersRef.current = [];
      setMapLoaded(false);
      map.remove();
      mapRef.current = null;
    };
    // 初期化は 1 回だけ（フラグや道データの変更はページの再読み込みで反映する）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 道への吸着（after、および integrated のホイール・ピンチ分）:
  // 拡大が終わったら少し待って、中心を道の上へパンで寄せる。
  // MapLibre ではホイール・ピンチのズームに割り込めないので、integrated でもここで寄せる
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (featureFlags.roadSnap === "off") return;
    let lastZoom = map.getZoom();
    let timer: number | null = null;
    const clearSnapTimer = () => {
      if (timer === null) return;
      window.clearTimeout(timer);
      timer = null;
    };
    const handleZoomEnd = () => {
      const nextZoom = map.getZoom();
      const zoomingIn = nextZoom > lastZoom + 0.01;
      lastZoom = nextZoom;
      if (!zoomingIn) return;
      clearSnapTimer();
      timer = window.setTimeout(() => {
        timer = null;
        if (isTrackingRef.current) return;
        const c = map.getCenter();
        const snapped = snapToRoad(c.lat, c.lng);
        if (!snapped) return;
        map.easeTo({ center: [snapped[1], snapped[0]], duration: 350 });
      }, ROAD_SNAP_DELAY_MS);
    };
    map.on("zoomstart", clearSnapTimer);
    map.on("dragstart", clearSnapTimer);
    map.on("zoomend", handleZoomEnd);
    return () => {
      clearSnapTimer();
      map.off("zoomstart", clearSnapTimer);
      map.off("dragstart", clearSnapTimer);
      map.off("zoomend", handleZoomEnd);
    };
  }, [mapLoaded, featureFlags.roadSnap, snapToRoad]);

  // 人影の歩き（2 コマ）。何体いても setLayoutProperty は 1 回で済むのでコストは一定。
  // 裏タブのときは動かさない（見えないコマ送りに電池を使わない）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (featureFlags.crowd !== "sprite") return;
    if (!map.getLayer(LAYER_CROWD)) return;
    let frame = 0;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (!map.getLayer(LAYER_CROWD)) return;
      frame = (frame + 1) % CROWD_FRAME_COUNT;
      map.setLayoutProperty(LAYER_CROWD, "icon-image", crowdIconImage(frame));
    }, CROWD_FRAME_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [mapLoaded, featureFlags.crowd]);

  // スポットカードで選択中のランドマークを拡大する（properties.selected を差し替える）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const source = map.getSource(SRC_LANDMARKS) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    const key = selectedSpotId?.startsWith("landmark:") ? selectedSpotId.slice("landmark:".length) : null;
    source.setData(buildLandmarkFeatures(landmarkSpecsRef.current, key));
  }, [mapLoaded, selectedSpotId]);

  // おでかけサポート案内中は FacilityLayer が案内先を表示するため、通常のランドマークは隠す
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const visibility = suppressLandmarks ? "none" : "visible";
    for (const id of [...LANDMARK_ICON_LAYERS, PEOPLE_ILLUSTRATION_LAYER, LAYER_LANDMARK_LABELS, LAYER_LANDMARK_DETAIL_LABELS]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility);
    }
  }, [mapLoaded, suppressLandmarks]);

  // ShopScanCards のカードがタップされたとき。マーカータップと同じ状態にする
  useEffect(() => {
    if (!focusShopRequest) return;
    const shop = shopsRef.current.find((s) => s.id === focusShopRequest.shopId);
    if (shop) setSelectedShop(shop);
    // token が変わったときだけ開き直す（同じ店を続けてタップできるように）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusShopRequest?.token]);

  // 検証用バッジは開発時と ?perf=1 のときだけ出す（SSR と食い違わないよう effect で決める）
  const [showDebugBadge, setShowDebugBadge] = useState(false);
  useEffect(() => {
    setShowDebugBadge(
      process.env.NODE_ENV === "development" ||
        new URLSearchParams(window.location.search).get("perf") === "1"
    );
  }, []);

  // ---- 計測の橋渡し（?perf=1 のときだけ） ----
  useEffect(() => {
    if (!mapLoaded) return;
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("perf") !== "1") return;
    const map = mapRef.current;
    if (!map) return;

    const adapter: BenchMapLike = {
      getZoom: () => map.getZoom(),
      getMinZoom: () => map.getMinZoom(),
      getMaxZoom: () => map.getMaxZoom(),
      setZoom: (zoom, options) => {
        if (options?.animate === false) map.setZoom(zoom);
        else map.zoomTo(zoom, { duration: 250 });
      },
      panBy: (offset, options) => {
        map.panBy(offset, { duration: options?.animate === false ? 0 : (options?.duration ?? 0.6) * 1000 });
      },
      once: (event, handler) => map.once(event as "zoomend", handler),
      off: (event, handler) => map.off(event as "zoomend", handler),
      getContainer: () => map.getContainer(),
      setHighlightAll: (on) => {
        const states: ShopStateMap = new Map();
        if (on) for (const s of shopsRef.current) states.set(s.id, "search");
        applyShopData({ ...displayRef.current, states });
        return shopsRef.current.length;
      },
    };
    window.__nicchyoMapBench = {
      run: async (onProgress) => {
        const report = await runFullBenchmark(adapter, onProgress);
        return { ...report, flags: { ...featureFlags } };
      },
      domStats: () => ({
        markerPaneElements: 0,
        markerCount: 0,
        elementsPerMarker: 0,
        documentElements: document.querySelectorAll("*").length,
        jsHeapMb: null,
      }),
      zoomTo: (zoom) => map.zoomTo(zoom, { duration: 250 }),
      getZoom: () => map.getZoom(),
    };
    // 計測・デバッグ用に Map 本体も公開する（?perf=1 のときだけ）
    (window as unknown as { __nicchyoMapLibre?: maplibregl.Map }).__nicchyoMapLibre = map;
    window.dispatchEvent(new Event("nicchyo-map-bench-ready"));
    return () => {
      delete window.__nicchyoMapBench;
      delete (window as unknown as { __nicchyoMapLibre?: maplibregl.Map }).__nicchyoMapLibre;
    };
  }, [mapLoaded, featureFlags, applyShopData]);

  if (webglUnsupported) return <MapWebglUnsupported />;

  return (
    <div className="relative h-full w-full">
      {/* maplibre-gl.css が .maplibregl-map に position:relative を当てるので、サイズはインラインで明示する */}
      <div
        ref={containerRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", background: brandColors.base }}
      />
      {showDebugBadge && (
        <div className="pointer-events-none absolute left-3 top-3 z-[500] rounded-full bg-white/85 px-3 py-1 text-xs font-semibold text-slate-600 shadow">
          MapLibre 版（検証中） / 背景: {featureFlags.basemap === "vector-openfreemap" ? "ベクター" : "ラスター"}
        </div>
      )}
      {!hideMapUI && camera && (
        <LiveZoomMapControls
          map={camera}
          isTracking={isTracking}
          onToggleTracking={toggleTracking}
          minZoom={minZoom - ZOOM_OFFSET}
          maxZoom={DETAIL_ZOOM - ZOOM_OFFSET}
          zoomSliderVisible={zoomSliderVisible}
          onZoomSliderInteract={keepZoomSliderAlive}
          trackingButtonTop={trackingButtonTop}
        />
      )}
      {spotlightShopId && <SpotlightCountdownBar shopId={spotlightShopId} />}

      {/* ページ側から差し込む UI（「このへん、なにがある？」のパネル、AI 相談など） */}
      {overlaySlot}

      {selectedShop && (
        <ShopDetailBanner
          key={selectedShop.id}
          shop={selectedShop}
          onClose={() => setSelectedShop(null)}
          onNavigate={onNavigateToShop ? () => { onNavigateToShop(selectedShop); setSelectedShop(null); } : undefined}
          reserveBottomNavSpace={false}
        />
      )}
    </div>
  );
}

// 親（MapPageClient）は現在地の更新などで頻繁に描き直される。props が変わらない限り、
// この 1,300 行の本体は再実行しない（Leaflet 版 MapView と同じく memo で包む）
export default memo(MapViewMapLibre);
