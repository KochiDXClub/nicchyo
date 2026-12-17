"use client";

import { useMemo, useState, type ReactNode } from "react";
import MarketMonthCalendar from "@/app/components/market/MarketMonthCalendar";
import UpcomingMarketDates from "@/app/components/market/UpcomingMarketDates";
import { PageContainer } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import type { MarketCalendarDate } from "@/lib/market/calendar";
import { indexMonthDaysFromDates } from "@/lib/market/monthCalendar";
import { filterDatesByMarket, findNextMarketDate, listMarketOptions } from "../marketFilter";

type Props = {
  /** ページの見出し（帯の中、チップの上に置く） */
  heading: ReactNode;
  dates: MarketCalendarDate[];
  /** 帯の中に出す案内（取得の失敗など） */
  notice?: ReactNode;
  /** 一覧の下に添える案内とリンク */
  footer?: ReactNode;
  /**
   * 月カレンダー（「開催予定」）に塗る開催日。一覧より長い期間を渡す。
   * ここに無い日は未定として空けて描く。
   */
  monthDates: MarketCalendarDate[];
};

/** PC で2列にするときの列。左が月カレンダー「開催予定」、右が「日ごとの一覧」 */
const COLUMNS = "lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-x-8";

/**
 * 市の開催カレンダーの本体。
 *
 * 来訪者が知りたいのは「どの市が・いつ・いつもどおり開くか」。そのために
 * - 月カレンダー「開催予定」を主役にし、次の開催日に「次回」の印を付けて、はじめから開いておく
 * - 市が2つ以上あるときだけ「すべて／日曜市／木曜市…」のチップで絞り込めるようにする
 *   （絞り込むと、月カレンダーの塗り・「次回」・開いておく日もその市に合わせる）
 * - PC では左に月・右に日ごとの一覧を並べる
 * スマホは上から「見出し → 月 → 一覧」の1列で読む。
 */
export default function MarketCalendarView({ heading, dates, notice, footer, monthDates }: Props) {
  const options = useMemo(() => listMarketOptions(dates), [dates]);
  const [marketId, setMarketId] = useState<string | null>(null);
  const visibleDates = useMemo(() => filterDatesByMarket(dates, marketId), [dates, marketId]);
  const visibleMonthDates = useMemo(() => filterDatesByMarket(monthDates, marketId), [monthDates, marketId]);
  const hasMarketNames = dates.some((date) => date.marketName);
  const monthDays = useMemo(
    () => indexMonthDaysFromDates(visibleMonthDates, { showMarketName: marketId === null && hasMarketNames }),
    [visibleMonthDates, marketId, hasMarketNames]
  );
  const next = findNextMarketDate(visibleMonthDates);
  const showMonth = monthDates.length > 0;
  const width = showMonth ? "wide" : "narrow";

  const list = (
    <section aria-labelledby="calendar-list-heading" className="min-w-0">
      <SectionHeading id="calendar-list-heading">
        {hasMarketNames ? "これからの開催日" : "これからの日曜市"}
      </SectionHeading>
      <UpcomingMarketDates
        dates={visibleDates}
        showHeading={false}
        showStatusSource
        showMarketName={marketId === null}
      />
      {footer}
    </section>
  );

  return (
    <>
      <div className="border-b-3 border-nicchyo-ink bg-sun-soft pt-safe-top">
        {/* PC は右上に「もどる」が浮くので、その下から見出しを始める */}
        <PageContainer width={width} className="pb-2 pt-6 lg:pt-20">
          <div className="min-w-0">
            {heading}

            {options.length > 1 && (
              <div role="group" aria-label="市で絞り込む" className="-mx-1 mt-4 flex flex-wrap gap-2 px-1">
                <MarketChip label="すべて" selected={marketId === null} onClick={() => setMarketId(null)} />
                {options.map((option) => (
                  <MarketChip
                    key={option.id}
                    label={option.name}
                    selected={marketId === option.id}
                    onClick={() => setMarketId(option.id)}
                  />
                ))}
              </div>
            )}
          </div>
          {notice}
        </PageContainer>
      </div>

      <PageContainer width={width} className="mt-6 lg:mt-8">
        {showMonth ? (
          <div className={cn(COLUMNS, "lg:items-start")}>
            <section aria-labelledby="calendar-month-heading" className="mb-8 lg:sticky lg:top-6 lg:mb-0">
              <SectionHeading id="calendar-month-heading">開催予定</SectionHeading>
              <MarketMonthCalendar
                // 市を切り替えたら、その市の次の開催日を開き直す
                key={marketId ?? "all"}
                getDayInfo={(dateIso) => monthDays.get(dateIso)}
                initialSelectedIso={next?.dateIso ?? null}
                emphasizedIso={next?.dateIso ?? null}
                className="mb-0 mt-2 rounded-card border-0 p-4 shadow-card ring-1 ring-line"
              />
            </section>
            {list}
          </div>
        ) : (
          list
        )}
      </PageContainer>
    </>
  );
}

/** 本文の区切りの見出し。左右の列で同じ高さ・同じ形にそろえる */
function SectionHeading({ id, note, children }: { id: string; note?: string; children: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <h2 id={id} className="text-lg font-black text-nicchyo-ink">
        {children}
      </h2>
      {note && <span className="text-xs text-nicchyo-ink/55">{note}</span>}
    </div>
  );
}

function MarketChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "sticker min-h-tap rounded-chip px-4 text-sm font-bold text-nicchyo-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500",
        selected ? "bg-leaf" : "bg-white"
      )}
    >
      {label}
    </button>
  );
}
