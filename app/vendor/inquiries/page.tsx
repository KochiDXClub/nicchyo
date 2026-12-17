"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ChevronRight, Inbox } from "lucide-react";
import { CenteredLoading } from "@/components/ui/loading-spinner";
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

  useEffect(() => {
    // お知らせが読めなくても、自分の連絡は使えるようにする（静かに出さない）
    fetchNotices()
      .then((result) => {
        setNotices(result.notices);
        // 出店者ページの帯から #notices で来たとき、一覧は読み込み後に描かれるので、ここで連れていく
        if (result.notices.length > 0 && window.location.hash === "#notices") {
          requestAnimationFrame(() => document.getElementById("notices")?.scrollIntoView());
        }
      })
      .catch(() => {});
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
    <div className="min-h-screen bg-nicchyo-base pb-24">
      <div className="px-4 pt-6">
        <h1 className="mx-auto max-w-2xl text-xl font-bold text-nicchyo-ink">運営・市役所との連絡</h1>
      </div>

      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-5">
        {notices.length > 0 && <NoticeList notices={notices} onConfirmed={markConfirmed} />}

        {notices.length > 0 && (
          <h2 className="px-1 pt-4 text-lg font-bold text-nicchyo-ink">自分から送った連絡</h2>
        )}
        <Link
          href="/vendor/inquiries/new"
          className="flex w-full items-center justify-center gap-2 rounded-3xl bg-amber-500 py-4 text-base font-bold text-white shadow transition hover:bg-amber-400 active:scale-[0.99]"
        >
          <Plus size={18} />
          新しく連絡する
        </Link>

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
      </div>
    </div>
  );
}
