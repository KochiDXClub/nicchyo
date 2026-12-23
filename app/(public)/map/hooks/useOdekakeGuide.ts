'use client';

/**
 * useOdekakeGuide
 *
 * おでかけサポートの状態をまとめて持つフック。
 *
 *   URL（?guide=menu / ?facility=）→ 初期の種類
 *   お手洗い検索 / 選択中スポット / 案内中 … は画面側の状態
 *   経路・順位の計算は lib/guide（案内エンジン）に委ねる
 *
 * 起点は端末の現在地。候補画面の徒歩時間は日曜市の周辺で表示する。
 * 位置情報が許可されていない・取れていないときは、適当な場所から経路を出さず、
 * 状態（geoStatus）を画面に出して許可・再試行を促す。
 * プレビューは一度だけ測位し、案内を始めたときだけ watchPosition で現在地を追う。
 * 小さな測位のゆらぎで起点が動かないよう、一定以上動いたときだけ更新する。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Landmark } from '../types/landmark';
import type { MapRoute } from '../types/mapRoute';
import { getNearestPointOnRoad } from '../config/roadConfig';
import { landmarkToSpot, type MapSpot, type SpotKind } from '@/lib/spots';
import { distanceInMeters, type LatLng } from '@/lib/facilities/geo';
import {
  buildGuideNetworkForMap,
  findGuideRoute,
  geolocationOrigin,
  rankSpots,
  type GuideNetwork,
  type GuideOrigin,
  type RankedSpot,
  type WalkNetworkData,
} from '@/lib/guide';
import type { GuideQuery } from '@/lib/guide/query';
import { sendEvent } from '@/lib/analytics/sendEvent';
import { createLocationChoiceReporter } from '@/lib/analytics/locationPermissionCount';

/** この距離以内に近づいたら「到着」 */
const ARRIVAL_METERS = 25;
/** 測位の更新がこの距離未満なら起点を動かさない（ゆらぎで経路がブレるのを防ぐ） */
const ORIGIN_MOVE_THRESHOLD_METERS = 8;
/** 日曜市の通りから約1km以内を、徒歩で候補を探す範囲とする。 */
const MARKET_WALK_RADIUS_METERS = 1000;
const MAX_RESTROOM_ACCURACY_METERS = 75;
const MAX_RESTROOM_ROUTE_METERS = 1500;
const DEFAULT_KINDS: SpotKind[] = ['restroom'];

type Geolocation = { point: LatLng; accuracyMeters?: number };

function hasReliableAccuracy(accuracyMeters?: number): boolean {
  return accuracyMeters !== undefined && Number.isFinite(accuracyMeters) && accuracyMeters >= 0 && accuracyMeters <= MAX_RESTROOM_ACCURACY_METERS;
}

/**
 * 位置情報の状態
 *   checking    : 許可状態を調べている
 *   prompt      : まだ許可を求めていない（ボタンで求める）
 *   requesting  : 許可を求めている / 取得中
 *   granted     : 取得できている
 *   denied      : 許可されていない
 *   error       : 取得に失敗した（タイムアウト・測位不能）
 *   unsupported : この端末では使えない
 */
export type GeoStatus = 'checking' | 'prompt' | 'requesting' | 'granted' | 'denied' | 'error' | 'unsupported';

/**
 * 内容が同じなら前と同じ参照を返す。配列や経路を毎回作り直すと、描画側の effect が
 * そのたびに走ってマーカーや線が消えては出る（点滅する）ため、キーで比較して抑える。
 */
function useStableByKey<T>(value: T, key: string): T {
  const ref = useRef<{ key: string; value: T }>({ key, value });
  if (ref.current.key !== key) ref.current = { key, value };
  return ref.current.value;
}

