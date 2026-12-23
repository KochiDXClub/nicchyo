'use client';

/**
 * GuideLayer
 *
 * おでかけサポートで案内中のスポットと経路をマップに描く。
 *
 * - 表示中の種類のスポットをマーカーで出す。選択中はひとまわり大きく脈打つ
 * - 経路は案内開始後に描く（表示用のデモでは複数の線を描ける）
 *
 * マーカーと経路線は別々に管理し、変わったものだけを差し替える
 * （毎回すべて消して描き直すと、地図を動かすたびに点滅して見える）。
 * 経路線は同じ id の線が残っていれば座標だけ更新する。
 *
 * HTML マーカー（maplibregl.Marker）と GeoJSON の line レイヤーで描く。
 * 地図ライブラリ本体は SSR で評価しないよう、使うときに動的 import する。
 */

import { useT } from '@/lib/i18n/LocaleContext';
import type { Translate } from '@/lib/i18n/translate';
import { useEffect, useRef } from 'react';
import type { Map as MapLibreMap, Marker as MapLibreMarker, GeoJSONSource } from 'maplibre-gl';
import type { MapSpot } from '@/lib/spots';
import type { LatLng } from '@/lib/facilities/geo';
import { getMapLibreMap, type MapCamera } from '../types/mapCamera';
import { escapeHtml } from '../utils/markerHtmlGenerator';

export type GuideRouteLine = {
  id: string;
  points: LatLng[];
  color: string;
  emphasis: 'faint' | 'strong';
};

type GuideLayerProps = {
  map: MapCamera | null;
  spots: MapSpot[];
  selectedSpotId?: string | null;
  routes: GuideRouteLine[];
  onSelectSpot?: (spot: MapSpot) => void;
};

/** 施設の印の HTML。案内パネルのデモ（IntroOdekakeDemo）も同じものを使う */
export function buildFacilityMarkerHtml(spot: MapSpot, isSelected: boolean): string {
  const size = isSelected ? 52 : 40;
  const fontSize = isSelected ? 26 : 20;
  const stateClass = isSelected ? 'facility-marker--nearest' : '';

  if (spot.iconUrl) {
    return `
      <div class="facility-marker ${stateClass}">
        <div class="facility-marker__pin facility-marker__pin--icon" style="width: ${size}px; height: ${size}px;">
          <img src="${escapeHtml(spot.iconUrl)}" alt="" width="${size}" height="${size}" draggable="false" />
        </div>
        <div class="facility-marker__label">${escapeHtml(spot.name)}</div>
      </div>
    `;
  }
  return `
    <div class="facility-marker ${stateClass}">
      <div class="facility-marker__pin" style="width: ${size}px; height: ${size}px; background-color: ${spot.accentColor}; font-size: ${fontSize}px;">${spot.emoji ?? '📍'}</div>
      <div class="facility-marker__label">${escapeHtml(spot.name)}</div>
    </div>
  `;
}

/** ルート線の見た目（IntroOdekakeDemo のデモとも共通） */
export const ROUTE_CASING = { color: '#ffffff', weight: 9, opacity: 0.9 };
export const ROUTE_STRONG = { weight: 5, opacity: 0.95, dash: [12, 9] as [number, number] };
export const ROUTE_FAINT = { weight: 3, opacity: 0.45, dash: [6, 8] as [number, number] };

const routeStyleKey = (route: GuideRouteLine) => `${route.color}:${route.emphasis}`;

/* ───────────────────────── MapLibre ───────────────────────── */

const MAPLIBRE_SOURCE_PREFIX = 'nicchyo-guide-route-';
/** ルート線をこのレイヤーの下（＝道の上、屋台の下）に差し込む */
const MAPLIBRE_ROUTE_BEFORE_LAYER = 'nicchyo-shops';

