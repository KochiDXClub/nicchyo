"use client";

import { useState } from "react";
import { Button, Surface } from "@/components/ui";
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
    <Surface as="section" className="mb-6 space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">店舗データの取得時間</h2>
        <Button type="button" variant="secondary" disabled={busy} onClick={measure}>
          {busy ? "計測中…" : "取得時間を計測"}
        </Button>
      </div>
      <p>公開地図の基本データをキャッシュを使わずに1回取得します。通信を含むサーバー側の時間です。結果は保存されません。</p>
      {error && <p role="alert">{error}</p>}
      {report && <>
        <p role="status" className="text-base font-semibold tabular-nums">
          全体 {report.durationMs.toFixed(1)} ms ・ 問い合わせ {report.tables.reduce((sum, row) => sum + row.pages, 0)} 回
        </p>
        {report.tables.some((row) => row.status !== "ok") &&
          <p role="alert" className="text-amber-800">一部の取得が未完了です。行数は途中までの値です。</p>}
        <ol className="space-y-3">
          {report.tables.map((row) => (
            <li key={row.label}>
              <div className="flex flex-wrap justify-between gap-x-3">
                <div><strong>{names[row.label]}</strong> <span className="text-xs">{row.label}</span></div>
                <div className="tabular-nums">
                  {row.status !== "ok" && <strong>{row.status === "failed" ? "取得失敗" : "上限で打ち切り"}　</strong>}
                  {row.rows} 行 ・ {row.pages} 回 ・ <strong>{row.durationMs.toFixed(1)} ms</strong>
                </div>
              </div>
              <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-nicchyo-base">
                <div className="h-full bg-nicchyo-primary" style={{ width: `${report.durationMs > 0 ? 100 * row.durationMs / report.durationMs : 0}%` }} />
              </div>
            </li>
          ))}
        </ol>
        <p>棒は全体時間に対する各表の取得時間です。並列で取得するため、合計は全体時間と一致しません。問い合わせは空の最終ページも含めて数えます。</p>
      </>}
    </Surface>
  );
}
