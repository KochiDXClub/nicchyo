"use client";

/**
 * 真ん中の十字に地図を動かして、位置を合わせる地図。
 * ピンをつまむと指で隠れて 1m の調整ができないので、動かすのは地図のほうにする。
 */
import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/lib/map/maplibreWorker";
import { createPositionStyle, STALLS_SOURCE } from "./positionMapStyle";

export type StallDot = { id: string; label: string; lat: number; lng: number; recorded: boolean };
type LatLng = { lat: number; lng: number };

type Props = {
  dots: StallDot[];
  selectedId: string;
  /** 選んだ区画の、今わかっている位置。変わったら、そこへ移る */
  start: LatLng;
  /** 自分で合わせた位置があるか。なくなったら（記録した・選び直した）、十字を start に戻す */
  aimed: boolean;
  onAim: (at: LatLng) => void;
  onPick: (id: string) => void;
};

/** 1 画素が約 9cm。スマホの幅に、道の全幅と両脇の建物が入る */
const ZOOM = 19.5;

export function PositionMap({ dots, selectedId, start, aimed, onAim, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  // 地図は 1 回だけ作るので、最新の値は ref から読む
  const latest = useRef({ dots, selectedId, onAim, onPick });
  latest.current = { dots, selectedId, onAim, onPick };

  const draw = () => {
    const { dots: all, selectedId: selected } = latest.current;
    const source = mapRef.current?.getSource(STALLS_SOURCE) as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: "FeatureCollection",
      features: all.map(({ id, label, lat, lng, recorded }) => ({ type: "Feature", properties: { id, label, recorded, selected: id === selected }, geometry: { type: "Point", coordinates: [lng, lat] } })),
    });
  };

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current, style: createPositionStyle(), center: [start.lng, start.lat], zoom: ZOOM,
      minZoom: 15, maxZoom: 22.5, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: false },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.on("load", draw);
    map.on("move", (event) => {
      // 区画を選んで移っている途中の位置は、合わせた位置として扱わない
      if ("auto" in event) return;
      const { lat, lng } = map.getCenter();
      latest.current.onAim({ lat, lng });
    });
    map.on("click", "stall-dots", (event) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") latest.current.onPick(id);
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(draw, [dots, selectedId]);

  useEffect(() => {
    if (!aimed) mapRef.current?.easeTo({ center: [start.lng, start.lat], duration: 400 }, { auto: true });
  }, [start.lat, start.lng, selectedId, aimed]);

  return (
    <div className="relative h-[55svh] min-h-72 overflow-hidden rounded-card ring-1 ring-line">
      <div ref={container} className="h-full w-full" role="application" aria-label="位置を合わせる地図。矢印キーで動かせます" />
      <svg viewBox="0 0 48 48" aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2">
        <g fill="none" strokeLinecap="round">
          <path d="M24 3v15M24 30v15M3 24h15M30 24h15" className="stroke-white" strokeWidth="6" />
          <path d="M24 3v15M24 30v15M3 24h15M30 24h15" className="stroke-status-critical-fg" strokeWidth="2.5" />
        </g>
        <circle cx="24" cy="24" r="2" className="fill-status-critical-fg" />
      </svg>
    </div>
  );
}
