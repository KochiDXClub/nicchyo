import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { MapCamera } from "../types/mapCamera";
import { useNearbyPromptVisibility } from "./useNearbyPromptVisibility";

const fakeMap = (zoom: number) => ({ getZoom: () => zoom, on: vi.fn(), off: vi.fn() }) as unknown as MapCamera;

describe("useNearbyPromptVisibility", () => {
  it("パネルなどを閉じた直後、対象のズーム帯にいればボタンを出し直す", () => {
    const map = fakeMap(18);
    const { result, rerender } = renderHook(({ suppressed }) => useNearbyPromptVisibility({ map, suppressed, minZoom: 17, maxZoom: 19 }), {
      initialProps: { suppressed: false },
    });
    expect(result.current).toBe(false); // 最初は地図を動かすまで出さない

    rerender({ suppressed: true });
    expect(result.current).toBe(false);
    rerender({ suppressed: false });
    expect(result.current).toBe(true);
  });

  it("閉じたときに対象のズーム帯の外なら出さない", () => {
    const map = fakeMap(15);
    const { result, rerender } = renderHook(({ suppressed }) => useNearbyPromptVisibility({ map, suppressed, minZoom: 17, maxZoom: 19 }), {
      initialProps: { suppressed: true },
    });
    rerender({ suppressed: false });
    expect(result.current).toBe(false);
  });
});
