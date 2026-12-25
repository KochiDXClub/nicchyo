"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import { toIsoDate } from "@/lib/market/calendar";
import { fetchClosedDates, saveClosedDates } from "@/app/vendor/_services/closedDatesService";

// JST の暦日を端末のタイムゾーンに左右されず選ぶ。Date は表示用の年月日の入れ物。
function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfToday(): Date {
  const [year, month, day] = toIsoDate(new Date()).split("-").map(Number);
  return new Date(year, month - 1, day);
}

// 今日以降の日曜を count 個返す
function upcomingSundays(count: number): Date[] {
  const base = startOfToday();
  const offset = (7 - base.getDay()) % 7; // 次の日曜まで（当日日曜なら0）
  const first = new Date(base);
  first.setDate(base.getDate() + offset);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(first);
    d.setDate(first.getDate() + i * 7);
    return d;
  });
}

// 指定年月の週配列（日曜始まり、前後の空白は null）
function buildMonthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

export default function ClosedDaysCalendar({
  vendorId,
  variant = "full",
}: {
  vendorId: string;
  variant?: "full" | "strip";
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saveSucceeded, setSaveSucceeded] = useState(false);
  const [view, setView] = useState(() => {
    const d = startOfToday();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const todayISO = useMemo(() => toISO(startOfToday()), []);

  // 最新の closed を参照するための ref（連続タップで古い値を掴まないように）
  const closedRef = useRef(closed);
  useEffect(() => {
    closedRef.current = closed;
  }, [closed]);

  // サーバーに保存できたことが分かっている内容（保存に失敗したら、画面をここへ戻す）
  const savedRef = useRef<Set<string>>(new Set());
  // 保存は1件ずつ送る。送っている間のタップは、終わってから最新の内容でまとめて送る
  const inFlightRef = useRef(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoaded(false);
    setLoadFailed(false);
    fetchClosedDates(vendorId)
      .then((dates) => {
        if (!active) return;
        const set = new Set(dates);
        savedRef.current = set;
        closedRef.current = set;
        setClosed(set);
        setLoaded(true);
      })
      .catch(() => {
        // 読み込めないまま操作できると、保存で登録済みの休業日を消してしまうので、操作させない
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [vendorId, reloadKey]);

  const flush = async () => {
    inFlightRef.current = true;
    setSaving(true);
    setSaveSucceeded(false);
    while (dirtyRef.current) {
      dirtyRef.current = false;
      const sending = new Set(closedRef.current);
      try {
        await saveClosedDates(vendorId, [...sending].sort());
        savedRef.current = sending;
        setSaveSucceeded(true);
      } catch {
        // 失敗したら、最後に保存できた内容へ戻す（その後のタップもまとめて取り消す）
        dirtyRef.current = false;
        closedRef.current = savedRef.current;
        setClosed(savedRef.current);
        setSaveSucceeded(false);
        setSaveFailed(true);
      }
    }
    inFlightRef.current = false;
    setSaving(false);
  };

  const toggle = (iso: string) => {
    if (!loaded) return;
    const next = new Set(closedRef.current);
    if (next.has(iso)) next.delete(iso);
    else next.add(iso);
    closedRef.current = next;
    setClosed(next);
    setSaveFailed(false);
    dirtyRef.current = true;
    if (!inFlightRef.current) void flush();
  };

  const sundays = useMemo(() => upcomingSundays(variant === "strip" ? 6 : 8), [variant]);
  const weeks = useMemo(() => buildMonthGrid(view.year, view.month), [view]);

  // 設定できる範囲：今月〜12か月後まで
  const range = useMemo(() => {
    const now = startOfToday();
    const min = { year: now.getFullYear(), month: now.getMonth() };
    const maxDate = new Date(now.getFullYear(), now.getMonth() + 12, 1);
    const max = { year: maxDate.getFullYear(), month: maxDate.getMonth() };
    return { min, max };
  }, []);

  const ymIndex = (y: number, m: number) => y * 12 + m;
  const minIdx = ymIndex(range.min.year, range.min.month);
  const maxIdx = ymIndex(range.max.year, range.max.month);
  const viewIdx = ymIndex(view.year, view.month);
  const atMin = viewIdx <= minIdx;
  const atMax = viewIdx >= maxIdx;

  const stepMonth = (delta: number) => {
    const next = Math.min(maxIdx, Math.max(minIdx, viewIdx + delta));
    setView({ year: Math.floor(next / 12), month: next % 12 });
  };

  // 今月〜12か月後までを「年月」のひとつながりの選択肢にする
  const monthOptions = Array.from({ length: maxIdx - minIdx + 1 }, (_, i) => {
    const idx = minIdx + i;
    return { value: idx, label: `${Math.floor(idx / 12)}年${(idx % 12) + 1}月` };
  });
  const pickYearMonth = (idx: number) => {
    setView({ year: Math.floor(idx / 12), month: idx % 12 });
  };

  return (
    <div className="relative rounded-panel border border-amber-100 bg-white/85 p-5 shadow-card backdrop-blur-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-nicchyo-ink">出店しない日</h2>
          <p className="mt-0.5 text-[12px] text-nicchyo-ink/70">お休みを登録できるのは日曜日だけです</p>
        </div>
        <span role="status" className="text-xs font-semibold text-amber-800">
          {saving ? "保存中…" : saveSucceeded ? "保存しました" : !loaded && !loadFailed ? "読み込み中…" : ""}
        </span>
      </div>

      {loadFailed && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-50 px-3 py-2">
          <p className="text-[12px] font-semibold text-rose-700">出店しない日を読み込めませんでした</p>
          <Button variant="secondary" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            もう一度読み込む
          </Button>
        </div>
      )}
      {saveFailed && (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700">
          保存できませんでした。もう一度タップしてください
        </p>
      )}

      {/* 日曜だけの横帯 */}
      <div role="group" aria-label="直近の日曜日" className="mb-4">
        <p className="mb-2 text-[12px] font-bold text-amber-700">直近の日曜日</p>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 scrollbar-none">
          {sundays.map((d) => {
            const iso = toISO(d);
            const isClosed = closed.has(iso);
            return (
              <button
                key={iso}
                type="button"
                onClick={() => toggle(iso)}
                disabled={!loaded}
                aria-label={`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（日）の休み`}
                aria-pressed={isClosed}
                className={`flex min-w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-2xl border px-3 py-2.5 transition active:scale-95 ${
                  isClosed
                    ? "border-line bg-nicchyo-ink/5 text-nicchyo-ink/55"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <span className="text-[11px] font-semibold">{d.getMonth() + 1}月</span>
                <span className="font-display text-xl leading-none">
                  {d.getDate()}
                  <span className="ml-0.5 text-[10px] font-sans font-semibold">日</span>
                </span>
                <span className="text-[11px] font-bold">{isClosed ? "休み" : "休み未登録"}</span>
              </button>
            );
          })}
        </div>
      </div>

      {variant === "full" && (
        <div>
          {/* 今月〜12か月後まで移動できます */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              disabled={atMin}
              className="flex h-11 w-11 items-center justify-center rounded-full text-nicchyo-ink/70 transition active:scale-90 hover:bg-amber-50 disabled:opacity-25"
              aria-label="前の月"
            >
              <ChevronLeft size={20} />
            </button>

            <select
              aria-label="表示する年月"
              value={viewIdx}
              onChange={(event) => pickYearMonth(Number(event.target.value))}
              className="min-h-tap min-w-0 rounded-btn border border-line bg-white px-2 font-display text-base text-nicchyo-ink"
            >
              {monthOptions.map((option) => (
                <option value={option.value} key={option.value}>{option.label}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => stepMonth(1)}
              disabled={atMax}
              className="flex h-11 w-11 items-center justify-center rounded-full text-nicchyo-ink/70 transition active:scale-90 hover:bg-amber-50 disabled:opacity-25"
              aria-label="次の月"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          {/* 曜日ヘッダー */}
          <div className="grid grid-cols-7 text-center">
            {WEEKDAY_LABELS.map((w, i) => (
              <span
                key={w}
                className={`py-1 text-[12px] font-bold ${
                  i === 0 ? "text-amber-700" : i === 6 ? "text-sky-500" : "text-nicchyo-ink/55"
                }`}
              >
                {w}
              </span>
            ))}
          </div>

          {/* 日付グリッド */}
          <div role="group" aria-label={`${view.year}年${view.month + 1}月のカレンダー`} className="grid grid-cols-7 gap-1">
            {weeks.flat().map((d, i) => {
              if (!d) return <span key={`empty-${i}`} />;
              const iso = toISO(d);
              const isSunday = d.getDay() === 0;
              if (!isSunday) {
                return <span key={iso} className="flex aspect-square items-center justify-center text-sm text-nicchyo-ink/55">{d.getDate()}</span>;
              }
              const isClosed = closed.has(iso);
              const isToday = iso === todayISO;
              const isPast = iso < todayISO;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => toggle(iso)}
                  disabled={!loaded || isPast}
                  aria-label={`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（日）の休み`}
                  aria-pressed={isClosed}
                  aria-current={isToday ? "date" : undefined}
                  className={`relative flex aspect-square items-center justify-center rounded-xl text-sm transition active:scale-90 ${
                    isClosed
                      ? "bg-nicchyo-ink/10 font-bold text-nicchyo-ink/55 line-through"
                      : "bg-amber-50 font-bold text-amber-800 hover:bg-amber-100"
                  } ${isToday ? "ring-2 ring-amber-400" : ""} ${isPast ? "opacity-40" : ""}`}
                >
                  <span className="flex items-baseline justify-center">
                    {d.getDate()}
                    <span className="ml-px text-[9px] font-normal">日</span>
                  </span>
                </button>
              );
            })}
          </div>

          <p className="mt-3 text-center text-[12px] text-nicchyo-ink/55">
            日曜をタップすると「休み」に、もう一度タップで戻せます
          </p>
        </div>
      )}
    </div>
  );
}