type MapLibreState = {
  t: Translate;
  map: MapLibreMap;
  maplibregl: typeof import('maplibre-gl') | null;
  markers: Map<string, { marker: MapLibreMarker; spot: MapSpot; selected: boolean }>;
  onSelectSpot?: (spot: MapSpot) => void;
  /** 経路 id → 見た目のキー（変わったらレイヤーを作り直す） */
  routeStyles: Map<string, string>;
  pendingSpots: { spots: MapSpot[]; selectedSpotId: string | null | undefined; onSelectSpot?: (spot: MapSpot) => void } | null;
};

function maplibreSyncMarkers(state: MapLibreState, spots: MapSpot[], selectedSpotId: string | null | undefined, onSelectSpot?: (spot: MapSpot) => void) {
  if (!state.maplibregl) {
    // ライブラリ読み込み待ち。読み込み後に最新の内容で描く
    state.pendingSpots = { spots, selectedSpotId, onSelectSpot };
    return;
  }
  const { maplibregl, map } = state;
  state.onSelectSpot = onSelectSpot;
  const visibleIds = new Set(spots.filter((spot) => spot.kind !== 'shop').map((spot) => spot.id));
  for (const [id, entry] of state.markers) {
    if (visibleIds.has(id)) continue;
    entry.marker.remove();
    state.markers.delete(id);
  }
  for (const spot of spots) {
    if (!visibleIds.has(spot.id)) continue;
    const selected = spot.id === selectedSpotId;
    let entry = state.markers.get(spot.id);
    if (!entry) {
      const el = document.createElement('div');
      el.className = 'facility-marker-container';
      const select = (event: Event) => {
        if (!entry || !state.onSelectSpot) return;
        event.preventDefault();
        event.stopPropagation();
        state.onSelectSpot(entry.spot);
      };
      el.addEventListener('click', select);
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') select(event);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([spot.lng, spot.lat]).addTo(map);
      entry = { marker, spot, selected };
      el.innerHTML = buildFacilityMarkerHtml(spot, selected);
      state.markers.set(spot.id, entry);
    }
    const el = entry.marker.getElement();
    if (entry.spot !== spot || entry.selected !== selected) {
      el.innerHTML = buildFacilityMarkerHtml(spot, selected);
      entry.marker.setLngLat([spot.lng, spot.lat]);
      entry.spot = spot;
      entry.selected = selected;
    }
    el.style.zIndex = selected ? '2' : '1';
    if (onSelectSpot) {
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', state.t('{name}を選ぶ').replace('{name}', () => spot.name));
      el.setAttribute('aria-pressed', String(selected));
      el.tabIndex = 0;
      el.style.cursor = 'pointer';
    } else {
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
      el.removeAttribute('aria-pressed');
      el.removeAttribute('tabindex');
      el.style.cursor = '';
    }
  }
}

function lineFeature(route: GuideRouteLine): GeoJSON.Feature<GeoJSON.LineString> {
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: route.points.map((p) => [p.lng, p.lat]) },
  };
}

function maplibreRemoveRoute(map: MapLibreMap, id: string) {
  const sourceId = `${MAPLIBRE_SOURCE_PREFIX}${id}`;
  for (const layerId of [`${sourceId}-casing`, `${sourceId}-line`]) {
    if (map.getLayer(layerId)) map.removeLayer(layerId);
  }
  if (map.getSource(sourceId)) map.removeSource(sourceId);
}

