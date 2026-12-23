"use client";

import { useState } from "react";
import { AdminButton, AdminNotice, AdminPanel } from "@/components/admin";
import type { ShopReadReport } from "@/app/api/admin/map-perf/shop-reads/route";

const names: Record<string, string> = {
  vendors: "店舗",
  vendor_owner_profiles: "公開プロフィール",
  categories: "カテゴリー",
  products: "商品",
  market_locations: "出店位置",
  market_areas: "エリア",
  location_assignments: "配置履歴",
};

export function ShopReadPanel() {
  const [report, setReport] = useState<ShopReadReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function measure() {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const res = await fetch("/api/admin/map-perf/shop-reads", { method: "POST" });
      if (!res.ok) {
        setError(res.status === 429 ? "計測回数の上限です。時間をおいて再度お試しください。" : "店舗データを計測できませんでした。");
        return;
      }
      setReport(await res.json());
    } catch {
      setError("計測に失敗しました。通信状態を確認してください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminPanel
      as="section"
      title="店舗データの取得時間"
      description="公開地図の基本データをキャッシュを使わずに1回取得します。通信を含むサーバー側の時間です。結果は保存されません。"
      actions={
        <AdminButton loading={busy} loadingText="計測中…" onClick={measure}>
          取得時間を計測
        </AdminButton>
      }
    >
      <div className="space-y-3 text-sm">
        {error && (
          <AdminNotice tone="critical" announce="assertive">
            {error}
          </AdminNotice>
        )}
        {!report && !error && !busy && <p className="text-nicchyo-ink/70">まだ計測していません。</p>}
        {report && <>
          <p role="status" className="text-base font-semibold tabular-nums">
            全体 {report.durationMs.toFixed(1)} ms ・ 問い合わせ {report.tables.reduce((sum, row) => sum + row.pages, 0)} 回
          </p>
          {report.tables.some((row) => row.status !== "ok") &&
            <AdminNotice tone="warning" announce="assertive">一部の取得が未完了です。行数は途中までの値です。</AdminNotice>}
          <ol className="space-y-3">
            {report.tables.map((row) => (
              <li key={row.label}>
                <div className="flex flex-wrap justify-between gap-x-3">
                  <div><strong>{names[row.label]}</strong> <span className="text-xs text-nicchyo-ink/70">{row.label}</span></div>
                  <div className="tabular-nums">
                    {row.status !== "ok" && (
                      <strong className={row.status === "failed" ? "text-status-critical-fg" : "text-status-warning-fg"}>
                        {row.status === "failed" ? "取得失敗" : "上限で打ち切り"}　
                      </strong>
                    )}
                    {row.rows} 行 ・ {row.pages} 回 ・ <strong>{row.durationMs.toFixed(1)} ms</strong>
                  </div>
                </div>
                <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-nicchyo-ink/[0.06]">
                  <div className="h-full bg-nicchyo-ink" style={{ width: `${report.durationMs > 0 ? 100 * row.durationMs / report.durationMs : 0}%` }} />
                </div>
              </li>
            ))}
          </ol>
          <p className="text-xs text-nicchyo-ink/70">棒は全体時間に対する各表の取得時間です。並列で取得するため、合計は全体時間と一致しません。問い合わせは空の最終ページも含めて数えます。</p>
        </>}
      </div>
    </AdminPanel>
  );
}
