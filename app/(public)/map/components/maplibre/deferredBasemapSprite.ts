import type { StyleSpecification } from "maplibre-gl";

/** Keep map geometry, text and attribution; load auxiliary basemap icons after the first usable frame. */
export function prepareBasemapWithoutSprite(style: StyleSpecification): {
  style: StyleSpecification;
  deferred?: { sprite: string; layers: string[] };
} {
  // A multi-sprite style or an asset used as a surface pattern is not an auxiliary icon atlas.
  if (typeof style.sprite !== "string" || style.layers.some((layer) =>
    "paint" in layer && Object.keys(layer.paint ?? {}).some((key) => key.endsWith("-pattern")))) {
    return { style };
  }

  const deferredLayers: string[] = [];
  const layers = style.layers.map((layer) => {
    if (layer.type !== "symbol" || layer.layout?.["icon-image"] === undefined || layer.layout.visibility === "none") {
      return layer;
    }
    deferredLayers.push(layer.id);
    return { ...layer, layout: { ...layer.layout, visibility: "none" as const } };
  });
  const { sprite, ...base } = style;
  return { style: { ...base, layers }, deferred: { sprite, layers: deferredLayers } };
}
