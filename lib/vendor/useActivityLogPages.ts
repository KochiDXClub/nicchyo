"use client";

import { useCallback, useEffect, useState } from "react";
import type { ActivityLogPageCursor } from "./activityLogCursor";

type Page<T> = { logs: T[]; hasMore: boolean };

/**
 * 操作ログを新しい順に読み、「もっと見る」で前のページの最後の行から続きを足す。
 * 出店者側（ActivityLogSection）と運営側（ShopActivityModal）で使う。
 * fetchPage が変わったら（運営側で別の店舗を開いたら）読み直す。null のあいだは何も読まない。
 * fetchPage は描き直しのたびに作り直さないこと（useCallback など）。
 */
export function useActivityLogPages<T extends { createdAt: string; id: number }>(
  fetchPage: ((last?: ActivityLogPageCursor) => Promise<Page<T>>) | null,
) {
  const [logs, setLogs] = useState<T[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (last?: ActivityLogPageCursor) => {
      if (!fetchPage) return;
      try {
        const page = await fetchPage(last);
        setLogs((prev) => (last && prev ? [...prev, ...page.logs] : page.logs));
        setHasMore(page.hasMore);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "操作ログを読み込めませんでした");
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    setLogs(null);
    setHasMore(false);
    setError(null);
    void load();
  }, [load]);

  const loadMore = async () => {
    const last = logs?.[logs.length - 1];
    if (!last) return;
    setLoadingMore(true);
    await load({ createdAt: last.createdAt, id: last.id });
    setLoadingMore(false);
  };

  return { logs, hasMore, error, loadingMore, loadMore };
}
