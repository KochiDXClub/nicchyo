import type { ExpressionSpecification, Map, MapSourceDataEvent } from "maplibre-gl";

export const LANDMARK_ENTRANCE_MS = 240;
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type EntranceMap = Pick<Map, "getLayer" | "isSourceLoaded" | "on" | "off" | "setPaintProperty">;

export function revealLandmarkLayers(map: EntranceMap, options: {
  sourceId: string;
  iconLayers: readonly string[];
  labelLayers: readonly string[];
  iconOpacity: ExpressionSpecification;
  getReducedMotion: () => boolean;
}) {
  const { sourceId, iconLayers, labelLayers, iconOpacity, getReducedMotion } = options;
  let pending = true;

  const stop = () => {
    if (!pending) return;
    pending = false;
    map.off("sourcedata", onSourceData);
  };
  const reveal = () => {
    if (!pending || !map.isSourceLoaded(sourceId)) return;
    stop();
    const transition = { duration: getReducedMotion() ? 0 : LANDMARK_ENTRANCE_MS, delay: 0 };
    for (const id of iconLayers) {
      if (!map.getLayer(id)) continue;
      map.setPaintProperty(id, "icon-opacity-transition", transition);
      map.setPaintProperty(id, "icon-opacity", iconOpacity);
    }
    for (const id of labelLayers) {
      if (!map.getLayer(id)) continue;
      map.setPaintProperty(id, "text-opacity-transition", transition);
      map.setPaintProperty(id, "text-opacity", 1);
    }
  };
  function onSourceData(event: MapSourceDataEvent) {
    if (event.sourceId === sourceId && event.isSourceLoaded) reveal();
  }
  // 画像の登録だけでなく、描画用データが揃ってから開始する。
  map.on("sourcedata", onSourceData);
  reveal();
  return stop;
}
