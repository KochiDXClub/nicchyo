import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAP_FEATURE_FLAGS,
  normalizeMapFeatureFlags,
  parseMapFlagsFromSearch,
  resolveMapFeatureFlags,
  serializeMapFlags,
} from "./mapFeatureFlags";

describe("normalizeMapFeatureFlags", () => {
  it("不正な値や欠けた項目は既定値で埋める", () => {
    expect(normalizeMapFeatureFlags(null)).toEqual(DEFAULT_MAP_FEATURE_FLAGS);
    expect(normalizeMapFeatureFlags({ roadSnap: "bogus", zoomSkip: "after" })).toEqual({
      ...DEFAULT_MAP_FEATURE_FLAGS,
      zoomSkip: "after",
    });
  });

  it("既存の背景の種類を維持しながら、イラスト調を既定で有効にする", () => {
    expect(normalizeMapFeatureFlags({ basemap: "raster-carto" })).toMatchObject({
      basemap: "raster-carto",
      illustratedBasemap: true,
    });
    const vector = normalizeMapFeatureFlags({ basemap: "vector-openfreemap" });
    expect(vector.illustratedBasemap).toBe(true);
    expect(resolveMapFeatureFlags(vector, "?mapFlags=illustratedBasemap:off")).toMatchObject({
      basemap: "vector-openfreemap",
      illustratedBasemap: false,
    });
  });

  it("真偽値は on/off/true/false の文字列でも受け付ける", () => {
    expect(normalizeMapFeatureFlags({ zoomRenderIsolation: "off", landmarkCssScale: "true" })).toEqual({
      ...DEFAULT_MAP_FEATURE_FLAGS,
      zoomRenderIsolation: false,
      landmarkCssScale: true,
    });
  });
});

describe("parseMapFlagsFromSearch / resolveMapFeatureFlags", () => {
  it("?mapFlags= が無ければ上書きしない", () => {
    expect(parseMapFlagsFromSearch("?perf=1")).toBeNull();
    const server = { ...DEFAULT_MAP_FEATURE_FLAGS, roadSnap: "after" as const };
    expect(resolveMapFeatureFlags(server, "?perf=1")).toEqual(server);
  });

  it("URL の指定はサーバー設定より優先し、未指定の項目はサーバー設定を保つ", () => {
    const server = { ...DEFAULT_MAP_FEATURE_FLAGS, roadSnap: "after" as const, zoomRenderIsolation: false };
    const resolved = resolveMapFeatureFlags(server, "?perf=1&mapFlags=roadSnap:off,landmarkCssScale:off");
    expect(resolved).toEqual({
      ...server,
      roadSnap: "off",
      landmarkCssScale: false,
    });
  });

  it("知らないキーや壊れた組は無視する", () => {
    expect(parseMapFlagsFromSearch("?mapFlags=evil:1,roadSnap,zoomSkip:off")).toEqual({ zoomSkip: "off" });
  });

  it("serializeMapFlags は parse と往復できる", () => {
    const flags = { ...DEFAULT_MAP_FEATURE_FLAGS, roadSnap: "off" as const, zoomRenderIsolation: false };
    const parsed = parseMapFlagsFromSearch(`?mapFlags=${serializeMapFlags(flags)}`);
    expect(normalizeMapFeatureFlags(parsed)).toEqual(flags);
  });
});

describe("廃止した renderer キー", () => {
  it("保存済みの設定に renderer が残っていても無視する（設定を壊さない）", () => {
    const flags = normalizeMapFeatureFlags({ renderer: "leaflet", roadSnap: "off" });
    expect(flags).not.toHaveProperty("renderer");
    expect(flags.roadSnap).toBe("off");
  });

  it("URL の ?mapFlags=renderer:leaflet は無視する", () => {
    expect(parseMapFlagsFromSearch("?mapFlags=renderer:leaflet")).toBeNull();
  });
});
