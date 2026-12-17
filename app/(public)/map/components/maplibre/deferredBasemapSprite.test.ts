import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import { prepareBasemapWithoutSprite } from "./deferredBasemapSprite";

const sprite = "https://tiles.example/sprites/test";
const sample: StyleSpecification = {
  version: 8, sprite, glyphs: "https://tiles.example/{fontstack}/{range}.pbf",
  sources: { base: { type: "vector", tiles: ["https://tiles.example/{z}/{x}/{y}.pbf"], attribution: "Source" } },
  layers: [
    { id: "roads", type: "line", source: "base" },
    { id: "labels", type: "symbol", source: "base", layout: { "text-field": "{name}" } },
    { id: "shields", type: "symbol", source: "base", layout: { "text-field": "{ref}", "icon-image": "shield" } },
    { id: "other", type: "symbol", source: "base", layout: { "icon-image": "other", visibility: "none" } },
  ],
};

describe("prepareBasemapWithoutSprite", () => {
  it("leaves geometry, text, and attribution alone while deferring visible icon layers", () => {
    const result = prepareBasemapWithoutSprite(sample);
    expect(result.deferred).toEqual({ sprite, layers: ["shields"] });
    expect(result.style.sprite).toBeUndefined();
    expect(result.style.sources).toBe(sample.sources);
    expect(result.style.glyphs).toBe(sample.glyphs);
    expect(result.style.layers[0]).toBe(sample.layers[0]);
    expect(result.style.layers[1]).toBe(sample.layers[1]);
    expect(result.style.layers[2]).toMatchObject({ layout: { visibility: "none" } });
    expect(result.style.layers[3]).toBe(sample.layers[3]);
    expect(sample.sprite).toBe(sprite);
  });

  it("keeps sprites on the critical path for patterns or a multi-atlas style", () => {
    const pattern: StyleSpecification = { ...sample, layers: [
      { id: "pattern", type: "fill", source: "base", paint: { "fill-pattern": "park" } },
    ] };
    const multi: StyleSpecification = { ...sample, sprite: [{ id: "city", url: sprite }] };
    expect(prepareBasemapWithoutSprite(pattern)).toEqual({ style: pattern });
    expect(prepareBasemapWithoutSprite(multi)).toEqual({ style: multi });
  });
});
