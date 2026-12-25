"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { AdminButton, AdminField, AdminPanel, AdminSelect } from "@/components/admin";

type ExportType = "page_analytics" | "shop_views" | "search_logs" | "consult_logs" | "guide_events";

const EXPORT_OPTIONS: { value: ExportType; label: string }[] = [
  { value: "page_analytics", label: "ページアクセス" },
  { value: "shop_views", label: "店舗閲覧" },
  { value: "search_logs", label: "検索ログ" },
  { value: "consult_logs", label: "AI相談ログ" },
  { value: "guide_events", label: "おでかけサポート" },
];

const DAYS_OPTIONS = [
  { value: 7, label: "7日" },
  { value: 30, label: "30日" },
  { value: 90, label: "90日" },
  { value: 365, label: "1年" },
];

export default function AnalyticsExportButton() {
  const [exportType, setExportType] = useState<ExportType>("page_analytics");
  const [mode, setMode] = useState<"summary" | "raw">("summary");
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(false);

  const handleExport = async () => {
    setLoading(true);
    try {
      const url = `/api/admin/analytics/export?type=${exportType}&mode=${mode}&days=${days}`;
      const res = await fetch(url);
      if (!res.ok) { const data = await res.json().catch(() => null); throw new Error(data?.error ?? "エクスポート失敗"); }
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? `analytics_export.csv`;

      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (error) {
      alert(error instanceof Error ? error.message : "エクスポートに失敗しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AdminPanel
      as="section"
      title="CSV の書き出し"
      description="集計の元になるデータを、種類・形式・期間を選んで CSV でダウンロードします。"
      footer={
        <AdminButton
          onClick={() => void handleExport()}
          loading={loading}
          loadingText="出力中..."
          icon={<Download className="h-4 w-4" aria-hidden="true" />}
        >
          CSV ダウンロード
        </AdminButton>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <AdminField label="データの種類">
          <AdminSelect value={exportType} onChange={(e) => setExportType(e.target.value as ExportType)}>
            {EXPORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="出力形式">
          <AdminSelect value={mode} onChange={(e) => setMode(e.target.value as "summary" | "raw")}>
            <option value="summary">日別集計</option><option value="raw">生データ（個人情報を含む場合があります）</option>
          </AdminSelect>
        </AdminField>
        <AdminField label="期間">
          <AdminSelect value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {DAYS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>直近{o.label}</option>
            ))}
          </AdminSelect>
        </AdminField>
      </div>
    </AdminPanel>
  );
}
