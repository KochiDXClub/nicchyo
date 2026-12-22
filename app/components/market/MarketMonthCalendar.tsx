"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatEventDate,
  formatEventPeriod,
  formatEventTime,
  getCategoryPresentation,
  getStatusPresentation,
  getUpcomingSundayIso,
  toIsoDate,
  type MarketDayStatus,
  type MarketEvent,
} from "@/lib/market/calendar";
import { getCategoryIcon } from "@/lib/market/categoryIcons";
import { cn } from "@/lib/utils/cn";
import {
  buildMonthGrid,
  getMonthDayInfo,
  shiftMonth,
  type MonthDayInfo,
  type MonthDayTone,
} from "@/lib/market/monthCalendar";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/**
 * 次の開催日の太枠。淡い緑・白・黄の日は濃い緑の枠（地との差 3:1 以上）。
 * 中止・休市の赤い日は緑だと見分けにくいので、文字色と同じ濃い色の枠にする。
 */
function emphasisFrameClass(tone: MonthDayTone): string {
  return tone === "alert" ? "border-3 border-nicchyo-ink" : "border-3 border-leaf-deep";
}

/** 開催日の色。平常は淡い緑、中止・休市は赤、特別開催は黄のアクセント。予定だけの日は塗らない */
const TONE_CLASS: Record<MonthDayTone, string> = {
  none: "bg-white text-nicchyo-ink",
  open: "bg-nicchyo-soft-green/35 text-nicchyo-ink",
  alert: "bg-rose-500 text-white",
  highlight: "bg-nicchyo-accent text-nicchyo-ink",
};

type DayInfo<T extends MarketEvent> = Omit<MonthDayInfo, "events"> & { events: T[] };

type Props<T extends MarketEvent> = {
  /** 日曜市の予定（運営側）。getDayInfo を渡すときは使わない */
  events?: T[];
  /** 日曜市の開催状況（運営側）。getDayInfo を渡すときは使わない */
  days?: { market_date: string; status: string }[];
  /**
   * 1日分の表示情報を返す（来訪者向け。複数の市・曜日に対応する）。
   * 返さない日は開催日として扱わず、空けて描く（取得した期間の外の日は「未定」になる）。
   * 指定しないときは events・days から日曜市として組み立てる（運営側）。
   */
  getDayInfo?: (dateIso: string) => DayInfo<T> | undefined;
  /** はじめから開いておく日。その日の月を表示する。指定がなければ今週の日曜の月を出し、どの日も開かない */
  initialSelectedIso?: string | null;
  /** 色の付いた太枠で目立たせる日（次の開催日）。読み上げでは「次の開催」と伝える */
  emphasizedIso?: string | null;
  /** 日を開いて、その日曜の一覧カードへ移動する。指定がなければボタンを出さない */
  onOpenDay?: (dateIso: string) => void;
  /** 予定ごとに出す追加の印（運営側の公開・非公開など） */
  renderEventStatus?: (event: T) => ReactNode;
  /** 選択した日の情報に添える、画面固有のリンクなど。 */
  renderDayActions?: (dateIso: string) => ReactNode;
  /** 置く画面に合わせた外枠の上書き（余白・角丸など） */
  className?: string;
};

/**
 * 市の月カレンダー。運営の日曜市の画面と、来訪者の開催カレンダー（「開催予定」）で同じ見た目を使う。
 * 開催日を色で示し、中止・休市は赤で塗る。予定がある日は件数を文字で出し、
 * タップするとその日の予定を下に出す。次の開催日は色の付いた太枠で目立たせられる。
 * どちらの画面でも編集はできない（編集は運営の一覧カードで行う）。
 */
