import type { MutableRefObject } from "react";
import type { EditState } from "./editHistory";
import type { CommitOptions } from "./useMapEditOperations";

/**
 * 編集操作のフック（道・建物など）が共通で使う、記録の入口。
 * useMapEditOperations が1つだけ作って各フックへ渡す。
 * 記録を通さずに状態だけ変えると、変更一覧・取り消し・保存のどれにも載らなくなるため、
 * 各フックは状態を必ず commit / commitTransition で変える（ドラッグ中の見た目だけの更新は例外）。
 */
export type EditCommitContext = {
  /** 今の編集状態（道・区画・建物・出店者） */
  currentState: () => EditState;
  /** 状態の一部を差し替え、1件の操作として記録する */
  commit: (next: Partial<EditState>, label: string, text: string, options?: CommitOptions) => void;
  /** 状態を before → after に変え、1件の操作として記録する */
  commitTransition: (before: EditState, after: EditState, label: string, text: string, options?: CommitOptions) => void;
  /** ドラッグ開始時点の状態。終了時に「開始時点 → 終了時点」を1件として記録する */
  dragBeforeRef: MutableRefObject<EditState | null>;
  setMessage: (message: string | null) => void;
};
