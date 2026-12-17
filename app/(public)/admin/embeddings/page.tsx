"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  AdminButton,
  AdminList,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  EmptyState,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { showToast } from "@/lib/admin/toast";
import type { EmbeddingSyncHistory, EmbeddingSyncRunRow } from "@/types/database.extensions";

type Target = EmbeddingSyncRunRow["target"];

const targets = {
  vendors: { label: "店舗データ", detail: "掲載を許可された店舗の情報を、にちよさんの検索に反映します。" },
  knowledge: { label: "案内知識", detail: "公開済みの案内データをもとに、にちよさんが検索する案内知識を更新します。" },
} satisfies Record<Target, { label: string; detail: string }>;

const statuses = {
  running: { label: "実行中", variant: "info" },
  succeeded: { label: "完了", variant: "good" },
  failed: { label: "失敗", variant: "critical" },
  interrupted: { label: "完了を確認できず", variant: "warning" },
} as const;

const sources = { manual: "手動", scheduled: "定期", script: "スクリプト" } satisfies Record<EmbeddingSyncRunRow["source"], string>;

const dateTime = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Tokyo",
});

export default function EmbeddingsPage() {
  const [history, setHistory] = useState<EmbeddingSyncHistory | null>(null);
  const runs = history?.runs;
  const [historyError, setHistoryError] = useState(false);
  const [pending, setPending] = useState<Target | null>(null);
  const historyRequest = useRef<AbortController | null>(null);

  const refreshHistory = useCallback(async () => {
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    try {
      const response = await fetch("/api/admin/embedding-runs", { signal: controller.signal });
      if (!response.ok) throw new Error("Could not load runs");
      const data: EmbeddingSyncHistory = await response.json();
      if (controller.signal.aborted) return;
      setHistory(data);
      setHistoryError(false);
    } catch {
      if (!controller.signal.aborted) setHistoryError(true);
    } finally {
      if (historyRequest.current === controller) historyRequest.current = null;
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
    return () => historyRequest.current?.abort();
  }, [refreshHistory]);

  const hasRunning = runs?.some((run) => run.status === "running") ?? false;
  useEffect(() => {
    if (!pending && !hasRunning) return;
    const timer = window.setInterval(() => {
      if (!historyRequest.current) void refreshHistory();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [pending, hasRunning, refreshHistory]);

  async function updateEmbeddings(target: Target) {
    setPending(target);
    try {
      const response = await fetch("/api/admin/sync-embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      if (response.status === 409) {
        showToast.error("この対象はすでに更新中です。実行履歴をご確認ください。");
        return;
      }
      if (!response.ok) throw new Error("Could not update embeddings");
      const result: { processed: number; version: number } = await response.json();
      showToast.success(`${targets[target].label}の第${result.version}版を反映しました（${result.processed}件）`);
    } catch {
      showToast.error("更新の完了を確認できませんでした。実行履歴をご確認ください。");
    } finally {
      setPending(null);
      void refreshHistory();
    }
  }

  return (
    <AdminPage title="埋め込み管理">
      <div className="grid gap-4 sm:grid-cols-2">
        {(["vendors", "knowledge"] as const).map((target) => {
          const running = runs?.some((run) => run.target === target && run.status === "running");
          const isUpdating = pending === target || running === true;
          return (
            <AdminPanel
              key={target}
              as="section"
              // 説明の長さが違っても、更新ボタンの段を2枚でそろえる
              className="flex flex-col [&>*:last-child]:mt-auto"
              title={targets[target].label}
              actions={history ? <Badge variant="info">使用中 · 第{history[target]}版</Badge> : undefined}
              footer={
                <AdminButton
                  variant={target === "vendors" ? "primary" : "secondary"}
                  loading={isUpdating}
                  loadingText="更新中"
                  disabled={pending !== null && pending !== target}
                  onClick={() => void updateEmbeddings(target)}
                >
                  {targets[target].label}を更新
                </AdminButton>
              }
            >
              <p className="text-sm text-nicchyo-ink/70">{targets[target].detail}</p>
            </AdminPanel>
          );
        })}
      </div>

      <AdminSection
        title="実行履歴"
        description="直近30件 · 日本時間"
        actions={
          <AdminButton
            variant="ghost"
            size="sm"
            icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void refreshHistory()}
          >
            履歴を再読み込み
          </AdminButton>
        }
      >
        {historyError && (
          <AdminNotice tone="critical" announce="assertive">
            実行履歴を取得できませんでした。再読み込みしてください。
          </AdminNotice>
        )}
        {history === null && !historyError && (
          <AdminPanel padding="none">
            <AdminLoadingState />
          </AdminPanel>
        )}
        {!historyError && runs?.length === 0 && (
          <AdminPanel padding="none">
            <EmptyState title="実行履歴はまだありません" />
          </AdminPanel>
        )}
        {runs && runs.length > 0 && (
          <AdminPanel padding="none">
            <AdminList label="実行履歴">
              {runs.map((run) => (
                <li key={run.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-2 sm:items-center">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold text-nicchyo-ink">{targets[run.target].label}</span>
                    <Badge variant={statuses[run.status].variant}>{statuses[run.status].label}</Badge>
                    <span className="text-nicchyo-ink/70">{sources[run.source]}</span>
                    {run.version_number !== null && <span className="text-nicchyo-ink/70">第{run.version_number}版</span>}
                    {run.processed_count !== null && (
                      <span className="text-nicchyo-ink/70">
                        {run.processed_count.toLocaleString("ja-JP")}件{run.status === "succeeded" ? "反映" : "生成済み（反映なし）"}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-nicchyo-ink/70 sm:text-right">
                    <div>開始 <time dateTime={run.started_at}>{dateTime.format(new Date(run.started_at))}</time></div>
                    {run.finished_at && <div>終了 <time dateTime={run.finished_at}>{dateTime.format(new Date(run.finished_at))}</time></div>}
                  </div>
                </li>
              ))}
            </AdminList>
          </AdminPanel>
        )}
      </AdminSection>
    </AdminPage>
  );
}
