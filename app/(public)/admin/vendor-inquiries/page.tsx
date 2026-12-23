"use client";

export const dynamic = "force-dynamic";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import {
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
import {
  VENDOR_INQUIRY_REPLY_BODY_MAX_LENGTH,
  isAllowedVendorInquiryImageUrl,
  type VendorInquiryTopic,
} from "@/lib/vendorInquiries/constants";
import { CATEGORY_LABELS, TOPIC_LABELS, URGENCY_LABELS, statusLabel } from "@/lib/vendorInquiries/labels";
import type { VendorInquiryReplyRow, VendorInquiryRow } from "@/types/database.extensions";

/** 一覧API（/api/admin/vendor-inquiries）は店名を添えて返す */
type AdminVendorInquiry = VendorInquiryRow & { shop_name: string | null };

/** 一覧APIの1回の取得件数の既定値（app/api/admin/vendor-inquiries/route.ts の DEFAULT_LIMIT）。これ未満なら最後まで読み込めている */
const PAGE_SIZE = 100;

/** 運営がステータスを進める操作。topic ごとに許される status が違う（lib/vendorInquiries/constants.ts） */
const STATUS_ACTIONS: Record<VendorInquiryTopic, { status: string; label: string }[]> = {
  report: [{ status: "confirmed", label: "確認済みにする" }],
  consultation: [
    { status: "in_progress", label: "検討中にする" },
    { status: "resolved", label: "回答済みにする" },
  ],
  question: [{ status: "human_answered", label: "回答済みにする" }],
};

/** 状態の札の色（docs/ADMIN_UI.md：良否の3段）。待ち＝要対応、進行中＝注意、済み＝良 */
const TONE_BADGE: Record<ReturnType<typeof statusLabel>["tone"], BadgeProps["variant"]> = {
  waiting: "critical",
  progress: "warning",
  done: "good",
};

const REPLY_ROLE_LABELS: Record<VendorInquiryReplyRow["sender_role"], string> = {
  vendor: "出店者",
  operator: "nicchyo運営",
  city: "高知市役所（運営が代理で返信）",
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function readError(res: Response, fallback: string): Promise<string> {
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  return json?.error ?? fallback;
}

export default function AdminVendorInquiriesPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();

  const [inquiries, setInquiries] = useState<AdminVendorInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"open" | "all">("open");
  const [topicFilter, setTopicFilter] = useState<VendorInquiryTopic | "all">("all");
  const [hasMore, setHasMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // 新しい取得を始めるたびに進める。古い取得の応答（絞り込みを変える前のもの）は捨てる
  const requestSeq = useRef(0);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isModerator) router.push("/");
  }, [isLoading, permissions.isModerator, router]);

  // before を渡すと、その日時より前の続きを足す。渡さなければ先頭から取り直す
  const fetchInquiries = useCallback(
    async (before?: string) => {
      const seq = ++requestSeq.current;
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (topicFilter !== "all") params.set("topic", topicFilter);
        if (statusFilter === "open") params.set("open", "1");
        if (before) params.set("before", before);
        const res = await fetch(`/api/admin/vendor-inquiries?${params.toString()}`);
        if (!res.ok) throw new Error("failed");
        const data = (await res.json()) as { inquiries: AdminVendorInquiry[] };
        if (seq !== requestSeq.current) return;
        setInquiries((prev) => (before ? [...prev, ...data.inquiries] : data.inquiries));
        setHasMore(data.inquiries.length >= PAGE_SIZE);
      } catch {
        if (seq !== requestSeq.current) return;
        showToast.error("出店者からの連絡の取得に失敗しました");
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [topicFilter, statusFilter]
  );

  useEffect(() => {
    if (!permissions.isModerator) return;
    void fetchInquiries();
  }, [fetchInquiries, permissions.isModerator]);

  const handleChanged = () => {
    void fetchInquiries();
    notifyInboxChanged();
  };

  return (
    <AdminPage
      title="出店者からの連絡"
      description="出店者が「連絡する」から送った質問・報告・相談。新しい順に表示します"
      tabs={<InboxTabs />}
    >
      <AdminToolbar>
        <AdminField label="状態" className="w-full sm:w-48">
          <AdminSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "open" | "all")}>
            <option value="open">対応が必要なもの</option>
            <option value="all">すべて</option>
          </AdminSelect>
        </AdminField>
        <AdminField label="用件" className="w-full sm:w-48">
          <AdminSelect
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value as VendorInquiryTopic | "all")}
          >
            <option value="all">すべての用件</option>
            {(Object.entries(TOPIC_LABELS) as [VendorInquiryTopic, { label: string }][]).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
      </AdminToolbar>

      <div className="space-y-4">
        {loading && inquiries.length === 0 ? (
          <AdminLoadingState />
        ) : inquiries.length === 0 ? (
          <EmptyState title="該当する連絡はありません" />
        ) : (
          <ul className="space-y-3" aria-label="出店者からの連絡の一覧">
            {inquiries.map((inquiry) => (
              <InquiryCard
                key={inquiry.id}
                inquiry={inquiry}
                expanded={openId === inquiry.id}
                onToggle={() => setOpenId((cur) => (cur === inquiry.id ? null : inquiry.id))}
                onChanged={handleChanged}
              />
            ))}
          </ul>
        )}
        {hasMore && !loading ? (
          <AdminButton block onClick={() => void fetchInquiries(inquiries[inquiries.length - 1]?.created_at)}>
            さらに読み込む
          </AdminButton>
        ) : null}
      </div>
    </AdminPage>
  );
}

