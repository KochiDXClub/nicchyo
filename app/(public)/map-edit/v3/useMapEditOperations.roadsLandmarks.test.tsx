import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { DEFAULT_MAP_ROUTE_CONFIG } from "../../map/types/mapRoute";
import { EMPTY_HISTORY, type EditHistory } from "./editHistory";
import { useMapEditOperations } from "./useMapEditOperations";
import type { EditableLandmark, EditableRoad, EditableShop, EditableVendor } from "./types";

// 道・建物の操作が、記録（変更一覧・取り消し・やり直し）を通ることを確かめる。
// 操作の実装が useRoadEditOperations / useLandmarkEditOperations に分かれても、
// useMapEditOperations から見た振る舞いが変わらないことを守る。

const road: EditableRoad = {
  id: "r1",
  name: "テスト通り",
  kind: "market",
  widthMeters: 36,
  marketId: "m1",
  points: [
    { id: "p0", lat: 33.56141, lng: 133.53, order: 0, roadId: "r1" },
    { id: "p1", lat: 33.56141, lng: 133.533, order: 1, roadId: "r1" },
  ],
};

const landmark: EditableLandmark = {
  key: "castle",
  name: "高知城",
  description: "",
  url: "/images/maps/elements/buildings/KochiCastle.webp",
  lat: 33.5607,
  lng: 133.5311,
  widthPx: 120,
  heightPx: 80,
  showAtMinZoom: false,
};

const slotOnRoad: EditableShop = {
  locationId: "loc-1",
  id: 1,
  position: 1,
  name: "未設定店舗 1",
  lat: 0,
  lng: 0,
  roadId: "r1",
  roadDistanceM: 5,
  roadSide: "left",
  roadOffsetM: 8,
  chome: "一丁目",
};

function setup(options: { shops?: EditableShop[]; landmarks?: EditableLandmark[]; maxLandmarks?: number } = {}) {
  const setMessage = vi.fn();
  const hook = renderHook(() => {
    const [history, setHistory] = useState<EditHistory>(EMPTY_HISTORY);
    const [shops, setShops] = useState(options.shops ?? []);
    const [roads, setRoads] = useState([road]);
    const [landmarks, setLandmarks] = useState(options.landmarks ?? [landmark]);
    const [vendors, setVendors] = useState<EditableVendor[]>([]);
    const ops = useMapEditOperations({
      history,
      setHistory,
      shops,
      setShops,
      roads,
      setRoads,
      landmarks,
      setLandmarks,
      vendors,
      setVendors,
      routeConfig: DEFAULT_MAP_ROUTE_CONFIG,
      mapSettingsLimits: { maxLandmarks: options.maxLandmarks ?? 80, maxUnassignedShopMarkers: 300 },
      setMessage,
    });
    return { ops, roads, landmarks, history };
  });
  return { hook, setMessage };
}

