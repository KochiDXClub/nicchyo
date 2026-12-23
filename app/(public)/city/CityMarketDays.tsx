"use client";

import { useMemo } from "react";
import { AdminButton, AdminLoadingState, AdminNotice, AdminPanel, AdminSection } from "@/components/admin";
import {
  addDaysToIso,
  formatEventDate,
  getRelativeSundayLabel,
  getStatusPresentation,
  getUpcomingSundayIso,
  normalizeStatus,
} from "@/lib/market/calendar";
import { useAdminMarketDays } from "@/app/(public)/admin/calendar/useAdminMarketDays";
import {
  MarketDayStatusChip,
  MarketDayStatusEditorForDate,
} from "@/app/(public)/admin/calendar/MarketDayStatusEditor";

/** 更新できる日曜の数（今週を含む） */
const SUNDAY_COUNT = 4;

function statusLabel(status: string | null): string | null {
  return status ? getStatusPresentation(normalizeStatus(status)).label : null;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * 高知市向け：開催ステータスの更新と、更新履歴。
 * 運営の /admin/calendar と同じ部品・同じ保存の作法（選んだだけでは公開されず、
 * 「保存する」で公開）で、読み書きする API だけが /api/city/market-days。
 */
export function CityMarketDays() {
  const d = useAdminMarketDays({ enabled: true, endpoint: "/api/city/market-days" });

  const sundays = useMemo(() => {
    const first = getUpcomingSundayIso();
    return Array.from({ length: SUNDAY_COUNT }, (_, weeksAhead) => ({
      dateIso: addDaysToIso(first, weeksAhead * 7),
      weeksAhead,
    }));
  }, []);

  return (
    <div id="status" className="scroll-mt-4">
      <AdminSection
        title="開催ステータス"
        description="今後4回の日曜市を更新できます。保存するとマップと近況に公開されます。"
      >
        {!d.hasLoaded && d.loading && <AdminLoadingState label="開催状況を読み込んでいます…" />}
        {d.loadError && (
          <AdminNotice
            tone="critical"
            announce="assertive"
            title="開催状況を取得できませんでした"
            action={<AdminButton variant="secondary" disabled={d.loading} onClick={() => void d.retry()}>再読み込み</AdminButton>}
          >
            公開中の状態を確認できるまで編集できません。
          </AdminNotice>
        )}
        {d.hasLoaded && !d.loadError && (
          <>
            {d.loading && <p role="status" className="text-sm text-nicchyo-ink/75">公開中の状態と履歴を更新しています…</p>}
            {sundays.map(({ dateIso, weeksAhead }) => (
              <AdminPanel
                key={dateIso}
                as="section"
                title={formatEventDate(dateIso)}
                description={getRelativeSundayLabel(weeksAhead)}
                actions={<MarketDayStatusChip status={d.committedStatusFor(dateIso)} />}
              >
                <fieldset disabled={d.loading} className="min-w-0">
                  <MarketDayStatusEditorForDate days={d} dateIso={dateIso} />
                </fieldset>
              </AdminPanel>
            ))}
            <AdminPanel as="section" title="更新履歴" description="日曜市で行った開催状況の変更を確認できます。" padding="none">
              {d.history.length === 0 ? (
                <p className="px-5 py-4 text-sm text-nicchyo-ink/70">まだ更新はありません。</p>
              ) : (
                <ul className="divide-y divide-line">
                  {d.history.map((item, index) => (
                    <li key={`${item.at}-${index}`} className="px-5 py-3 text-sm">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold">{item.marketDate ? formatEventDate(item.marketDate) : "日付なし"}</span>
                        <span className="text-nicchyo-ink/75">{item.by}</span>
                        <time dateTime={item.at} className="text-xs text-nicchyo-ink/70">{formatDateTime(item.at)}</time>
                      </div>
                      <p className="mt-1 break-words text-nicchyo-ink/80">
                        {statusLabel(item.from) && statusLabel(item.from) !== statusLabel(item.to)
                          ? `${statusLabel(item.from)} → ${statusLabel(item.to) ?? "—"}`
                          : (statusLabel(item.to) ?? "—")}
                        {item.note ? `　「${item.note}」` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </AdminPanel>
          </>
        )}
      </AdminSection>
    </div>
  );
}
