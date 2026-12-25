"use client";

import { Modal } from "@/components/overlay/Modal";
import { useState } from "react";
import { showToast } from "@/lib/admin/toast";

const REASONS = [
  "誤った情報",
  "不適切なコンテンツ",
  "スパム・宣伝",
  "著作権侵害",
  "その他",
] as const;

type Reason = typeof REASONS[number];

interface Props {
  shopCode: string;
  shopName: string;
}

export default function ReportButton({ shopCode, shopName }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | "">("");
  const [details, setDetails] = useState("");
  // honeypot: 人間には見えない欄。ボットが埋めたら API 側で破棄する
  const [website, setWebsite] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const closeReport = () => {
    if (loading) return;
    setOpen(false);
    if (done) {
      setDone(false);
      setReason("");
      setDetails("");
    }
  };

  const handleSubmit = async () => {
    if (!reason) return;
    setLoading(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_type: "vendor",
          target_id: shopCode,
          target_name: shopName,
          reason,
          details,
          website,
        }),
      });
      if (!res.ok) {
        // 本文が JSON でない（プロキシのエラーページなど）ときも、既定の文言を出す
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "通報の送信に失敗しました");
      }
      setDone(true);
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "通報の送信に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex min-h-tap items-center px-2 text-sm font-semibold text-nicchyo-ink/70 underline underline-offset-4"
      >
        この情報を通報する
      </button>

      {open && (
        <Modal open compact title={done ? "通報を受け付けました" : "情報を通報する"} onClose={closeReport}>
          {done ? (
            <div className="text-center">
              <p className="text-2xl">✅</p>
              <p className="mt-2 font-semibold text-slate-800">通報を受け付けました</p>
              <p className="mt-1 text-sm text-slate-500">内容を確認し、適切に対応いたします。</p>
              <button
                type="button"
                onClick={closeReport}
                className="mt-4 w-full rounded-xl bg-slate-100 py-2 text-sm font-medium text-slate-700"
              >
                閉じる
              </button>
            </div>
          ) : (
            <>
              <h2 className="font-bold text-slate-900">情報を通報する</h2>
              <p className="mt-1 text-xs text-slate-500">
                「{shopName}」に関する問題を報告してください。
              </p>

              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />

              <div className="mt-4 space-y-2">
                {REASONS.map((r) => (
                  <label key={r} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="reason"
                      value={r}
                      checked={reason === r}
                      onChange={() => setReason(r)}
                      className="accent-amber-600"
                    />
                    <span className="text-sm text-slate-700">{r}</span>
                  </label>
                ))}
              </div>

              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="詳細（任意）"
                maxLength={500}
                rows={3}
                className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-amber-400 focus:outline-none"
              />

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={!reason || loading}
                  className="min-h-tap flex-1 rounded-xl bg-red-600 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {loading ? "送信中..." : "通報する"}
                </button>
                <button
                  type="button"
                  onClick={closeReport}
                  disabled={loading}
                  className="min-h-tap flex-1 rounded-xl bg-slate-100 py-2 text-sm font-medium text-slate-700"
                >
                  キャンセル
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
