"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui";
import { formatEventDate, toIsoDate } from "@/lib/market/calendar";
import StoryViewer from "../StoryViewer";
import type { StoryItem } from "../types";

type Result = { stories: StoryItem[]; total: number; nextOffset: number | null };

async function fetchPosts(query: string, offset: number, signal?: AbortSignal): Promise<Result> {
  const res = await fetch(`/api/stories?${query}&offset=${offset}`, { signal });
  if (!res.ok) throw new Error("投稿を取得できませんでした");
  return res.json();
}

export default function OccurrencePosts({ query, openContent = false }: { query: string; openContent?: boolean }) {
  const [posts, setPosts] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const busyRef = useRef(false);
  const extraRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchPosts(query, 0, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setPosts(result);
      if (openContent && result.stories.length) setViewer(0);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => {
      controller.abort();
      extraRequest.current?.abort();
    };
  }, [query, openContent]);

  const loadMore = async () => {
    if (busyRef.current) return;
    const offset = posts?.nextOffset ?? 0;
    const controller = new AbortController();
    extraRequest.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await fetchPosts(query, offset, controller.signal);
      if (controller.signal.aborted) return;
      setPosts((previous) => {
        const existing = previous?.stories ?? [];
        const seen = new Set(existing.map((story) => story.id));
        return { ...result, stories: [...existing, ...result.stories.filter(({ id }) => !seen.has(id))] };
      });
      if (openContent && !offset && result.stories.length) setViewer(0);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      busyRef.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <section aria-labelledby="story-posts" aria-busy={busy}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="story-posts" className="font-bold">出店者の投稿</h2>
        {posts && <span className="shrink-0 text-sm tabular-nums">{posts.total}件</span>}
      </div>
      {!posts && !error && <p role="status" className="text-sm">投稿を読み込み中…</p>}
      {posts?.stories.length === 0 && <p className="rounded-card border border-line-warm px-3 py-2.5 text-sm">公開中の投稿はありません。</p>}
      {posts && posts.stories.length > 0 && (
        <ul className="grid gap-2">
          {posts.stories.map((story, index) => (
            <li key={story.id}>
              <button type="button" onClick={() => setViewer(index)}
                className="flex w-full items-center justify-between gap-3 rounded-card border border-line bg-white p-3 text-left focus-visible:ring-2 focus-visible:ring-leaf-deep">
                <span className="min-w-0 flex-1 text-sm">
                  <strong className="block break-words">{story.vendor?.shop_name ?? "出店者"}</strong>
                  <span className="mt-1 line-clamp-2 break-words">{story.body || "写真の投稿"}</span>
                  <span className="mt-1 block text-xs text-nicchyo-ink/70">{formatEventDate(toIsoDate(new Date(story.created_at)))} 投稿</span>
                </span>
                <Image src={story.image_url} alt="" width={80} height={64} unoptimized
                  className="h-16 w-20 shrink-0 rounded-btn object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm">投稿を取得できませんでした。</p>}
      {(error || (posts && posts.nextOffset !== null)) && (
        <Button type="button" className="mt-3 w-full" disabled={busy} onClick={loadMore}>
          {busy ? "読み込み中…" : error ? "もう一度読み込む" : `残り${Math.max(0, (posts?.total ?? 0) - (posts?.nextOffset ?? 0))}件を見る`}
        </Button>
      )}
      <AnimatePresence>
        {posts && viewer !== null && <StoryViewer stories={posts.stories} initialIndex={viewer} onClose={() => setViewer(null)} />}
      </AnimatePresence>
    </section>
  );
}