export default function MarketMonthCalendar<T extends MarketEvent>({
  events,
  days,
  getDayInfo,
  initialSelectedIso = null,
  emphasizedIso = null,
  onOpenDay,
  renderEventStatus,
  renderDayActions,
  className,
}: Props<T>) {
  const todayIso = toIsoDate(new Date());
  const initial = (initialSelectedIso ?? getUpcomingSundayIso()).slice(0, 7);
  const [viewYear, setViewYear] = useState(Number(initial.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(Number(initial.slice(5, 7)));
  const [selectedIso, setSelectedIso] = useState<string | null>(initialSelectedIso);

  const weeks = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const shift = (delta: number) => {
    const next = shiftMonth(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
  };
  const dayInfo = (dateIso: string): DayInfo<T> | undefined =>
    getDayInfo ? getDayInfo(dateIso) : getMonthDayInfo(dateIso, events ?? [], days ?? []);

  const selectedInfo = selectedIso ? dayInfo(selectedIso) : undefined;
  const selected = selectedInfo?.isMarketDay ? selectedInfo : null;

  return (
    <section
      aria-label="月カレンダー"
      className={cn("mb-4 rounded-btn border border-line bg-white p-3 shadow-sm", className)}
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label="前の月"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-nicchyo-ink/70 hover:bg-nicchyo-ink/5"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <p className="text-base font-bold text-nicchyo-ink">
          {viewYear}年{viewMonth}月
        </p>
        <button
          type="button"
          onClick={() => shift(1)}
          aria-label="次の月"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-nicchyo-ink/70 hover:bg-nicchyo-ink/5"
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-xs font-semibold text-nicchyo-ink/60">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={`py-1 ${i === 0 ? "text-rose-600" : ""}`}>
            {w}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg bg-line">
        {weeks.flat().map((cell) => {
          if (!cell.inMonth) {
            return <span key={cell.dateIso} className="min-h-14 bg-white" aria-hidden />;
          }
          const info = dayInfo(cell.dateIso);
          const isMarketDay = info?.isMarketDay ?? false;
          const count = info ? info.events.length : 0;
          const isToday = cell.dateIso === todayIso;
          const isSelected = cell.dateIso === selectedIso;
          const isEmphasized = isMarketDay && cell.dateIso === emphasizedIso;
          const status: MarketDayStatus | null = info ? info.status : null;
          const tone = info ? info.tone : "none";
          const base = `flex min-h-14 flex-col items-center gap-0.5 px-0.5 py-1 text-sm ${
            isMarketDay ? TONE_CLASS[tone] : "bg-white text-nicchyo-ink/45"
          }`;
          const content = (
            <>
              <span className={`font-bold ${isToday ? "underline underline-offset-2" : ""}`}>{cell.day}</span>
              {isMarketDay && status && status !== "open" && (
                <span className="text-xs font-semibold leading-tight">{getStatusPresentation(status).label}</span>
              )}
              {count > 0 && (
                <span className="rounded-full bg-white/90 px-1 text-xs font-bold leading-tight text-nicchyo-ink">
                  予定{count}
                </span>
              )}
            </>
          );

          if (!isMarketDay) {
            return (
              <span key={cell.dateIso} className={base}>
                {content}
              </span>
            );
          }

          const label = [
            formatEventDate(cell.dateIso),
            info?.label,
            isEmphasized ? "次の開催" : null,
            status ? getStatusPresentation(status).label : null,
            count > 0 ? `予定${count}件` : null,
          ]
            .filter(Boolean)
            .join("、");

          return (
            <button
              key={cell.dateIso}
              type="button"
              aria-label={label}
              aria-pressed={isSelected}
              onClick={() => setSelectedIso(cell.dateIso)}
              className={`${base} ${isEmphasized ? emphasisFrameClass(tone) : ""} ${isSelected ? "ring-2 ring-inset ring-nicchyo-ink" : ""} focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500`}
            >
              {content}
            </button>
          );
        })}
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-nicchyo-ink/70">
        <li className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm bg-nicchyo-soft-green/35 ring-1 ring-line" aria-hidden />
          開催
        </li>
        <li className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm bg-rose-500" aria-hidden />
          中止・休市
        </li>
        <li className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm bg-nicchyo-accent" aria-hidden />
          特別開催
        </li>
        {emphasizedIso && (
          <li className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm border-2 border-leaf-deep" aria-hidden />
            次の開催
          </li>
        )}
        <li>予定1件以上の日は件数を表示</li>
      </ul>

      {selected && (
        <div className="mt-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-nicchyo-ink">
              {formatEventDate(selected.dateIso)}
              {selected.label && <span className="ml-2">{selected.label}</span>}
              {selected.status && (
                <span className="ml-2 text-xs font-semibold text-nicchyo-ink/70">
                  {getStatusPresentation(selected.status).label}
                </span>
              )}
              {selected.dateIso === emphasizedIso && (
                <span className="ml-2 rounded-full border-2 border-leaf-deep bg-white px-2 py-0.5 text-xs font-bold text-nicchyo-ink">
                  次の開催
                </span>
              )}
            </p>
            {onOpenDay && (
              <button
                type="button"
                onClick={() => onOpenDay(selected.dateIso)}
                className="inline-flex min-h-tap items-center rounded-btn bg-nicchyo-ink/5 px-3 text-xs font-semibold text-nicchyo-ink hover:bg-nicchyo-ink/10"
              >
                この日のカードを開く
              </button>
            )}
          </div>

          {renderDayActions?.(selected.dateIso)}

          {selected.events.length === 0 ? (
            <p className="mt-2 text-sm text-nicchyo-ink/55">予定はありません</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {selected.events.map((event) => (
                <MonthDayEventItem key={event.id} event={event} renderEventStatus={renderEventStatus} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function MonthDayEventItem<T extends MarketEvent>({
  event,
  renderEventStatus,
}: {
  event: T;
  renderEventStatus?: (event: T) => ReactNode;
}) {
  const { label } = getCategoryPresentation(event.category);
  const CategoryIcon = getCategoryIcon(event.category);
  const time = formatEventTime(event.start_time, event.end_time);
  const period = formatEventPeriod(event);
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {renderEventStatus?.(event)}
        <span className="inline-flex items-center gap-1 rounded-full bg-nicchyo-ink/5 px-2 py-0.5 font-semibold text-nicchyo-ink/70">
          <CategoryIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {label}
        </span>
      </div>
      <p className="mt-1 font-semibold text-nicchyo-ink">{event.title}</p>
      <p className="mt-0.5 text-xs text-nicchyo-ink/60">
        {[period, time, event.location].filter(Boolean).join(" · ")}
      </p>
    </li>
  );
}
