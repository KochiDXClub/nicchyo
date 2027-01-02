import { describe, expect, it } from "vitest";
import { compareAlongStreet, estimateStallPosition, streetGuides } from "./otesuji";

const place = (longitude: number, road_side: "left" | "right" | null, road_id: string | null = "main") => ({ latitude: 33.5615, longitude, road_side, road_id });
const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot((a.lat - b.lat) * 110922, (a.lng - b.lng) * 92876);

describe("追手筋の実際の位置", () => {
  it("2D で広げた 2 列を、南の車道の両脇（約 4.9m の間）に寄せる", () => {
    for (const lng of [133.5345, 133.536, 133.5385, 133.5412]) {
      const [left, right] = [estimateStallPosition(place(lng, "left")), estimateStallPosition(place(lng, "right"))];
      expect(metres(left, right)).toBeCloseTo(4.85, 1);
      expect(left.lat).toBeGreaterThan(right.lat);
    }
  });

  it("ほかの道や、側がわからない区画は動かさない", () => {
    expect(estimateStallPosition(place(133.536, "left", "ohashi-dori"))).toEqual({ lat: 33.5615, lng: 133.536 });
    expect(estimateStallPosition(place(133.536, null))).toEqual({ lat: 33.5615, lng: 133.536 });
  });

  it("歩く順に、同じ列を西から東へ並べる", () => {
    const places = [place(3, "right"), place(1, "left", "ohashi-dori"), place(2, "left"), place(1, "right"), place(1, "left")];
    expect([...places].sort(compareAlongStreet)).toEqual([places[4], places[2], places[3], places[0], places[1]]);
  });

  it("目印は、すべて有限の座標", () => {
    const { features } = streetGuides();
    expect(features).toHaveLength(3 + 6 + 14);
    for (const { geometry } of features) expect((geometry as GeoJSON.LineString).coordinates.flat(2).every(Number.isFinite)).toBe(true);
  });
});