function InquiryCard({
  inquiry,
  expanded,
  onToggle,
  onChanged,
}: {
  inquiry: AdminVendorInquiry;
  expanded: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const status = statusLabel(inquiry.status);
  const [replies, setReplies] = useState<VendorInquiryReplyRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailImageUrl, setDetailImageUrl] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replyAs, setReplyAs] = useState<"operator" | "city">("operator");
  const [busy, setBusy] = useState(false);

  const loadReplies = useCallback(async () => {
    setDetailLoading(true);
    setDetailImageUrl(null);
    try {
      const res = await fetch(`/api/admin/vendor-inquiries/${inquiry.id}`);
      if (!res.ok) throw new Error(await readError(res, "取得に失敗しました"));
      const data = (await res.json()) as { inquiry: { image_url: string | null }; replies: VendorInquiryReplyRow[] };
      setDetailImageUrl(data.inquiry.image_url);
      setReplies(data.replies);
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "やり取りの取得に失敗しました");
    } finally {
      setDetailLoading(false);
    }
  }, [inquiry.id]);

  useEffect(() => {
    if (expanded) void loadReplies();
  }, [expanded, loadReplies]);

  // 期限切れの署名URLを再利用せず、クリック時に認可と署名を取り直す。
  const openAttachment = async () => {
    const tab = window.open("about:blank", "_blank");
    if (!tab) { showToast.error("画像を開くにはポップアップを許可してください"); return; }
    tab.opener = null;
    try {
      const res = await fetch(`/api/admin/vendor-inquiries/${inquiry.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("添付画像を取得できませんでした");
      const data = (await res.json()) as { inquiry: { image_url: string | null } };
      const url = data.inquiry.image_url;
      if (!url || !isAllowedVendorInquiryImageUrl(url)) throw new Error("添付画像を取得できませんでした");
      setDetailImageUrl(url);
      tab.location.replace(url);
    } catch (e) {
      tab.close();
      showToast.error(e instanceof Error ? e.message : "添付画像を取得できませんでした");
    }
  };

  const changeStatus = async (next: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/vendor-inquiries/${inquiry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error(await readError(res, "更新に失敗しました"));
      showToast.success(`「${statusLabel(next).label}」に変更しました`);
      onChanged();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "更新に失敗しました");
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    if (busy || !replyBody.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/vendor-inquiries/${inquiry.id}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: replyBody.trim(), sender_role: replyAs }),
      });
      if (!res.ok) throw new Error(await readError(res, "送信に失敗しました"));
      const data = (await res.json()) as { reply: VendorInquiryReplyRow };
      setReplies((prev) => [...prev, data.reply]);
      setReplyBody("");
      showToast.success("返信しました");
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "送信に失敗しました");
    } finally {
      setBusy(false);
    }
  };

  // 出店者がAPIを通さず直接入れた値の可能性があるので、表示の直前に検証し直す
  const safeImageUrl =
    detailImageUrl && isAllowedVendorInquiryImageUrl(detailImageUrl) ? detailImageUrl.trim() : null;
  const actions = STATUS_ACTIONS[inquiry.topic].filter((a) => a.status !== inquiry.status);

  return (
    <AdminPanel
      as="li"
      footer={
        expanded ? (
          <>
            {actions.map((action) => (
              <AdminButton
                key={action.status}
                size="sm"
                onClick={() => void changeStatus(action.status)}
                disabled={busy}
              >
                {action.label}
              </AdminButton>
            ))}
            <AdminButton
              size="sm"
              variant="primary"
              onClick={() => void sendReply()}
              disabled={busy || !replyBody.trim()}
            >
              返信する
            </AdminButton>
          </>
        ) : undefined
      }
    >
      {/* カード全体を押して開閉する（中身は札・店名・本文・日時だけで、ボタンの見た目にはしない） */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="block w-full rounded-btn text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink focus-visible:ring-offset-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={TONE_BADGE[status.tone]}>{status.label}</Badge>
          <Badge>{TOPIC_LABELS[inquiry.topic].label}</Badge>
          <Badge>宛先: {CATEGORY_LABELS[inquiry.category]}</Badge>
          {inquiry.urgency === "high" ? <Badge variant="critical">{URGENCY_LABELS.high.label}</Badge> : null}
        </div>
        <p className="mt-2 text-sm font-medium text-nicchyo-ink">
          {inquiry.shop_name ?? (inquiry.vendor_id ? "店名未設定の出店者" : "出店者なし")}
        </p>
        <p className={`mt-1 whitespace-pre-wrap text-sm leading-relaxed text-nicchyo-ink/80 ${expanded ? "" : "line-clamp-3"}`}>
          {inquiry.body}
        </p>
        <p className="mt-2 text-xs text-nicchyo-ink/70">{formatDateTime(inquiry.created_at)}</p>
      </button>

      {expanded ? (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          {safeImageUrl ? (
            <AdminButton size="sm" variant="ghost" onClick={() => void openAttachment()}>
              添付された画像を開く
            </AdminButton>
          ) : null}

          {detailLoading ? (
            <AdminLoadingState label="やり取りを読み込み中…" />
          ) : replies.length > 0 ? (
            <ul className="space-y-2" aria-label="やり取り">
              {replies.map((reply) => (
                <li
                  key={reply.id}
                  className={`rounded-btn px-3 py-2 text-sm ${
                    reply.sender_role === "vendor" ? "bg-nicchyo-base" : "bg-nicchyo-ink/[0.04]"
                  }`}
                >
                  <p className="text-xs font-semibold text-nicchyo-ink/70">
                    {REPLY_ROLE_LABELS[reply.sender_role]} ・ {formatDateTime(reply.created_at)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-nicchyo-ink">{reply.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-nicchyo-ink/70">まだ返信はありません</p>
          )}

          <div className="space-y-3">
            <AdminField label="出店者への返信">
              <AdminTextarea
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                rows={3}
                maxLength={VENDOR_INQUIRY_REPLY_BODY_MAX_LENGTH}
              />
            </AdminField>
            <AdminField label="返信の名義" className="w-full sm:w-72">
              <AdminSelect value={replyAs} onChange={(e) => setReplyAs(e.target.value as "operator" | "city")}>
                <option value="operator">nicchyo運営として返信</option>
                <option value="city">高知市役所の代理として返信</option>
              </AdminSelect>
            </AdminField>
          </div>
        </div>
      ) : null}
    </AdminPanel>
  );
}
