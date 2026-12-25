"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  AdminButton,
  AdminCheckbox,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
} from "@/components/admin";
import { cn } from "@/lib/utils/cn";
import { formatEventDate, getRelativeSundayLabel } from "@/lib/market/calendar";
import { useAdminEvents, SUNDAY_COUNT } from "./useAdminEvents";
import type { MarketEvent } from "@/app/api/admin/events/route";
import { useAdminMarketDays } from "./useAdminMarketDays";
import { MarketDayStatusEditorForDate, MarketDayStatusChip } from "./MarketDayStatusEditor";
import { EventRow } from "./EventRow";
import { EventForm } from "./EventForm";
import AdminMonthCalendar from "./AdminMonthCalendar";

export default function AdminCalendarPage() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isAdmin) router.push("/");
  }, [isLoading, permissions.isAdmin, router]);

  const e = useAdminEvents({ isAdmin: permissions.isAdmin });
  const d = useAdminMarketDays({ enabled: permissions.isAdmin });

  // 各カードは既定で畳んでおく。ステータス編集の常時表示は縦に長くなりすぎるため、
  // 触りたい週だけタップで開く（events/market-days 統合時のフィードバックで追加）
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set());
  const toggleExpanded = (dateIso: string) =>
    setExpandedDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateIso)) next.delete(dateIso);
      else next.add(dateIso);
      return next;
    });
  const expand = (dateIso: string) =>
    setExpandedDates((prev) => (prev.has(dateIso) ? prev : new Set(prev).add(dateIso)));

  // 予定の追加・編集フォームをどのカードの中に出すか。null は「表示範囲外の予定」の枠。
  // 以前は独立したモーダルでどの日の編集か分かりにくかったため、該当カードの中に出す
  const [formDateIso, setFormDateIso] = useState<string | null>(null);
  // 月カレンダーの日をタップしたら、その日曜のカードを開いて見える位置まで移動する
  const openDay = (dateIso: string) => {
    expand(dateIso);
    document.getElementById(`day-${dateIso}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const openCreateIn = (dateIso: string) => {
    expand(dateIso);
    setFormDateIso(dateIso);
    e.openCreate(dateIso);
  };
  const openEditIn = (dateIso: string | null, event: MarketEvent) => {
    setFormDateIso(dateIso);
    e.openEdit(event);
  };

  return (
    <AdminPage title="日曜市カレンダー" width="wide">
      <div className="space-y-3">
        <AdminNotice tone="info">
          開催ステータスは<strong>「保存する」を押した時点で公開</strong>され、マップと近況ページの
          最上部に表示されます。予定は日曜ごとに何件でも追加でき、
          <strong>必須はタイトルと種別だけ</strong>です。各日のカードはタップで開閉します。
        </AdminNotice>

        <AdminCheckbox
          label="非公開の予定も表示する"
          checked={e.showAll}
          onChange={(ev) => e.setShowAll(ev.target.checked)}
        />
      </div>

      {e.loading || d.loading ? (
        <AdminLoadingState />
      ) : (
        <>
          <AdminMonthCalendar events={e.events} days={d.days} onOpenDay={openDay} />

          <AdminSection title="日曜ごとの開催ステータスと予定">
            {e.sundays.map(({ dateIso, weeksAhead, items }) => {
              const isExpanded = expandedDates.has(dateIso);
              const isThisWeek = weeksAhead === 0;
              return (
                // 月カレンダーから scrollIntoView で飛んでくるための id。AdminPanel は id を受け取らないので外側に持つ
                <div key={dateIso} id={`day-${dateIso}`}>
                  <AdminPanel padding="none" className={cn(isThisWeek && "ring-2 ring-nicchyo-ink/40")}>
                    <button
                      type="button"
                      onClick={() => toggleExpanded(dateIso)}
                      className={cn(
                        "flex min-h-tap w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nicchyo-ink",
                        isThisWeek ? "bg-nicchyo-ink/[0.08]" : "bg-nicchyo-ink/5"
                      )}
                      aria-expanded={isExpanded}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-nicchyo-ink/70" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-nicchyo-ink/70" aria-hidden="true" />
                      )}
                      <span className="font-semibold text-nicchyo-ink">{formatEventDate(dateIso)}</span>
                      <span className="text-xs text-nicchyo-ink/70">{getRelativeSundayLabel(weeksAhead)}</span>
                      <MarketDayStatusChip status={d.committedStatusFor(dateIso)} />
                      <span className="text-xs text-nicchyo-ink/70">{items.length}件</span>
                    </button>

                    {isExpanded && (
                      <>
                        <div className="border-b border-line px-4 py-3">
                          <MarketDayStatusEditorForDate days={d} dateIso={dateIso} withImage />
                        </div>

                        <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                          <span className="text-xs font-semibold text-nicchyo-ink/70">予定</span>
                          <AdminButton
                            size="sm"
                            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => openCreateIn(dateIso)}
                          >
                            予定を追加
                          </AdminButton>
                        </div>

                        {items.length === 0 ? (
                          <p className="px-4 pb-4 text-sm text-nicchyo-ink/70">予定はありません</p>
                        ) : (
                          <div className="divide-y divide-line border-t border-line">
                            {items.map((event) => (
                              <EventRow
                                key={`${dateIso}-${event.id}`}
                                event={event}
                                sundayIso={dateIso}
                                deleting={e.deletingId === event.id}
                                onEdit={(ev) => openEditIn(dateIso, ev)}
                                onDelete={e.handleDelete}
                                onTogglePublish={e.handleTogglePublish}
                              />
                            ))}
                          </div>
                        )}

                        {e.showForm && formDateIso === dateIso && (
                          <EventForm e={e} onClose={() => e.setShowForm(false)} />
                        )}
                      </>
                    )}
                  </AdminPanel>
                </div>
              );
            })}

            {e.outOfRange.length > 0 && (
              <AdminPanel
                padding="none"
                title="表示範囲外の予定"
                description={`過去、または${SUNDAY_COUNT}週より先`}
              >
                <div className="divide-y divide-line">
                  {e.outOfRange.map((event) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      sundayIso={null}
                      deleting={e.deletingId === event.id}
                      onEdit={(ev) => openEditIn(null, ev)}
                      onDelete={e.handleDelete}
                      onTogglePublish={e.handleTogglePublish}
                    />
                  ))}
                </div>
                {e.showForm && formDateIso === null && (
                  <EventForm e={e} onClose={() => e.setShowForm(false)} />
                )}
              </AdminPanel>
            )}
          </AdminSection>
        </>
      )}
    </AdminPage>
  );
}
