import type { StyleSpecification } from "maplibre-gl";
import { brandColors } from "@/lib/design/brandColors";
import { streetGuides } from "@/lib/map/otesuji";

/** 航空写真の上で見分ける色。MapLibre の paint は色の文字列を取るので、ここにまとめる */
const COLORS = { recorded: brandColors.primary, estimated: brandColors.base, outline: brandColors.ink, guide: brandColors.accent, median: brandColors.primary };

export const STALLS_SOURCE = "stalls";

/** 国土地理院の航空写真に、道の形・横断歩道・建物の輪郭と名前・区画を重ねた地図。写真だけでは、近づくと木と影で目印が見えない */
export const createPositionStyle = (): StyleSpecification => ({
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    photo: {
      type: "raster",
      tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"],
      tileSize: 256,
      maxzoom: 18,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a>',
    },
    streets: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    guides: { type: "geojson", data: streetGuides() },
    [STALLS_SOURCE]: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
  },
  layers: [
    { id: "photo", type: "raster", source: "photo" },
    { id: "road", type: "fill", source: "guides", filter: ["==", ["get", "kind"], "road"], paint: { "fill-color": COLORS.outline, "fill-opacity": 0.55 } },
    { id: "median", type: "fill", source: "guides", filter: ["==", ["get", "kind"], "median"], paint: { "fill-color": COLORS.median, "fill-opacity": 0.35 } },
    { id: "building", type: "fill", source: "streets", "source-layer": "building", minzoom: 16, paint: { "fill-color": brandColors.base, "fill-opacity": 0.35 } },
    { id: "building-line", type: "line", source: "streets", "source-layer": "building", minzoom: 16, paint: { "line-color": brandColors.base, "line-width": 1.5 } },
    { id: "guide-edge", type: "line", source: "guides", filter: ["in", ["get", "kind"], ["literal", ["curb", "edge"]]], paint: { "line-color": COLORS.guide, "line-width": 2, "line-opacity": ["match", ["get", "kind"], "edge", 0.45, 0.95] } },
    { id: "guide-crossing", type: "line", source: "guides", filter: ["==", ["get", "kind"], "crossing"], paint: { "line-color": brandColors.base, "line-width": ["interpolate", ["exponential", 2], ["zoom"], 16, 1.5, 22, 60], "line-dasharray": [0.12, 0.12], "line-opacity": 0.8 } },
    {
      id: "place-name", type: "symbol", source: "streets", "source-layer": "poi", minzoom: 17,
      layout: { "text-field": ["coalesce", ["get", "name:ja"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-max-width": 8 },
      paint: { "text-color": COLORS.outline, "text-halo-color": brandColors.base, "text-halo-width": 2 },
    },
    {
      id: "stall-dots", type: "circle", source: STALLS_SOURCE,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 16, 3, 20, 9],
        "circle-color": ["case", ["get", "recorded"], COLORS.recorded, COLORS.estimated],
        "circle-stroke-color": COLORS.outline,
        "circle-stroke-width": ["case", ["get", "selected"], 4, 1.5],
      },
    },
    {
      id: "stall-numbers", type: "symbol", source: STALLS_SOURCE, minzoom: 18.5,
      filter: ["!", ["get", "selected"]],
      layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 14, "text-offset": [0, 1.3], "text-allow-overlap": true },
      paint: { "text-color": COLORS.outline, "text-halo-color": brandColors.base, "text-halo-width": 2 },
    },
  ],
});