describe("道の操作", () => {
  it("属性を変えると記録され、取り消しとやり直しができる", () => {
    const { hook } = setup();
    act(() => hook.result.current.ops.patchRoad("r1", { name: "新しい名前" }, "の名前を変更"));
    expect(hook.result.current.roads[0].name).toBe("新しい名前");
    expect(hook.result.current.history.past).toHaveLength(1);
    act(() => hook.result.current.ops.undo());
    expect(hook.result.current.roads[0].name).toBe("テスト通り");
    act(() => hook.result.current.ops.redo());
    expect(hook.result.current.roads[0].name).toBe("新しい名前");
  });

  it("区画が乗っている道は削除せず、知らせる", () => {
    const { hook, setMessage } = setup({ shops: [slotOnRoad] });
    let deleted = true;
    act(() => {
      deleted = hook.result.current.ops.deleteRoad("r1");
    });
    expect(deleted).toBe(false);
    expect(hook.result.current.roads).toHaveLength(1);
    expect(setMessage).toHaveBeenCalledWith(expect.stringContaining("削除できません"));
  });

  it("区画のない道は削除でき、取り消すと戻る", () => {
    const { hook } = setup();
    act(() => {
      expect(hook.result.current.ops.deleteRoad("r1")).toBe(true);
    });
    expect(hook.result.current.roads).toHaveLength(0);
    act(() => hook.result.current.ops.undo());
    expect(hook.result.current.roads.map((r) => r.id)).toEqual(["r1"]);
  });

  it("点が2つ未満の道は作らず、2つ以上なら追加して id を返す", () => {
    const { hook } = setup();
    let id: string | null = "x";
    act(() => {
      id = hook.result.current.ops.createRoad([{ lat: 33.56, lng: 133.53 }]);
    });
    expect(id).toBeNull();
    act(() => {
      id = hook.result.current.ops.createRoad([
        { lat: 33.56, lng: 133.53 },
        { lat: 33.561, lng: 133.531 },
      ]);
    });
    expect(hook.result.current.roads).toHaveLength(2);
    expect(hook.result.current.roads[1]).toMatchObject({ id, kind: "street" });
    expect(hook.result.current.roads[1].points.map((p) => p.order)).toEqual([0, 1]);
  });

  it("頂点のドラッグは、終えた時点で開始時点からの1件として記録する", () => {
    const { hook } = setup();
    act(() => hook.result.current.ops.moveVertexLive("r1", "p1", 33.562, 133.534));
    act(() => hook.result.current.ops.moveVertexLive("r1", "p1", 33.563, 133.535));
    expect(hook.result.current.history.past).toHaveLength(0);
    act(() => hook.result.current.ops.moveVertexEnd("r1", "p1", 33.564, 133.536));
    expect(hook.result.current.history.past).toHaveLength(1);
    expect(hook.result.current.roads[0].points[1]).toMatchObject({ lat: 33.564, lng: 133.536 });
    act(() => hook.result.current.ops.undo());
    expect(hook.result.current.roads[0].points[1]).toMatchObject({ lat: 33.56141, lng: 133.533 });
  });

  it("頂点を挿入・削除でき、点が2つの道からは削除しない", () => {
    const { hook, setMessage } = setup();
    act(() => hook.result.current.ops.removeVertex("r1", "p1"));
    expect(hook.result.current.roads[0].points).toHaveLength(2);
    expect(setMessage).toHaveBeenCalledWith("道の点は2つより少なくできません。");
    act(() => hook.result.current.ops.insertVertex("r1", 0, 33.5615, 133.5315));
    expect(hook.result.current.roads[0].points.map((p) => p.lat)).toEqual([33.56141, 33.5615, 33.56141]);
    const insertedId = hook.result.current.roads[0].points[1].id;
    act(() => hook.result.current.ops.removeVertex("r1", insertedId));
    expect(hook.result.current.roads[0].points).toHaveLength(2);
  });
});

describe("建物の操作", () => {
  it("上限に達していると追加せず、知らせる", () => {
    const { hook, setMessage } = setup({ maxLandmarks: 1 });
    let key: string | null = "x";
    act(() => {
      key = hook.result.current.ops.addLandmark(33.56, 133.53);
    });
    expect(key).toBeNull();
    expect(hook.result.current.landmarks).toHaveLength(1);
    expect(setMessage).toHaveBeenCalledWith("建物オブジェクトは最大 1 件までです。");
  });

  it("追加・変更・削除がそれぞれ記録され、取り消せる", () => {
    const { hook } = setup({ landmarks: [] });
    let key: string | null = null;
    act(() => {
      key = hook.result.current.ops.addLandmark(33.56, 133.53);
    });
    expect(hook.result.current.landmarks[0]).toMatchObject({ key, name: "新しい建物", lat: 33.56, lng: 133.53 });
    act(() => hook.result.current.ops.patchLandmark(key!, { name: "市役所" }, "の名前を変更"));
    expect(hook.result.current.landmarks[0].name).toBe("市役所");
    act(() => hook.result.current.ops.deleteLandmark(key!));
    expect(hook.result.current.landmarks).toHaveLength(0);
    expect(hook.result.current.history.past).toHaveLength(3);
    act(() => hook.result.current.ops.undo());
    expect(hook.result.current.landmarks[0].name).toBe("市役所");
  });

  it("ドラッグは終えた時点で1件として記録し、取り消すと開始時点へ戻る", () => {
    const { hook } = setup();
    act(() => hook.result.current.ops.moveLandmarkLive("castle", 33.561, 133.532));
    expect(hook.result.current.history.past).toHaveLength(0);
    act(() => hook.result.current.ops.moveLandmarkEnd("castle", 33.562, 133.533));
    expect(hook.result.current.history.past).toHaveLength(1);
    expect(hook.result.current.landmarks[0]).toMatchObject({ lat: 33.562, lng: 133.533 });
    act(() => hook.result.current.ops.undo());
    expect(hook.result.current.landmarks[0]).toMatchObject({ lat: 33.5607, lng: 133.5311 });
  });
});
