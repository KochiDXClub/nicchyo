"use client";
import { useEffect, useState } from "react";
import { Surface } from "@/components/ui";

type MarkerView = { markerId: string | null; markerNumber: number | null; markerCode: string | null; district: string | null; recorded: boolean };

/**
 * 店舗の出店位置（マーカー）の紐づけを表示する（読み取りのみ）。
 * 店番（お店の番号）とは別で、出店位置の番号（三桁）だけを示す。編集は現場登録の画面で行う。
 */
export function ShopMarkerSection({ vendorId }: { vendorId: string }) {
  const [view, setView] = useState<MarkerView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch(`/api/admin/shops/${vendorId}/location`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("紐づけを取得できませんでした");
        const data = (await res.json()) as { current?: { markerId?: string | null; markerNumber?: number | null; markerCode?: string | null; district?: string | null; recorded?: boolean } | null };
        if (!active) return;
        const current = data.current;
        setView({
          markerId: current?.markerId ?? null,
          markerNumber: current?.markerNumber ?? null,
          markerCode: current?.markerCode ?? null,
          district: current?.district ?? null,
          recorded: !!current?.recorded,
        });
      })
      .catch(() => { if (active) setError("紐づけを取得できませんでした"); });
    return () => { active = false; };
  }, [vendorId]);

  return (
    <Surface as="section" padding="sm">
      <h2 className="mb-1 text-sm font-semibold text-nicchyo-ink/70">出店位置（マーカー）</h2>
      {error && <p className="text-sm text-nicchyo-ink/70">{error}</p>}
      {!error && view === null && <p className="text-sm text-nicchyo-ink/50">読み込み中…</p>}
      {!error && view !== null && (view.markerId ? (
        <p className="text-sm text-nicchyo-ink">出店位置 {view.markerCode ?? view.markerNumber ?? "（番号なし）"}{view.district ? `（${view.district}）` : ""} に紐づいています。</p>
      ) : (
        <p className="text-sm text-nicchyo-ink/50">{view.recorded ? "出店位置に紐づいていません。" : "出店位置は未登録です。"}</p>
      ))}
      <p className="mt-1 text-xs text-nicchyo-ink/50">紐づけの変更は、現場登録の画面で行います。</p>
    </Surface>
  );
}
