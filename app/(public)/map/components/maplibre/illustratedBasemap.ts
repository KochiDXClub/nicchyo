import type { FillLayerSpecification, Map } from "maplibre-gl";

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
    ctx.fillStyle = "rgba(69,103,82,.15)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = "rgba(113,153,115,.30)";
    ctx.fill();
    ctx.strokeStyle = "rgba(67,107,81,.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - 1, y - 1, r * .62, Math.PI, Math.PI * 1.65);
    ctx.strokeStyle = "rgba(251,250,224,.78)";
    ctx.stroke();
  }
}

function roofGrain(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "rgba(101,86,72,.18)";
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
  tint("background", "background-color", "#f9f3e8");
  tint("landuse_residential", "fill-color", "#eae2d5");
  tint("park", "fill-color", "#d9e5cb");
  tint("landcover_wood", "fill-color", "#c8ddc4");
  tint("water", "fill-color", "#b9d8d6");
  tint("waterway", "line-color", "#b0cecb");
  tint("highway_minor", "line-color", "#fdf9ef");
  tint("highway_major_casing", "line-color", "#d8d1bf");
  tint("highway_major_inner", "line-color", "#fffcf1");
  tint("highway_path", "line-color", "#d4c9b5");

  map.addLayer({
    ...building,
    id: "nicchyo-basemap-building-shadow",
    minzoom: 15,
    paint: {
      "fill-color": "rgba(110,88,72,.23)",
      "fill-translate": [1.5, 2],
    },
  }, building.id);
  map.setPaintProperty(building.id, "fill-color", [
    "step", ["number", ["get", "render_height"], 0], "#e3d6c5", 12, "#e2cdbd", 25, "#d9cbb9",
  ]);
  tint(building.id, "fill-outline-color", "#c3af9c");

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