const pointKey = (point: LatLng) => `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;

export function useOdekakeGuide({
  query,
  landmarks,
  mapRoute,
  preload = true,
}: {
  /** null なら案内は閉じている */
  query: GuideQuery | null;
  landmarks: Landmark[];
  mapRoute: MapRoute | undefined;
  /** 閉じている間に歩行者ネットワークを先読みするか。機能を隠しているときは false */
  preload?: boolean;
}) {
  const active = query !== null;

  // ── 種類（検索はお手洗いのみ。地図からの個別案内はその目的地の種類） ──
  const [kinds, setKinds] = useState<SpotKind[]>(DEFAULT_KINDS);
  // 閉じているとき（null）と ?guide=menu（種類なし）を区別し、閉じて開き直したときも
  // 選択・案内中の状態をリセットする。
  //
  // ただし「ここへ案内」で開いたときだけは別。あれは閉じた状態から
  // 「開く」と「そのスポットへ案内を始める」を続けて行うので、素直にリセットすると
  // 直前に始めた案内が消えて、ただ案内が開いただけになる。案内の開始を覚えておき、
  // その1回はリセットを見送る。
  const skipNextResetRef = useRef(false);
  const queryKey = query ? `open:${query.kinds.join(',')}` : 'closed';
  const lastQueryKeyRef = useRef(queryKey);
  useEffect(() => {
    if (lastQueryKeyRef.current === queryKey) return;
    lastQueryKeyRef.current = queryKey;
    if (skipNextResetRef.current) {
      skipNextResetRef.current = false;
      return;
    }
    setKinds(DEFAULT_KINDS);
    setSelectedId(null);
    setNavigating(false);
    setPinnedSpot(null);
  }, [query, queryKey]);

  // ── 選択・案内中 ──
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);
  const navigatingRef = useRef(navigating);
  navigatingRef.current = navigating;

  // ── 現在地（案内が開いている間だけ追う） ──
  const [geolocation, setGeolocation] = useState<Geolocation | null>(null);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('checking');
  const watchIdRef = useRef<number | null>(null);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
  }, []);

  /** 位置情報の取得を始める。未許可ならブラウザの許可ダイアログが出る（ユーザー操作から呼ぶ） */
  const [choiceReporter] = useState(createLocationChoiceReporter);

  const requestIdRef = useRef(0);
  const locatingRef = useRef(false);
  const cancelPosition = useCallback(() => {
    ++requestIdRef.current;
    locatingRef.current = false;
    stopWatching();
  }, [stopWatching]);
  const requestPosition = useCallback((track: boolean) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoStatus('unsupported');
      return;
    }
    stopWatching();
    setGeoStatus((prev) => (prev === 'granted' ? prev : 'requesting'));
    const requestId = ++requestIdRef.current;
    locatingRef.current = true;
    const onPosition: PositionCallback = (position) => {
      if (requestId !== requestIdRef.current) return;
      locatingRef.current = false;
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return;
      choiceReporter.onAllowed();
      setGeoStatus('granted');
      setGeolocation((prev) => {
        if (track && prev
          && hasReliableAccuracy(prev.accuracyMeters) === hasReliableAccuracy(position.coords.accuracy)
          && distanceInMeters(prev.point, point) < ORIGIN_MOVE_THRESHOLD_METERS) return prev;
        return { point, accuracyMeters: position.coords.accuracy };
      });
    };
    const onError: PositionErrorCallback = (error) => {
      if (requestId !== requestIdRef.current) return;
      locatingRef.current = false;
      if (error.code === error.PERMISSION_DENIED) {
        choiceReporter.onDenied();
        setGeolocation(null);
        setGeoStatus('denied');
        return;
      }
      // 一度取れた現在地は、後のタイムアウト等のエラーでは捨てない（起点がブレるため）。
      // まだ取れていなければ「取得に失敗」として再試行を促す
      setGeolocation((prev) => {
        if (!prev) setGeoStatus('error');
        return prev;
      });
    };
    const options = { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 };
    if (track) watchIdRef.current = navigator.geolocation.watchPosition(onPosition, onError, options);
    else navigator.geolocation.getCurrentPosition(onPosition, onError, options);
  }, [stopWatching, choiceReporter]);
  const requestLocation = useCallback(() => requestPosition(false), [requestPosition]);
  useEffect(() => {
    if (!active || !navigating) return;
    requestPosition(true);
    return cancelPosition;
  }, [active, navigating, requestPosition, cancelPosition]);

  useEffect(() => {
    if (!active) {
      stopWatching();
      setGeolocation(null);
      setGeoStatus('checking');
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoStatus('unsupported');
      return;
    }
    let cancelled = false;
    let permission: PermissionStatus | null = null;
    void choiceReporter.readPriorState();
    const applyState = (state: PermissionState) => {
      if (cancelled) return;
      if (state === 'denied') {
        cancelPosition();
        setGeolocation(null);
        setGeoStatus('denied');
      } else if (state === 'granted') {
        if (watchIdRef.current === null && !locatingRef.current) requestPosition(navigatingRef.current);
      } else if (watchIdRef.current === null && !locatingRef.current) {
        setGeoStatus('prompt');
      }
    };
    // 許可済みの端末だけ自動で測位する。未許可・不明なら明示的な操作を待つ。
    if (typeof navigator.permissions?.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (cancelled) return;
          permission = status;
          applyState(status.state);
          status.onchange = () => applyState(status.state);
        })
        .catch(() => applyState('prompt'));
    } else {
      applyState('prompt');
    }
    return () => {
      cancelled = true;
      if (permission) permission.onchange = null;
      cancelPosition();
    };
  }, [active, requestPosition, stopWatching, cancelPosition, choiceReporter]);

  // 許可ダイアログが放置された等で「取得中」のまま止まらないよう、一定時間で失敗扱いにする
  useEffect(() => {
    if (geoStatus !== 'requesting') return;
    const timer = window.setTimeout(() => setGeoStatus((prev) => (prev === 'requesting' ? 'error' : prev)), 20000);
    return () => window.clearTimeout(timer);
  }, [geoStatus]);

  // 起点は端末の現在地だけ。取れていないときは経路を出さない
  const origin: GuideOrigin | null = useMemo(() => {
    if (!active || !geolocation) return null;
    return geolocationOrigin(geolocation.point, geolocation.accuracyMeters);
  }, [active, geolocation]);

  const outsideMarket = useMemo(() => {
    if (!origin) return false;
    const { lat, lng } = origin.point;
    return distanceInMeters(origin.point, getNearestPointOnRoad(lat, lng)) > MARKET_WALK_RADIUS_METERS;
  }, [origin]);

  const inaccurateLocation = Boolean(origin && !hasReliableAccuracy(origin.accuracyMeters));
  const restroomSearch = kinds.every((kind) => kind === 'restroom');

  // ── スポットと道のネットワーク ──
  // 候補はランドマーク。店を目的地にしたときだけ、その1店を候補に加える（pinnedSpot）。
  // 300店を常に候補にすると一覧と経路計算が重くなるので、案内中の1店に限る
  const [pinnedSpot, setPinnedSpot] = useState<MapSpot | null>(null);
  const spots = useMemo(() => {
    const base = landmarks.map(landmarkToSpot);
    return pinnedSpot ? [...base, pinnedSpot] : base;
  }, [landmarks, pinnedSpot]);
  // 歩行者ネットワーク（約270KB）。
  //
  // 以前は「案内を開いたとき」に読み込んでいたが、それだと押してから取得が始まり、
  // 届くまで経路を引けないぶん待たされた。地図が落ち着いたころに裏で取っておく。
  // 取得はブラウザが暇なときに回すので、初回表示の邪魔はしない。
  const [walkLoadFailed, setWalkLoadFailed] = useState(false);
  const [walkData, setWalkData] = useState<WalkNetworkData | null>(null);
  useEffect(() => {
    if (walkData) return;
    let cancelled = false;
    const load = () => {
      void import('@/lib/guide/data/kochi-walk-network.json').then((mod) => {
        if (!cancelled) setWalkData(mod.default as WalkNetworkData);
      }).catch(() => {
        if (!cancelled) setWalkLoadFailed(true);
      });
    };
    // 開いているなら待たずに読む。まだなら暇なときに先読みする
    if (active) {
      load();
      return () => {
        cancelled = true;
      };
    }
    // 先読みは案内を使わない人にも約270KBを送る。データセーバーや遅い回線では
    // 先読みせず、開いたときに読む（その場合だけ従来どおり少し待たせる）
    if (!preload) return;
    const conn = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(load, { timeout: 4000 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(load, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, preload, walkData]);
  const network: GuideNetwork | null = useMemo(
    () => (active ? buildGuideNetworkForMap(walkData, mapRoute ?? null) : null),
    [active, mapRoute, walkData]
  );

  const ranked: RankedSpot[] = useMemo(() => {
    if (!active) return [];
    const entries = rankSpots(spots, {
      origin: restroomSearch ? (outsideMarket || inaccurateLocation || !walkData ? null : origin) : outsideMarket && !navigating ? null : origin,
      network,
      kinds,
    });
    if (!restroomSearch) return entries;
    return entries.map((entry) => ({
      ...entry,
      route: entry.isOpen !== false && entry.route?.viaNetwork && entry.route.distanceMeters <= MAX_RESTROOM_ROUTE_METERS ? entry.route : null,
    }));
  }, [active, kinds, navigating, network, origin, outsideMarket, inaccurateLocation, restroomSearch, spots, walkData]);

  const selected = useMemo(() => ranked.find((entry) => entry.spot.id === selectedId) ?? null, [ranked, selectedId]);
  const recommendation = useMemo<RankedSpot | null>(() => ranked.flatMap((entry) =>
    entry.spot.kind === 'restroom' && entry.route ? [{ ...entry, route: entry.route }] : []
  ).sort((a, b) =>
    Number(b.isOpen === true) - Number(a.isOpen === true) || a.route.distanceMeters - b.route.distanceMeters
  )[0] ?? null, [ranked]);
  const nearest = recommendation ?? ranked[0] ?? null;
  // 一時的な測位・経路の問題では案内自体を終了しない。経路が戻ったら自動再開する。
  const navigationPauseReason = navigating && restroomSearch && !selected?.route
    ? geoStatus === 'denied' ? '位置情報の許可がありません。案内を再開するには位置情報を許可してください。'
      : !origin || inaccurateLocation ? '現在地を正確に確認できるまで、徒歩案内を一時停止しています。'
        : outsideMarket ? '日曜市の周辺から離れたため、徒歩案内を一時停止しています。'
          : selected?.isOpen === false ? 'このお手洗いは利用時間外です。案内を終了してほかのお手洗いをご確認ください。'
            : '徒歩ルートを確認できないため、案内を一時停止しています。'
    : null;
  const preview = restroomSearch && !navigating ? (selected ? (selected.route ? selected : null) : recommendation) : null;
  const canNavigateTo = useCallback((spot: MapSpot) => spot.kind === 'restroom'
    ? Boolean(ranked.find((entry) => entry.spot.id === spot.id)?.route)
    : Boolean(origin), [origin, ranked]);

  /** マップに描くスポット（表示中の種類のもの）。中身が同じなら同じ配列を返す */
  const visibleSpotsRaw = useMemo(() => ranked.map((entry) => entry.spot), [ranked]);
  const visibleSpots = useStableByKey(visibleSpotsRaw, visibleSpotsRaw.map((spot) => spot.id).join('|'));

  /** お手洗いはプレビューでも経路を表示し、追跡は明示的な操作後に限る。 */
  const routesRaw = useMemo(() => {
    const target = navigating ? selected : preview;
    if (!target?.route) return [];
    return [{ id: target.spot.id, points: target.route.points, color: target.spot.accentColor, emphasis: 'strong' as const }];
  }, [navigating, preview, selected]);
  const routes = useStableByKey(
    routesRaw,
    routesRaw.map((r) => `${r.id}:${r.emphasis}:${r.points.length}:${pointKey(r.points[0])}:${pointKey(r.points[r.points.length - 1])}`).join('|')
  );

  // 出発時の距離を覚えておき、進み具合（0〜1）を出す
  const startDistanceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!navigating) startDistanceRef.current = null;
  }, [navigating, selectedId]);
  const remaining = selected?.route?.distanceMeters ?? null;
  if (navigating && remaining !== null && startDistanceRef.current === null) startDistanceRef.current = remaining;
  const progress =
    navigating && remaining !== null && startDistanceRef.current !== null
      ? startDistanceRef.current > 0
        ? Math.min(1, Math.max(0, 1 - remaining / startDistanceRef.current))
        : 1
      : 0;

  const arrived = useMemo(() => {
    if (!navigating || !selected || !origin || origin.type !== 'geolocation' || navigationPauseReason) return false;
    return distanceInMeters(origin.point, selected.spot) <= ARRIVAL_METERS;
  }, [navigating, navigationPauseReason, origin, selected]);

  // ── 利用ログ（open / navigation_start / arrived / navigation_stop） ──
  const eventContext = useCallback(
    (spot?: MapSpot | null) => {
      const entry = spot ? ranked.find((e) => e.spot.id === spot.id) : null;
      // 一覧にまだ無いスポット（種類を足した直後）は、その場で経路を計算して記録する
      const route =
        entry?.route ??
        (spot && origin ? findGuideRoute(origin.point, spot, network, { destinationName: spot.name }) : null);
      return {
        kinds,
        spot_key: spot?.landmarkKey ?? null,
        origin_type: origin?.type ?? null,
        walk_minutes: route?.walkMinutes ?? null,
        distance_meters: route ? Math.round(route.distanceMeters) : null,
      };
    },
    [kinds, network, origin, ranked]
  );
  const eventContextRef = useRef(eventContext);
  eventContextRef.current = eventContext;

  // guide_open は位置情報の状態が確定してから（許可の可否が origin_type に反映されてから）1回だけ送る
  const openLoggedKeyRef = useRef<string | null>(null);
  const geoSettled = geoStatus !== 'checking' && geoStatus !== 'requesting';
  useEffect(() => {
    if (!active) {
      openLoggedKeyRef.current = null;
      return;
    }
    if (!geoSettled || openLoggedKeyRef.current === queryKey) return;
    openLoggedKeyRef.current = queryKey;
    sendEvent('guide_open', eventContextRef.current(), { toServer: true });
  }, [active, geoSettled, queryKey]);

  const arrivedLoggedRef = useRef<string | null>(null);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id === null) setNavigating(false);
  }, []);

  const selectForPreview = useCallback((spot: MapSpot) => {
    if (!active) skipNextResetRef.current = true;
    setKinds(DEFAULT_KINDS);
    setSelectedId(spot.id);
    setNavigating(false);
  }, [active]);

  // 現在地が無い状態で「案内をはじめる」を押したときは、許可・取得を求めて待ち、
  // 現在地が取れたら自動で案内を始める
  const pendingNavigationRef = useRef<string | null>(null);
  const startNavigation = useCallback(
    (spot: MapSpot) => {
      // 閉じた状態から「ここへ案内」で呼ばれた場合、このあと query が closed → open に
      // 変わってリセットが走る。ここで始めた案内を消さないよう、その1回を見送らせる。
      //
      // すでに開いているとき（シートの一覧から始めたとき）は query が変わらないので
      // 立てない。立てっぱなしにすると、あとで /facilities から種類を変えて開き直した
      // ときの正当なリセットまで飛ばしてしまう
      if (!active) skipNextResetRef.current = true;
      // 店はランドマークの候補に無いので、その1店だけを候補に加える
      setPinnedSpot(spot.kind === 'shop' ? spot : null);
      if (!kinds.includes(spot.kind)) setKinds([spot.kind]);
      setSelectedId(spot.id);
      if (spot.kind === 'restroom' && !canNavigateTo(spot)) return;
      if (!geolocation) {
        pendingNavigationRef.current = spot.id;
        requestLocation();
        return;
      }
      pendingNavigationRef.current = null;
      setNavigating(true);
      arrivedLoggedRef.current = null;
      sendEvent('guide_navigation_start', eventContextRef.current(spot), { toServer: true });
    },
    [active, canNavigateTo, geolocation, kinds, requestLocation]
  );
  // 許可待ちだったスポットは、現在地が取れたら自動で案内を始める（ログもここで送る）
  useEffect(() => {
    if (!geolocation || !pendingNavigationRef.current) return;
    if (selectedId !== pendingNavigationRef.current) {
      pendingNavigationRef.current = null;
      return;
    }
    pendingNavigationRef.current = null;
    setNavigating(true);
    arrivedLoggedRef.current = null;
    const spot = ranked.find((e) => e.spot.id === selectedId)?.spot ?? spots.find((s) => s.id === selectedId);
    if (spot) sendEvent('guide_navigation_start', eventContextRef.current(spot), { toServer: true });
  }, [geolocation, ranked, selectedId, spots]);
  useEffect(() => {
    if (!active) pendingNavigationRef.current = null;
  }, [active]);
  const stopNavigation = useCallback(() => {
    pendingNavigationRef.current = null;
    setNavigating(false);
    // 店を目的地にしていたら候補から外し、種類の一覧にも残さない
    setPinnedSpot(null);
    setKinds(DEFAULT_KINDS);
    if (selected?.spot.kind !== 'restroom') setSelectedId(null);
    if (selected && arrivedLoggedRef.current !== selected.spot.id) {
      sendEvent('guide_navigation_stop', eventContextRef.current(selected.spot), { toServer: true });
    }
  }, [selected]);

  useEffect(() => {
    if (!arrived || !selected || arrivedLoggedRef.current === selected.spot.id) return;
    arrivedLoggedRef.current = selected.spot.id;
    sendEvent('guide_arrived', eventContextRef.current(selected.spot), { toServer: true });
  }, [arrived, selected]);

  return {
    active,
    kinds,
    origin,
    outsideMarket,
    inaccurateLocation,
    loadingWalkNetwork: !walkData && !walkLoadFailed,
    recommendation,
    preview,
    canNavigateTo,
    geoStatus,
    requestLocation,
    spots,
    visibleSpots,
    ranked,
    nearest,
    selected,
    selectedId,
    select,
    selectForPreview,
    routes,
    navigating,
    navigationPauseReason,
    startNavigation,
    stopNavigation,
    arrived,
    progress,
  };
}

export type OdekakeGuide = ReturnType<typeof useOdekakeGuide>;
