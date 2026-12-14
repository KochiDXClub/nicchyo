import { useCallback } from "react";
import type { MapRoutePoint } from "../../map/types/mapRoute";
import { ROAD_KIND_DEFAULT_WIDTH, type EditableRoad } from "./types";
import type { EditCommitContext } from "./editCommitContext";
import type { CommitOptions } from "./useMapEditOperations";

type Params = EditCommitContext & {
  roads: EditableRoad[];
  setRoads: React.Dispatch<React.SetStateAction<EditableRoad[]>>;
  /** 道に乗っている区画の数。区画が乗った道は削除させない */
  shopCountOnRoad: (roadId: string) => number;
};

/** マップ編集の「道」の操作（属性の変更・追加・削除・頂点の移動/追加/削除） */
export function useRoadEditOperations(params: Params) {
  const { roads, setRoads, shopCountOnRoad, currentState, commit, commitTransition, dragBeforeRef, setMessage } = params;

  const patchRoad = useCallback(
    (roadId: string, patch: Partial<EditableRoad>, logText: string, options?: CommitOptions) => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return;
      commit({ roads: roads.map((r) => (r.id === roadId ? { ...r, ...patch } : r)) }, "道", `${road.name} ${logText}`, options);
    },
    [roads, commit]
  );

  /** 道を削除する。区画が乗っていて削除できなければ false */
  const deleteRoad = useCallback(
    (roadId: string): boolean => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return false;
      if (shopCountOnRoad(roadId) > 0) {
        setMessage(`${road.name} には区画があるため削除できません。`);
        return false;
      }
      commit({ roads: roads.filter((r) => r.id !== roadId) }, "道", `${road.name} を削除`);
      return true;
    },
    [roads, shopCountOnRoad, commit, setMessage]
  );

  /** 描いた点列から新しい道を作る。作った道の id を返す */
  const createRoad = useCallback(
    (draftPoints: { lat: number; lng: number }[]): string | null => {
      if (draftPoints.length < 2) return null;
      const id = `r${Date.now()}`;
      const name = `新しい道 ${roads.length + 1}`;
      const points: MapRoutePoint[] = draftPoints.map((p, index) => ({
        id: `${id}-p${index}`,
        lat: p.lat,
        lng: p.lng,
        order: index,
        roadId: id,
      }));
      const newRoad: EditableRoad = { id, name, kind: "street", widthMeters: ROAD_KIND_DEFAULT_WIDTH.street, points };
      commit({ roads: [...roads, newRoad] }, "道", `${name} を追加（頂点${points.length}）`);
      return id;
    },
    [roads, commit]
  );

  const moveVertexLive = useCallback(
    (roadId: string, pointId: string, lat: number, lng: number) => {
      if (!dragBeforeRef.current) dragBeforeRef.current = currentState();
      setRoads((prev) =>
        prev.map((r) =>
          r.id === roadId ? { ...r, points: r.points.map((p) => (p.id === pointId ? { ...p, lat, lng } : p)) } : r
        )
      );
    },
    [currentState, dragBeforeRef, setRoads]
  );

  // 終了時の座標は引数で受け取り、ドラッグ開始時点の状態に当てはめて「後」を作る
  // （最後の drag イベントによる状態更新がまだ描画に反映されていなくても、記録がずれないようにするため）
  const moveVertexEnd = useCallback(
    (roadId: string, pointId: string, lat: number, lng: number) => {
      const before = dragBeforeRef.current ?? currentState();
      dragBeforeRef.current = null;
      const road = before.roads.find((r) => r.id === roadId);
      if (!road) return;
      commitTransition(
        before,
        {
          ...before,
          roads: before.roads.map((r) =>
            r.id === roadId ? { ...r, points: r.points.map((p) => (p.id === pointId ? { ...p, lat, lng } : p)) } : r
          ),
        },
        "道",
        `${road.name} の形を変更`
      );
    },
    [currentState, dragBeforeRef, commitTransition]
  );

  const removeVertex = useCallback(
    (roadId: string, pointId: string) => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return;
      if (road.points.length <= 2) {
        setMessage("道の点は2つより少なくできません。");
        return;
      }
      commit(
        { roads: roads.map((r) => (r.id === roadId ? { ...r, points: r.points.filter((p) => p.id !== pointId) } : r)) },
        "道",
        `${road.name} の点を削除`
      );
    },
    [roads, commit, setMessage]
  );

  const insertVertex = useCallback(
    (roadId: string, afterIndex: number, lat: number, lng: number) => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return;
      const newPoint: MapRoutePoint = { id: `${roadId}-p${Date.now()}`, lat, lng, order: afterIndex + 1, roadId };
      commit(
        {
          roads: roads.map((r) =>
            r.id === roadId
              ? { ...r, points: [...r.points.slice(0, afterIndex + 1), newPoint, ...r.points.slice(afterIndex + 1)] }
              : r
          ),
        },
        "道",
        `${road.name} に点を追加`
      );
    },
    [roads, commit]
  );

  return { patchRoad, deleteRoad, createRoad, moveVertexLive, moveVertexEnd, removeVertex, insertVertex };
}
