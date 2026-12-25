"use client";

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
import type { Inquiry, InquiryStatus } from "@/app/api/admin/inquiries/route";

const STATUS_LABELS: Record<InquiryStatus, string> = {
  open: "未対応",
  in_progress: "対応中",
  resolved: "解決済み",
  closed: "クローズ",
};

/** 状態の札の色（docs/ADMIN_UI.md：良否の3段＋中立） */
const STATUS_BADGE: Record<InquiryStatus, BadgeProps["variant"]> = {
  open: "critical",
  in_progress: "warning",
  resolved: "good",
  closed: "neutral",
};

const CATEGORY_LABELS: Record<string, string> = {
  question: "ご質問",
  feedback: "ご意見",
  bug: "不具合・トラブル",
  other: "その他",
};

export default function AdminInquiriesPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();

  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<InquiryStatus | "all">("open");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedInquiry, setSelectedInquiry] = useState<Inquiry | null>(null);
  const [replyNotes, setReplyNotes] = useState("");
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.canModerateContent) {
      router.push("/");
    }
  }, [isLoading, permissions.canModerateContent, router]);

  const fetchInquiries = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      const res = await fetch(`/api/admin/inquiries?${params.toString()}`);
      if (!res.ok) throw new Error("failed");
      const data = await res.json() as { inquiries: Inquiry[] };
      setInquiries(data.inquiries);
    } catch {
      showToast.error("問い合わせデータの取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    if (!permissions.canModerateContent) return;
    void fetchInquiries();
  }, [fetchInquiries, permissions.canModerateContent]);

  const handleStatusChange = async (inquiry: Inquiry, newStatus: InquiryStatus) => {
    setUpdating(true);
    try {
      const res = await fetch("/api/admin/inquiries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: inquiry.id,
          status: newStatus,
          reply_notes: replyNotes || undefined,
        }),
      });
      if (!res.ok) throw new Error("failed");
      showToast.success(`ステータスを「${STATUS_LABELS[newStatus]}」に変更しました`);
      setSelectedInquiry(null);
      setReplyNotes("");
      void fetchInquiries();
      notifyInboxChanged();
    } catch {
      showToast.error("ステータス更新に失敗しました");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <AdminPage title="問い合わせ" tabs={<InboxTabs />}>
      <AdminToolbar>
        <AdminField label="状態" className="w-full sm:w-48">
          <AdminSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as InquiryStatus | "all")}
          >
            <option value="all">すべての状態</option>
            {(Object.entries(STATUS_LABELS) as [InquiryStatus, string][]).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="カテゴリ" className="w-full sm:w-48">
          <AdminSelect value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">すべてのカテゴリ</option>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </AdminSelect>
        </AdminField>
      </AdminToolbar>

      {loading ? (
        <AdminLoadingState />
      ) : inquiries.length === 0 ? (
        <EmptyState title="該当する問い合わせはありません" />
      ) : (
        <ul className="space-y-3" aria-label="問い合わせの一覧">
          {inquiries.map((inquiry) => {
            const isOpen = inquiry.status === "open" || inquiry.status === "in_progress";
            return (
              <AdminPanel
                key={inquiry.id}
                as="li"
                footer={
                  isOpen ? (
                    <>
                      <AdminButton
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleStatusChange(inquiry, "closed")}
                        disabled={updating}
                      >
                        クローズ
                      </AdminButton>
                      {inquiry.status === "open" && (
                        <AdminButton
                          size="sm"
                          onClick={() => void handleStatusChange(inquiry, "in_progress")}
                          disabled={updating}
                        >
                          対応中にする
                        </AdminButton>
                      )}
                      <AdminButton
                        size="sm"
                        variant="secondary"
                        onClick={() => { setSelectedInquiry(inquiry); setReplyNotes(inquiry.reply_notes ?? ""); }}
                      >
                        解決済みにする
                      </AdminButton>
                    </>
                  ) : undefined
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_BADGE[inquiry.status]}>{STATUS_LABELS[inquiry.status]}</Badge>
                  <Badge>{CATEGORY_LABELS[inquiry.category] ?? inquiry.category}</Badge>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-medium text-nicchyo-ink">
                    {inquiry.name ?? "匿名"}
                  </span>
                  <a
                    href={`mailto:${inquiry.email}`}
                    className="text-xs text-nicchyo-ink/70 underline decoration-nicchyo-ink/30 underline-offset-2 hover:text-nicchyo-ink hover:decoration-nicchyo-ink"
                  >
                    {inquiry.email}
                  </a>
                </div>

                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-nicchyo-ink">
                  {inquiry.message}
                </p>

                {inquiry.reply_notes && (
                  <p className="mt-3 rounded-btn bg-nicchyo-ink/[0.04] px-3 py-2 text-xs text-nicchyo-ink/70">
                    対応メモ: {inquiry.reply_notes}
                  </p>
                )}

                <p className="mt-2 text-xs text-nicchyo-ink/70">
                  {new Date(inquiry.created_at).toLocaleString("ja-JP")}
                </p>
              </AdminPanel>
            );
          })}
        </ul>
      )}

      {/* 解決メモのダイアログ */}
      {selectedInquiry && (
        <Modal open compact title="解決済みにする" onClose={() => !updating && setSelectedInquiry(null)}>
          <h2 className="text-lg font-bold text-nicchyo-ink">解決済みにする</h2>
          <p className="mt-1 text-xs text-nicchyo-ink/70">
            {selectedInquiry.name ?? selectedInquiry.email} からの問い合わせを解決済みとしてマークします。
          </p>
          <AdminField label="対応内容のメモ（任意）" className="mt-4">
            <AdminTextarea
              value={replyNotes}
              onChange={(e) => setReplyNotes(e.target.value)}
              rows={4}
              maxLength={1000}
            />
          </AdminField>
          <AdminActions className="mt-5">
            <AdminButton onClick={() => setSelectedInquiry(null)} disabled={updating}>
              キャンセル
            </AdminButton>
            <AdminButton
              variant="primary"
              onClick={() => void handleStatusChange(selectedInquiry, "resolved")}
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
