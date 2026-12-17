"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ChevronRight, Inbox } from "lucide-react";
import { buttonClass, CenteredLoading, PageContainer, PageShell, PageTitle } from "@/components/ui";
import { fetchMyInquiries, needsLogin as isLoginExpired, type VendorInquiry } from "../_services/inquiriesService";
import { fetchNotices, type VendorNotice } from "../_services/noticesService";
import NoticeList from "./components/NoticeList";
import InquiryErrorNotice from "./components/InquiryErrorNotice";
import { CATEGORY_LABELS, TOPIC_LABELS, statusLabel } from "@/lib/vendorInquiries/labels";

const TONE_CLASSES = {
  waiting: "bg-nicchyo-ink/5 text-nicchyo-ink/70",
  progress: "bg-amber-100 text-amber-700",
  done: "bg-emerald-100 text-emerald-700",
} as const;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ja-JP", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 本文の1行目だけを見出しとして使う（定型パターンなら【出店を最後にする】等が出る） */
function summarize(body: string): string {
  const firstLine = body.split("\n").find((line) => line.trim()) ?? "";
  return firstLine.length > 40 ? `${firstLine.slice(0, 40)}…` : firstLine;
}

export default function VendorInquiriesPage() {
  const [inquiries, setInquiries] = useState<VendorInquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loginExpired, setLoginExpired] = useState(false);
  const [notices, setNotices] = useState<VendorNotice[]>([]);
  const [noticesUnavailable, setNoticesUnavailable] = useState(false);
  const unconfirmedCount = notices.filter((notice) => !notice.confirmed).length;

  useEffect(() => {
    // お知らせが読めなくても、自分の連絡は使えるようにする
    fetchNotices()
      .then((result) => {
        setNotices(result.notices);
        // 出店者ページの帯から #notices で来たとき、一覧は読み込み後に描かれるので、ここで連れていく
        if (result.notices.length > 0 && window.location.hash === "#notices") {
          requestAnimationFrame(() => document.getElementById("notices")?.scrollIntoView());
        }
      })
      .catch(() => setNoticesUnavailable(true));
  }, []);

  const markConfirmed = (id: string) =>
    setNotices((prev) => prev.map((n) => (n.id === id ? { ...n, confirmed: true } : n)));

  useEffect(() => {
    fetchMyInquiries()
      .then(setInquiries)
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "読み込みに失敗しました");
        setLoginExpired(isLoginExpired(e));
      })
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <PageShell bottomNav={false}>
      <PageTitle title="運営・市役所との連絡" />
      <PageContainer className="space-y-4">
        <Link href="/vendor/inquiries/new" className={buttonClass({ size: "lg", className: "w-full" })}>
          <Plus size={18} aria-hidden="true" />
          新しく連絡する
        </Link>

        {notices.length > 0 && (
          <nav aria-label="連絡ページ内の移動" className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
            <a className="inline-flex min-h-tap items-center gap-1 underline underline-offset-4" href="#notices">
              お知らせ{unconfirmedCount > 0 && <span className="text-amber-800">（未確認 {unconfirmedCount}件）</span>}
            </a>
            <a className="inline-flex min-h-tap items-center underline underline-offset-4" href="#sent-inquiries">送った連絡</a>
          </nav>
        )}

        {noticesUnavailable && <p role="status" className="rounded-card border border-line px-3 py-2 text-sm">お知らせを読み込めませんでした。連絡は引き続き送れます。</p>}
        {notices.length > 0 && <NoticeList notices={notices} onConfirmed={markConfirmed} />}

        <h2 id="sent-inquiries" className="scroll-mt-20 px-1 pt-2 text-lg font-bold text-nicchyo-ink">自分から送った連絡</h2>

        {error && <InquiryErrorNotice message={error} needsLogin={loginExpired} />}

        {isLoading ? (
          <CenteredLoading size={24} padding="py-10" />
        ) : inquiries.length === 0 ? (
          <div className="rounded-card border border-line bg-white px-4 py-10 text-center shadow-sm">
            <Inbox size={32} className="mx-auto text-nicchyo-ink/40" />
            <p className="mt-3 text-sm font-semibold text-nicchyo-ink/70">まだ連絡はありません</p>
            <p className="mt-1 text-sm leading-relaxed text-nicchyo-ink/70">
              聞きたいこと・伝えたいことがあれば、上のボタンから送れます。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {inquiries.map((inquiry) => {
              const topic = TOPIC_LABELS[inquiry.topic];
              const status = statusLabel(inquiry.status);
              return (
                <Link
                  key={inquiry.id}
                  href={`/vendor/inquiries/${inquiry.id}`}
                  className="flex items-start gap-3 rounded-card border border-line bg-white p-4 shadow-sm transition hover:border-amber-200 hover:bg-amber-50/40"
                >
                  <span className="mt-0.5 text-2xl" aria-hidden="true">{topic.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-nicchyo-ink">{topic.label}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${TONE_CLASSES[status.tone]}`}>
                        {status.label}
                      </span>
                      <span className="text-[11px] text-nicchyo-ink/55">{CATEGORY_LABELS[inquiry.category]}へ</span>
                    </div>
                    <p className="mt-1.5 truncate text-sm text-nicchyo-ink/70">{summarize(inquiry.body)}</p>
                    <p className="mt-1 text-[11px] text-nicchyo-ink/55">{formatDate(inquiry.created_at)}</p>
                  </div>
                  <ChevronRight size={16} className="mt-1 shrink-0 text-amber-300" />
                </Link>
              );
            })}
          </div>
        )}
      </PageContainer>
    </PageShell>
  );
}
