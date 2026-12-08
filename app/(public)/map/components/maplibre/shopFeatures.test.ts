import { describe, expect, it } from "vitest";
import type { Shop } from "../../data/shops";
import {
  buildShopFeatures,
  diffShopDisplay,
  shopsToGeoJSON,
  type ShopDisplayState,
} from "./shopFeatures";

const shop = (id: number, extra: Partial<Shop> = {}) =>
  ({ id, name: `店${id}`, category: "野菜", lat: 33.5614 + id * 0.00001, lng: 133.5379, ...extra }) as unknown as Shop;

const display = (states: [number, "search" | "ai" | "selected"][] = [], favorites: number[] = []): ShopDisplayState => ({
  states: new Map(states),
  favorites: new Set(favorites),
});

describe("buildShopFeatures", () => {
  it("表示状態（state / favorite）は含めない", () => {
    const [f] = buildShopFeatures([shop(1)]);
    expect(f.properties).not.toHaveProperty("state");
    expect(f.properties).not.toHaveProperty("favorite");
    expect(f.properties).toMatchObject({ id: 1, name: "店1" });
  });
});

describe("shopsToGeoJSON", () => {
  it("変わらない属性に表示状態を重ねる", () => {
    const features = buildShopFeatures([shop(1), shop(2)]);
    const fc = shopsToGeoJSON(features, display([[2, "selected"]], [1]));
    expect(fc.features.map((f) => [f.properties?.state, f.properties?.favorite])).toEqual([
      ["normal", true],
      ["selected", false],
    ]);
    expect(fc.features[0].properties).toMatchObject(features[0].properties);
  });

  it("元の Feature を書き換えない（使い回すため）", () => {
    const features = buildShopFeatures([shop(1)]);
    shopsToGeoJSON(features, display([[1, "ai"]]));
    expect(features[0].properties).not.toHaveProperty("state");
  });
});

describe("diffShopDisplay", () => {
  const features = buildShopFeatures([shop(1), shop(2), shop(3)]);

  it("変わらなければ空", () => {
    expect(diffShopDisplay(features, display([[1, "ai"]]), display([[1, "ai"]]))).toEqual([]);
  });

  it("選択が移ったら、外れた店と選ばれた店の 2 件だけ", () => {
    const diff = diffShopDisplay(features, display([[1, "selected"]]), display([[3, "selected"]]));
    expect(diff).toEqual([
      {
        id: 1,
        addOrUpdateProperties: [
          { key: "state", value: "normal" },
          { key: "favorite", value: false },
        ],
      },
      {
        id: 3,
        addOrUpdateProperties: [
          { key: "state", value: "selected" },
          { key: "favorite", value: false },
        ],
      },
    ]);
  });

  it("お気に入りの切り替えも差分に出る", () => {
    const diff = diffShopDisplay(features, display(), display([], [2]));
    expect(diff.map((u) => u.id)).toEqual([2]);
    expect(diff[0].addOrUpdateProperties).toContainEqual({ key: "favorite", value: true });
  });
});

it("同じ店舗の異なる市の区画を別の場所に描き、お気に入りは同じ店として扱う", () => {
  const features = buildShopFeatures([{
    ...shop(1),
    otherMarketLocations: [{ marketId: "thursday", lat: 33.55, lng: 133.52, position: 99, roadSide: "south" }],
  }]);
  expect(features).toHaveLength(2);
  expect(features[1]).toMatchObject({ id: "1:thursday", geometry: { coordinates: [133.52, 33.55] }, properties: { id: 1, marketId: "thursday", side: "south" } });
  const before = { states: new Map(), favorites: new Set<number>() };
  const after = { states: new Map(), favorites: new Set([1]) };
  expect(shopsToGeoJSON(features, after).features.map((feature) => feature.properties?.favorite)).toEqual([true, true]);
  expect(diffShopDisplay(features, before, after).map((update) => update.id)).toEqual([1, "1:thursday"]);
});
