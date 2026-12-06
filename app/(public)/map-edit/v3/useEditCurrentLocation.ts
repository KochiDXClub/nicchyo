"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import * as maplibregl from "maplibre-gl";
import { EDITOR_COLORS } from "./editorTheme";

export type CurrentLocationState =
  | { status: "idle" }
  | { status: "locating" }
  | { status: "ok"; accuracyM: number }
  | { status: "error"; message: string };

/** 位置情報のエラーの種類を、画面の文言にする（拒否・取得失敗・非対応を分ける） */
export function currentLocationErrorMessage(code: number | null): string {
  if (code === null) return "この端末では現在地を取得できません";
  if (code === 1) return "位置情報の利用が許可されていません。ブラウザの設定で許可してください";
  return "現在地を取得できませんでした。電波の良い場所でもう一度試してください";
}

/**
 * マップ編集で、いま自分がいる場所を一度だけ求めて地図に印を出す。
 * 位置は保存しない（記録は現場登録の画面で行う）。
 */
export function useEditCurrentLocation(mapRef: RefObject<maplibregl.Map | null>) {
  const [state, setState] = useState<CurrentLocationState>({ status: "idle" });
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState({ status: "error", message: currentLocationErrorMessage(null) });
      return;
    }
    setState({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const map = mapRef.current;
        if (!map) return;
        const { latitude, longitude, accuracy } = position.coords;
        const lngLat: [number, number] = [longitude, latitude];
        if (!markerRef.current) {
          const el = document.createElement("div");
          el.setAttribute("aria-label", "いまの位置");
          el.style.cssText = `width:16px;height:16px;border-radius:50%;background:${EDITOR_COLORS.unsaved};border:3px solid ${EDITOR_COLORS.surface};box-shadow:0 0 0 2px rgba(37,99,235,.35)`;
          markerRef.current = new maplibregl.Marker({ element: el });
        }
        markerRef.current.setLngLat(lngLat).addTo(map);
        map.easeTo({ center: lngLat });
        setState({ status: "ok", accuracyM: Math.round(accuracy) });
      },
      (error) => setState({ status: "error", message: currentLocationErrorMessage(error.code) }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  }, [mapRef]);

  useEffect(() => () => { markerRef.current?.remove(); markerRef.current = null; }, []);

  return { state, locate };
}
