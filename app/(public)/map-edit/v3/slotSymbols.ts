import type { Map as LibreMap } from "maplibre-gl";
import { EDITOR_COLORS as colors } from "./editorTheme";
import { MAPLIBRE_ZOOMS } from "./mapEditCamera";

// Screen-space symbols only. A location point is not a surveyed footprint.
export function addSlotSymbols(map: LibreMap, id: string, source: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 76;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);
  for (const occupied of [false, true]) {
    for (const selected of [false, true]) {
      ctx.clearRect(0, 0, 48, 38);
      ctx.fillStyle = colors.surface;
      ctx.fillRect(3, 3, 42, 32);
      if (occupied) {
        ctx.fillStyle = colors.accent;
        ctx.fillRect(7, 7, 34, 24);
      }
      ctx.strokeStyle = colors.ink;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 2]);
      ctx.strokeRect(5, 5, 38, 28);
      if (selected) {
        ctx.setLineDash([]);
        ctx.strokeStyle = colors.selectedSlot;
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, 45, 35);
      }
      map.addImage(`slot-${occupied}-${selected}`, ctx.getImageData(0, 0, 96, 76), { pixelRatio: 2 });
    }
  }
  map.addLayer({
    id, source, type: "symbol",
    layout: {
      "icon-image": ["concat", "slot-", ["to-string", ["get", "hasVendor"]], "-", ["to-string", ["get", "selected"]]],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["case", ["get", "selected"], 2, ["get", "hasVendor"], 1, 0],
      "icon-size": ["interpolate", ["linear"], ["zoom"], MAPLIBRE_ZOOMS[0], 0.28, MAPLIBRE_ZOOMS[1], 0.48, MAPLIBRE_ZOOMS[2], 1],
    },
  });
}
