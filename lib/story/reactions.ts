// ストーリー（近況）のハートリアクション用クライアントヘルパー。
// 押したかどうかはこの端末だけで覚え（reactedContents）、サーバーには ID を送らず件数の増減だけを送る（#1069 判断 G）。

import { hasReacted, rememberReacted } from "./reactedContents";
import {
  chunkArray,
  mergeReactionCounts,
  REACTION_COUNTS_MAX_IDS,
  type ReactionCountsResult,
} from "./reactionCounts";

export type ReactionState = { count: number; reacted: boolean };
export type { ReactionCountsResult } from "./reactionCounts";

/** 指定ストーリーの現在のリアクション状態（総数・この端末で押しているか）を取得する */
export async function fetchReactionState(contentId: string): Promise<ReactionState> {
  const res = await fetch(`/api/stories/${encodeURIComponent(contentId)}/reactions`);
  if (!res.ok) throw new Error("リアクションの取得に失敗しました");
  const { count } = (await res.json()) as { count: number };
  return { count, reacted: hasReacted(contentId) };
}

/** ハートをトグル（付与/解除）し、更新後の状態を返す。成功したときだけ端末の覚えを書き換える */
export async function toggleReaction(contentId: string, reacted: boolean): Promise<ReactionState> {
  const next = !reacted;
  const res = await fetch(`/api/stories/${encodeURIComponent(contentId)}/reactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reacted: next }),
  });
  if (!res.ok) throw new Error("リアクションの更新に失敗しました");
  const { count } = (await res.json()) as { count: number };
  rememberReacted(contentId, next);
  return { count, reacted: next };
}

/**
 * 複数投稿のハート数と、この端末でハート済みの id を返す。
 * API の上限（30件/リクエスト）を超える分は自動でチャンク分割してマージする。
 */
export async function fetchReactionCounts(contentIds: string[]): Promise<ReactionCountsResult> {
  const uniqueIds = Array.from(new Set(contentIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { counts: {}, reactedIds: [] };
  }

  const parts = await Promise.all(
    chunkArray(uniqueIds, REACTION_COUNTS_MAX_IDS).map(async (chunk) => {
      const params = new URLSearchParams({ ids: chunk.join(",") });
      const res = await fetch(`/api/reactions/counts?${params.toString()}`);
      if (!res.ok) throw new Error("リアクションの取得に失敗しました");
      return (await res.json()) as { counts: Record<string, number> };
    })
  );
  return { counts: mergeReactionCounts(parts), reactedIds: uniqueIds.filter(hasReacted) };
}