function maplibreSyncRoutes(state: MapLibreState, routes: GuideRouteLine[]) {
  const { map, routeStyles } = state;
  if (!map.getStyle()) return;
  const wanted = new Set(routes.map((r) => r.id));
  for (const id of Array.from(routeStyles.keys())) {
    if (wanted.has(id)) continue;
    maplibreRemoveRoute(map, id);
    routeStyles.delete(id);
  }
  const beforeId = map.getLayer(MAPLIBRE_ROUTE_BEFORE_LAYER) ? MAPLIBRE_ROUTE_BEFORE_LAYER : undefined;
  for (const route of [...routes].sort((a, b) => Number(a.emphasis === 'strong') - Number(b.emphasis === 'strong'))) {
    if (route.points.length < 2) continue;
    const sourceId = `${MAPLIBRE_SOURCE_PREFIX}${route.id}`;
    const styleKey = routeStyleKey(route);
    const source = map.getSource(sourceId) as GeoJSONSource | undefined;
    if (source && routeStyles.get(route.id) === styleKey) {
      source.setData(lineFeature(route));
      continue;
    }
    if (source) maplibreRemoveRoute(map, route.id);
    map.addSource(sourceId, { type: 'geojson', data: lineFeature(route) });
    const style = route.emphasis === 'strong' ? ROUTE_STRONG : ROUTE_FAINT;
    if (route.emphasis === 'strong') {
      map.addLayer(
        {
          id: `${sourceId}-casing`,
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ROUTE_CASING.color, 'line-width': ROUTE_CASING.weight, 'line-opacity': ROUTE_CASING.opacity },
        },
        beforeId
      );
    }
    map.addLayer(
      {
        id: `${sourceId}-line`,
        type: 'line',
        source: sourceId,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': route.color,
          'line-width': style.weight,
          'line-opacity': style.opacity,
          // MapLibre の dasharray は線幅の倍数なので、ピクセル値を線幅で割る
          'line-dasharray': [style.dash[0] / style.weight, style.dash[1] / style.weight],
        },
      },
      beforeId
    );
    routeStyles.set(route.id, styleKey);
  }
}

/* ───────────────────────── React ───────────────────────── */

export default function GuideLayer({ map, spots, selectedSpotId, routes, onSelectSpot }: GuideLayerProps) {
  const maplibreRef = useRef<MapLibreState | null>(null);
  // 最新の props（ライブラリ読み込み完了時にその時点の内容で描くため）
  const t = useT();
  const latestRef = useRef({ spots, selectedSpotId, routes, onSelectSpot, t });
  latestRef.current = { spots, selectedSpotId, routes, onSelectSpot, t };

  // ── 土台（レイヤーグループ / ライブラリ）は地図ごとに1回だけ用意する ──
  useEffect(() => {
    if (!map) return;
    let disposed = false;

    const maplibreMap = getMapLibreMap(map);
    if (!maplibreMap) return;
    const state: MapLibreState = { t: latestRef.current.t, map: maplibreMap, maplibregl: null, markers: new Map(), routeStyles: new Map(), pendingSpots: null };
    maplibreRef.current = state;
    const latest = latestRef.current;
    maplibreSyncRoutes(state, latest.routes);
    void import('maplibre-gl').then((maplibregl) => {
      if (disposed) return;
      state.maplibregl = maplibregl;
      const pending = state.pendingSpots ?? latestRef.current;
      state.pendingSpots = null;
      maplibreSyncMarkers(state, pending.spots, pending.selectedSpotId, pending.onSelectSpot);
    });
    return () => {
      disposed = true;
      maplibreRef.current = null;
      for (const { marker } of state.markers.values()) marker.remove();
      state.markers.clear();
      // マップ破棄後（map.remove 済み）の後片付けでは何もしない
      if (!maplibreMap.getStyle()) return;
      for (const id of Array.from(state.routeStyles.keys())) maplibreRemoveRoute(maplibreMap, id);
      state.routeStyles.clear();
    };
  }, [map]);

  // ── マーカーは「スポット一覧・選択」が変わったときだけ ──
  useEffect(() => {
    if (maplibreRef.current) maplibreSyncMarkers(maplibreRef.current, spots, selectedSpotId, onSelectSpot);
  }, [spots, selectedSpotId, onSelectSpot]);

  // ── 経路線は「経路」が変わったときだけ。同じ線は座標だけ更新する ──
  useEffect(() => {
    if (maplibreRef.current) maplibreSyncRoutes(maplibreRef.current, routes);
  }, [routes]);

  return null;
}
