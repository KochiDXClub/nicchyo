"use client";
import { useEffect, useState } from "react";
import { Surface } from "@/components/ui";

/** 現場登録のメモを店舗管理で閲覧する（読み取りのみ。編集は現場登録の画面で行う） */
export function ShopFieldMemoSection({ vendorId }: { vendorId: string }) {
  const [memo, setMemo] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    // 店舗が変わったとき、前の店舗のメモ・エラーを残さない
    setMemo(null);
    setError("");
    void fetch(`/api/admin/shops/${vendorId}/field-memo`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("メモを取得できませんでした");
        const data = (await res.json()) as { memo?: string | null };
        if (active) setMemo(typeof data.memo === "string" ? data.memo : "");
      })
      .catch(() => { if (active) setError("メモを取得できませんでした"); });
    return () => { active = false; };
  }, [vendorId]);

  return (
    <Surface as="section" padding="sm">
      <h2 className="mb-1 text-sm font-semibold text-nicchyo-ink/70">現場のメモ（閲覧のみ）</h2>
      {error && <p className="text-sm text-nicchyo-ink/70">{error}</p>}
      {!error && memo === null && <p className="text-sm text-nicchyo-ink/50">読み込み中…</p>}
      {!error && memo !== null && (memo ? (
        <p className="whitespace-pre-wrap break-words text-sm text-nicchyo-ink">{memo}</p>
      ) : (
        <p className="text-sm text-nicchyo-ink/50">メモはありません</p>
      ))}
    </Surface>
  );
}
