import { useCallback } from "react";
import type { EditableLandmark } from "./types";
import type { EditCommitContext } from "./editCommitContext";
import type { CommitOptions } from "./useMapEditOperations";
import type { MapSettingsLimits } from "./useMapEditData";

type Params = EditCommitContext & {
  landmarks: EditableLandmark[];
  setLandmarks: React.Dispatch<React.SetStateAction<EditableLandmark[]>>;
  mapSettingsLimits: MapSettingsLimits;
};

/** マップ編集の「建物」の操作（属性の変更・追加・削除・ドラッグでの移動） */
export function useLandmarkEditOperations(params: Params) {
  const { landmarks, setLandmarks, mapSettingsLimits, currentState, commit, commitTransition, dragBeforeRef, setMessage } = params;

  const patchLandmark = useCallback(
    (key: string, patch: Partial<EditableLandmark>, logText: string, options?: CommitOptions) => {
      const landmark = landmarks.find((l) => l.key === key);
      if (!landmark) return;
      commit(
        { landmarks: landmarks.map((l) => (l.key === key ? { ...l, ...patch } : l)) },
        "建物",
        `${landmark.name} ${logText}`,
        options
      );
    },
    [landmarks, commit]
  );

  const deleteLandmark = useCallback(
    (key: string) => {
      const landmark = landmarks.find((l) => l.key === key);
      if (!landmark) return;
      commit({ landmarks: landmarks.filter((l) => l.key !== key) }, "建物", `${landmark.name} を削除`);
    },
    [landmarks, commit]
  );

  /** 建物を新しく置く。置いた建物の key を返す（上限を超えるときは null） */
  const addLandmark = useCallback(
    (lat: number, lng: number): string | null => {
      if (landmarks.length >= mapSettingsLimits.maxLandmarks) {
        setMessage(`建物オブジェクトは最大 ${mapSettingsLimits.maxLandmarks} 件までです。`);
        return null;
      }
      const key = `landmark-${Date.now()}`;
      const newLandmark: EditableLandmark = {
        key,
        name: "新しい建物",
        description: "",
        url: "/images/maps/elements/buildings/KochiCastle.webp",
        lat,
        lng,
        widthPx: 120,
        heightPx: 80,
        showAtMinZoom: false,
      };
      commit({ landmarks: [...landmarks, newLandmark] }, "建物", "新しい建物を追加");
      return key;
    },
    [landmarks, commit, setMessage, mapSettingsLimits.maxLandmarks]
  );

  const moveLandmarkLive = useCallback(
    (key: string, lat: number, lng: number) => {
      if (!dragBeforeRef.current) dragBeforeRef.current = currentState();
      setLandmarks((prev) => prev.map((l) => (l.key === key ? { ...l, lat, lng } : l)));
    },
    [currentState, dragBeforeRef, setLandmarks]
  );

  const moveLandmarkEnd = useCallback(
    (key: string, lat: number, lng: number) => {
      const before = dragBeforeRef.current ?? currentState();
      dragBeforeRef.current = null;
      const landmark = before.landmarks.find((l) => l.key === key);
      if (!landmark) return;
      commitTransition(
        before,
        { ...before, landmarks: before.landmarks.map((l) => (l.key === key ? { ...l, lat, lng } : l)) },
        "建物",
        `${landmark.name} を移動`
      );
    },
    [currentState, dragBeforeRef, commitTransition]
  );

  return { patchLandmark, deleteLandmark, addLandmark, moveLandmarkLive, moveLandmarkEnd };
}
