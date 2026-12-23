import type { FillLayerSpecification, Map } from "maplibre-gl";
import colors from "@/lib/theme/illustrated-basemap-colors.json";

const CANOPY = "nicchyo-basemap-canopy";
const ROOF = "nicchyo-basemap-roof-grain";

function drawPattern(map: Map, id: string, size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (map.hasImage(id)) return true;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  draw(ctx);
  map.addImage(id, ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
  return true;
}

function canopy(ctx: CanvasRenderingContext2D) {
  // Repeating ink shapes inside mapped green areas, not surveyed tree locations.
  for (const [x, y, r] of [[12, 14, 7], [29, 9, 5], [46, 21, 8], [18, 40, 8], [48, 49, 6], [31, 55, 4]]) {
    ctx.beginPath();
    ctx.arc(x + 2, y + 2, r, 0, 2 * Math.PI);
    ctx.fillStyle = colors["canopy-shadow"];
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = colors["canopy-leaves"];
    ctx.fill();
    ctx.strokeStyle = colors["canopy-edge"];
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - 1, y - 1, r * .62, Math.PI, Math.PI * 1.65);
    ctx.strokeStyle = colors["canopy-highlight"];
    ctx.stroke();
  }
}

function roofGrain(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = colors["building-grain"];
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = -32; y < 32; y += 8) {
    ctx.moveTo(0, y);
    ctx.lineTo(32, y + 32);
  }
  ctx.stroke();
}

/** Decorate only the existing vector basemap. No new geographic data or interactive layers. */
export function applyIllustratedBasemap(map: Map) {
  const fills = new globalThis.Map(
    (map.getStyle().layers ?? [])
      .filter((layer): layer is FillLayerSpecification => layer.type === "fill")
      .map((layer) => [layer.id, layer]),
  );

  const building = fills.get("building");
  if (!building || building["source-layer"] !== "building") return;
  const tint = (layer: string, property: "background-color" | "fill-color" | "fill-outline-color" | "line-color", color: string) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, property, color);
  };
  tint("background", "background-color", colors.ground);
  tint("landuse_residential", "fill-color", colors.residential);
  tint("park", "fill-color", colors.park);
  tint("landcover_wood", "fill-color", colors.wood);
  tint("water", "fill-color", colors.water);
  tint("waterway", "line-color", colors.waterway);
  tint("highway_minor", "line-color", colors["road-minor"]);
  tint("highway_major_casing", "line-color", colors["road-major-edge"]);
  tint("highway_major_inner", "line-color", colors["road-major"]);
  tint("highway_path", "line-color", colors.path);

  map.addLayer({
    ...building,
    id: "nicchyo-basemap-building-shadow",
    minzoom: 15,
    paint: {
      "fill-color": colors["building-shadow"],
      "fill-translate": [1.5, 2],
    },
  }, building.id);
  map.setPaintProperty(building.id, "fill-color", [
    "step", ["number", ["get", "render_height"], 0], colors["building-low"], 12, colors["building-mid"], 25, colors["building-high"],
  ]);
  tint(building.id, "fill-outline-color", colors["building-outline"]);

  if (drawPattern(map, CANOPY, 64, canopy)) {
    for (const id of ["park", "landcover_wood"]) {
      const layer = fills.get(id);
      if (!layer) continue;
      // Draw after both green base fills, but below buildings and roads.
      map.addLayer({
        ...layer,
        id: `nicchyo-basemap-${id}-ink`,
        minzoom: 14.8,
        paint: { "fill-pattern": CANOPY, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 15, .5, 17, .85] },
      }, "nicchyo-basemap-building-shadow");
    }
  }

  if (drawPattern(map, ROOF, 32, roofGrain)) {
    // Insert immediately above the building fill, keeping the original road layers on top.
    const layers = map.getStyle().layers;
    const nextLayer = layers[layers.findIndex((layer) => layer.id === building.id) + 1]?.id;
    map.addLayer({
      ...building,
      id: "nicchyo-basemap-building-grain",
      minzoom: 16,
      paint: { "fill-pattern": ROOF, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 16, 0, 18, .85] },
    }, nextLayer);
  }
}
