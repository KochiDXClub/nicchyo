import { describe, expect, it } from "vitest";
import { resolveChomeBadge, toChomeBadgeSettings } from "./chomeBadge";

const AVERAGE = { lat: 33.5, lng: 133.5 };
const DEFAULT_ZOOM = { min: 17, max: 19 };

describe("resolveChomeBadge", () => {
  it("設定が無ければ、店の平均位置と既定のズーム範囲を使う", () => {
    expect(resolveChomeBadge(undefined, AVERAGE, DEFAULT_ZOOM)).toEqual({ ...AVERAGE, minZoom: 17, maxZoom: 19 });
  });

  it("位置の設定があれば、その位置を使う", () => {
    const setting = { label: "一丁目", lat: 33.6, lng: 133.6, minZoom: null, maxZoom: null };
    expect(resolveChomeBadge(setting, AVERAGE, DEFAULT_ZOOM)).toMatchObject({ lat: 33.6, lng: 133.6 });
  });

  it("緯度か経度の片方だけなら、位置は平均のまま", () => {
    const setting = { label: "一丁目", lat: 33.6, lng: null, minZoom: null, maxZoom: null };
    expect(resolveChomeBadge(setting, AVERAGE, DEFAULT_ZOOM)).toMatchObject(AVERAGE);
  });

  it("ズームの設定があれば、その範囲を使い、無い側は既定を使う", () => {
    const setting = { label: "一丁目", lat: null, lng: null, minZoom: 15, maxZoom: null };
    expect(resolveChomeBadge(setting, AVERAGE, DEFAULT_ZOOM)).toMatchObject({ minZoom: 15, maxZoom: 19 });
  });
});

describe("toChomeBadgeSettings", () => {
  it("DB の列名を、表示設定の形へ変える", () => {
    expect(
      toChomeBadgeSettings([
        { label: "二丁目", badge_lat: 33.6, badge_lng: 133.6, badge_min_zoom: 16, badge_max_zoom: 18 },
      ])
    ).toEqual([{ label: "二丁目", lat: 33.6, lng: 133.6, minZoom: 16, maxZoom: 18 }]);
  });
});
