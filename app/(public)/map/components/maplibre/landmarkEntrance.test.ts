import type { ExpressionSpecification, MapSourceDataEvent } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { LANDMARK_ENTRANCE_MS, revealLandmarkLayers } from "./landmarkEntrance";

function setup() {
  let ready = false;
  let reduce = false;
  let listener: ((event: MapSourceDataEvent) => void) | null = null;
  const map = {
    on: vi.fn((_, fn) => { listener = fn; }),
    off: vi.fn(() => { listener = null; }),
    getLayer: vi.fn((id: string) => id !== "absent"),
    isSourceLoaded: vi.fn(() => ready),
    setPaintProperty: vi.fn(),
  };
  const target: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 9, 0.7, 13.5, 1];
  const cancel = revealLandmarkLayers(map as unknown as Parameters<typeof revealLandmarkLayers>[0], {
    sourceId: "landmarks",
    iconLayers: ["building"],
    labelLayers: ["building-label", "absent"],
    iconOpacity: target,
    getReducedMotion: () => reduce,
  });
  return {
    cancel, map, target,
    setReducedMotion: () => { reduce = true; },
    emit: (sourceId: string, isSourceLoaded: boolean) => {
      if (sourceId === "landmarks") ready = isSourceLoaded;
      listener?.({ sourceId, isSourceLoaded } as MapSourceDataEvent);
    },
  };
}

describe("ランドマークのフェード", () => {
  it("対象のソースが揃ったときだけ開始し、元のズーム別不透明度を復元する", () => {
    const { map, emit, target } = setup();
    emit("terrain", true);
    emit("landmarks", false);
    expect(map.setPaintProperty).not.toHaveBeenCalled();
    emit("landmarks", true);
    emit("landmarks", true);
    expect(map.off).toHaveBeenCalledTimes(1);
    expect(map.setPaintProperty.mock.calls).toEqual([
      ["building", "icon-opacity-transition", { duration: LANDMARK_ENTRANCE_MS, delay: 0 }],
      ["building", "icon-opacity", target],
      ["building-label", "text-opacity-transition", { duration: LANDMARK_ENTRANCE_MS, delay: 0 }],
      ["building-label", "text-opacity", 1],
    ]);
  });

  it("データ待ち中に動きを減らす設定に変われば即時表示する", () => {
    const { emit, map, setReducedMotion } = setup();
    setReducedMotion();
    emit("landmarks", true);
    expect(map.setPaintProperty).toHaveBeenCalledWith("building", "icon-opacity-transition", { duration: 0, delay: 0 });
  });

  it("地図を閉じたあとには古い描画を更新しない", () => {
    const { cancel, emit, map } = setup();
    cancel();
    emit("landmarks", true);
    expect(map.off).toHaveBeenCalledTimes(1);
    expect(map.setPaintProperty).not.toHaveBeenCalled();
  });
});
