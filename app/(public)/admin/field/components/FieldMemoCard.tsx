"use client";
import { useEffect, useState } from "react";
import { AdminActions, AdminButton, AdminNotice, AdminTextarea } from "@/components/admin";
import { FieldCard } from "./fieldFormParts";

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
    <FieldCard title="現場のメモ" hint="現地で聞いたことを自由に書き留めます。地図には反映されません。">
      <AdminTextarea
        aria-label="現場のメモ"
        value={memo}
        disabled={!loaded || busy}
        onChange={(e) => setMemo(e.target.value)}
        rows={4}
        maxLength={2000}
        placeholder="例: 駐車場側の角。雨の日は休みが多い など"
      />
      <AdminActions align="start">
        <AdminButton variant="primary" onClick={() => void save()} loading={busy} loadingText="保存中…" disabled={!loaded || !dirty}>
          メモを保存
        </AdminButton>
      </AdminActions>
      {message && (
        <AdminNotice
          tone={message === "メモを保存しました" ? "success" : "critical"}
          announce={message === "メモを保存しました" ? "polite" : "assertive"}
        >
          {message}
        </AdminNotice>
      )}
    </FieldCard>
  );
}
