"use client";

export const dynamic = "force-dynamic";

import { Modal } from "@/components/overlay/Modal";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  AdminActions,
  AdminButton,
  AdminField,
  AdminLoadingState,
  AdminPage,
  AdminPanel,
  AdminSelect,
  AdminTextarea,
  AdminToolbar,
  EmptyState,
} from "@/components/admin";
import { InboxTabs } from "@/components/admin/InboxTabs";
import { Badge, type BadgeProps } from "@/components/ui";
import { notifyInboxChanged } from "@/lib/hooks/useAdminInboxCounts";
import { showToast } from "@/lib/admin/toast";
import type { Report, ReportStatus } from "@/app/api/admin/reports/route";

const STATUS_LABELS: Record<ReportStatus, string> = {
  open: "未対応",
  in_review: "確認中",
  resolved: "解決済み",
  dismissed: "却下",
};

/** 状態の札の色（docs/ADMIN_UI.md：良否の3段＋中立） */
const STATUS_BADGE: Record<ReportStatus, BadgeProps["variant"]> = {
  open: "critical",
  in_review: "warning",
  resolved: "good",
  dismissed: "neutral",
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  vendor: "出店者",
  content: "投稿コンテンツ",
  kotodute: "ことづて",
};

export default function AdminReportsPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();

  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ReportStatus | "all">("open");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isModerator) {
      router.push("/");
    }
  }, [isLoading, permissions.isModerator, router]);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (typeFilter !== "all") params.set("target_type", typeFilter);
      const res = await fetch(`/api/admin/reports?${params.toString()}`);
      if (!res.ok) throw new Error("failed");
      const data = await res.json() as { reports: Report[] };
      setReports(data.reports);
    } catch {
      showToast.error("通報データの取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    if (!permissions.isModerator) return;
    void fetchReports();
  }, [fetchReports, permissions.isModerator]);

  const handleStatusChange = async (report: Report, newStatus: ReportStatus) => {
    setUpdating(true);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: report.id,
          status: newStatus,
          resolution_notes: resolutionNotes || undefined,
        }),
      });
      if (!res.ok) throw new Error("failed");
      showToast.success(`ステータスを「${STATUS_LABELS[newStatus]}」に変更しました`);
      setSelectedReport(null);
      setResolutionNotes("");
      void fetchReports();
      notifyInboxChanged();
    } catch {
      showToast.error("ステータス更新に失敗しました");
    } finally {
      setUpdating(false);
    }
  };

  const targetLink = (report: Report): string | null => {
    if (report.target_type === "vendor") return `/shops/${report.target_id}`;
    return null;
  };

  return (
    <AdminPage title="通報" tabs={<InboxTabs />}>
      <AdminToolbar>
        <AdminField label="状態" className="w-full sm:w-48">
          <AdminSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ReportStatus | "all")}
          >
            <option value="all">すべての状態</option>
            {(Object.entries(STATUS_LABELS) as [ReportStatus, string][]).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="対象" className="w-full sm:w-48">
          <AdminSelect value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">すべての対象</option>
            {Object.entries(TARGET_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </AdminSelect>
        </AdminField>
      </AdminToolbar>

      {loading ? (
        <AdminLoadingState />
      ) : reports.length === 0 ? (
        <EmptyState title="該当する通報はありません" />
      ) : (
        <ul className="space-y-3" aria-label="通報の一覧">
          {reports.map((report) => {
            const link = targetLink(report);
            const isOpen = report.status === "open" || report.status === "in_review";
            return (
              <AdminPanel
                key={report.id}
                as="li"
                footer={
                  isOpen ? (
                    <>
                      <AdminButton
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleStatusChange(report, "dismissed")}
                        disabled={updating}
                      >
                        却下する
                      </AdminButton>
                      {report.status === "open" && (
                        <AdminButton
                          size="sm"
                          onClick={() => void handleStatusChange(report, "in_review")}
                          disabled={updating}
                        >
                          確認中にする
                        </AdminButton>
                      )}
                      <AdminButton
                        size="sm"
                        variant="secondary"
                        onClick={() => { setSelectedReport(report); setResolutionNotes(""); }}
                      >
                        解決済みにする
                      </AdminButton>
                    </>
                  ) : undefined
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_BADGE[report.status]}>{STATUS_LABELS[report.status]}</Badge>
                  <Badge>{TARGET_TYPE_LABELS[report.target_type] ?? report.target_type}</Badge>
                  <span className="text-xs font-semibold text-nicchyo-ink">{report.reason}</span>
                </div>

                <p className="mt-2 text-sm font-medium">
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-nicchyo-ink underline decoration-nicchyo-ink/30 underline-offset-2 hover:decoration-nicchyo-ink"
                    >
                      {report.target_name ?? report.target_id}
                      <span className="sr-only">（新しいタブで開く）</span>
                    </a>
                  ) : (
                    <span className="text-nicchyo-ink">{report.target_name ?? report.target_id}</span>
                  )}
                </p>

                {report.details && <p className="mt-1.5 text-sm text-nicchyo-ink/70">{report.details}</p>}

                <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-nicchyo-ink/70">
                  <span>{new Date(report.created_at).toLocaleString("ja-JP")}</span>
                  {report.reporter_email && <span>通報者: {report.reporter_email}</span>}
                </div>

                {report.resolution_notes && (
                  <p className="mt-3 rounded-btn bg-nicchyo-ink/[0.04] px-3 py-2 text-xs text-nicchyo-ink/70">
                    対応メモ: {report.resolution_notes}
                  </p>
                )}
              </AdminPanel>
            );
          })}
        </ul>
      )}

      {/* 解決メモのダイアログ */}
      {selectedReport && (
        <Modal open compact title="解決済みにする" onClose={() => !updating && setSelectedReport(null)}>
          <h2 className="text-lg font-bold text-nicchyo-ink">解決済みにする</h2>
          <p className="mt-1 text-xs text-nicchyo-ink/70">
            「{selectedReport.target_name ?? selectedReport.target_id}」の通報を解決済みとしてマークします。
          </p>
          <AdminField label="対応内容のメモ（任意）" className="mt-4">
            <AdminTextarea
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              rows={3}
              maxLength={500}
            />
          </AdminField>
          <AdminActions className="mt-5">
            <AdminButton onClick={() => setSelectedReport(null)} disabled={updating}>
              キャンセル
            </AdminButton>
            <AdminButton
              variant="primary"
              onClick={() => void handleStatusChange(selectedReport, "resolved")}
              loading={updating}
              loadingText="処理中…"
            >
              解決済みにする
            </AdminButton>
          </AdminActions>
        </Modal>
      )}
    </AdminPage>
  );
}
