import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { OPENFREEMAP_STYLE_URL, OPENFREEMAP_TILEJSON_URL } from "@/app/(public)/map/config/basemap";

const tile = "https://tiles.openfreemap.org/planet/dated/{z}/{x}/{y}.pbf";
const style = {
  version: 8,
  layers: [{ id: "water", type: "fill", source: "openmaptiles" }],
  sprite: "https://tiles.openfreemap.org/sprites/ofm_f384/ofm",
  sources: { openmaptiles: { type: "vector", url: OPENFREEMAP_TILEJSON_URL, promoteId: "id" }, raster: { type: "raster" } },
};
const metadata = {
  tiles: [tile], attribution: "OpenFreeMap / OpenMapTiles / OpenStreetMap",
  bounds: [-180, -85, 180, 85], minzoom: 0, maxzoom: 14,
};

afterEach(() => vi.unstubAllGlobals());

describe("GET /api/map/basemap-style", () => {
  it("既存のスタイルと出典を変えず、動的なタイルURLを埋め込んで返す", async () => {
    const fetchSpy = vi.fn(async (url: string) => Response.json(url === OPENFREEMAP_STYLE_URL ? style : metadata));
    vi.stubGlobal("fetch", fetchSpy);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("s-maxage=900");
    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([OPENFREEMAP_STYLE_URL, OPENFREEMAP_TILEJSON_URL]);
    const result = await response.json();
    expect(result).toEqual({
      ...style,
      sources: { ...style.sources, openmaptiles: { type: "vector", promoteId: "id", ...metadata } },
    });
  });

  it.each([
    null,
    { ...metadata, tiles: ["https://other.example/{z}/{x}/{y}.pbf"] },
    { ...metadata, attribution: "" },
  ])("上流が利用できないか形式が異なれば従来のスタイルに戻す", async (tiles) => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url === OPENFREEMAP_STYLE_URL ? Response.json(style) :
        tiles ? Response.json(tiles) : new Response(null, { status: 503 })));
    const response = await GET();
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(OPENFREEMAP_STYLE_URL);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
