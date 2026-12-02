"use client";
import { useEffect, useState } from "react";
import { Card } from "./fieldFormParts";

/** 現場登録の自由記述メモ。地図には反映しない。店舗の位置の記録とは別に保存する。 */
export function FieldMemoCard({ shopId }: { shopId: string }) {
  const [memo, setMemo] = useState("");
  const [saved, setSaved] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void fetch(`/api/admin/shops/${shopId}/field-memo`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("メモを取得できませんでした");
        const data = (await res.json()) as { memo?: string | null };
        const text = typeof data.memo === "string" ? data.memo : "";
        if (active) { setMemo(text); setSaved(text); setLoaded(true); }
      })
      .catch(() => { if (active) setMessage("メモを取得できませんでした"); });
    return () => { active = false; };
  }, [shopId]);

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(`/api/admin/shops/${shopId}/field-memo`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memo }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; memo?: string };
      if (!res.ok) throw new Error(data.error ?? "メモを保存できませんでした");
      setSaved(data.memo ?? "");
      setMemo(data.memo ?? "");
      setMessage("メモを保存しました");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "メモを保存できませんでした");
    } finally {
      setBusy(false);
    }
  };

  const dirty = memo.trim() !== saved;
  return (
    <Card title="現場のメモ" hint="現地で聞いたことを自由に書き留めます。地図には反映されません。">
      <textarea
        aria-label="現場のメモ"
        value={memo}
        disabled={!loaded || busy}
        onChange={(e) => setMemo(e.target.value)}
        rows={4}
        maxLength={2000}
        className="w-full rounded-card border border-line bg-nicchyo-base p-2 text-sm text-nicchyo-ink"
        placeholder="例: 駐車場側の角。雨の日は休みが多い など"
      />
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={!loaded || busy || !dirty}
          className="rounded-card bg-nicchyo-primary px-4 py-2 text-sm font-bold text-nicchyo-ink disabled:opacity-50">
          {busy ? "保存中…" : "メモを保存"}
        </button>
        {message && <p role="status" className="text-sm text-nicchyo-ink/70">{message}</p>}
      </div>
    </Card>
  );
}
