"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { formatEventDate } from "@/lib/market/calendar";
import { buildMonthGrid, shiftMonth } from "@/lib/market/monthCalendar";
import { storyBrowseEnd, storyArchiveStart, storyOccurrenceStatus, type StoryOccurrence } from "@/lib/story/occurrences";
import { buttonClass } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import UnassignedStoriesLink from "./UnassignedStoriesLink";

type Row = StoryOccurrence & { count: number };
const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
const cellClass = "flex min-h-tap min-w-0 flex-col items-center justify-center rounded-btn px-0.5 text-sm leading-tight";
const actionClass = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf-deep";
const isClosed = (row: Row) => row.status === "cancelled" || row.status === "closed";

export default function StoryMonthCalendar({ occurrences, today, path, filter, requestedMonth, requestedDate, marketOptions }: {
  occurrences: Row[];
  today: string;
  path: string;
  filter?: string;
  requestedMonth: string;
  requestedDate?: string;
  marketOptions: Array<[string, string]>;
}) {
  const firstMonth = storyArchiveStart(today).slice(0, 7);
  const lastMonth = storyBrowseEnd(today).slice(0, 7);
  const month = requestedMonth;
  const [year, monthNumber] = month.split("-").map(Number);
  const byDate = new Map<string, Row[]>();
  const options = marketOptions;
  for (const row of occurrences) {
    if (!row.date.startsWith(`${month}-`) || (filter && filter !== row.marketSlug)) continue;
    byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]);
  }
  const dates = [...byDate.keys()].sort();
  const defaultDate = dates.find((date) => date >= today) ?? dates.at(-1);
  const [selectedDate, setSelectedDate] = useState(() =>
    requestedDate && byDate.has(requestedDate) ? requestedDate : defaultDate,
  );
  const selectedRows = selectedDate ? byDate.get(selectedDate) : undefined;
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  const focusSelection = useRef(false);

  useEffect(() => {
    if (!focusSelection.current) return;
    focusSelection.current = false;
    selectionHeading.current?.focus();
  }, [selectedDate]);

  const selectDate = (date: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("date", date);
    window.history.replaceState(null, "", url);
    if (date === selectedDate) {
      selectionHeading.current?.focus();
      return;
    }
    focusSelection.current = true;
    setSelectedDate(date);
  };

  const monthHref = (value: string) => {
    const query = new URLSearchParams({ month: value });
    if (filter) query.set("market", filter);
    return `${path}?${query}`;
  };
  const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
  const monthNavigation = (delta: -1 | 1) => {
    const next = shiftMonth(year, monthNumber, delta);
    const key = monthKey(next.year, next.month);
    const name = delta < 0 ? "前の月" : "次の月";
    const Icon = delta < 0 ? ChevronLeft : ChevronRight;
    const classes = cn("flex size-11 items-center justify-center rounded-btn border border-line aria-disabled:opacity-35", actionClass);
    return key < firstMonth || key > lastMonth
      ? <span aria-label={name} aria-disabled="true" className={classes}><Icon size={18} aria-hidden /></span>
      : <Link href={monthHref(key)} prefetch={false} aria-label={name} className={classes}><Icon size={18} aria-hidden /></Link>;
  };
  const [firstYear, firstM] = firstMonth.split("-").map(Number);
  const months = Array.from({ length: 15 }, (_, delta) => shiftMonth(firstYear, firstM, delta))
    .filter(({ year, month }) => monthKey(year, month) <= lastMonth).reverse();
  const href = (row: Row) => `${path}/${encodeURIComponent(row.marketSlug)}/${row.date}${filter ? `?market=${encodeURIComponent(filter)}` : ""}`;
  const status = (row: Row) => storyOccurrenceStatus(row.status, row.date > today);
  const label = (row: Row) => `${row.marketName}、${status(row)}、投稿${row.count}件`;
  const days = buildMonthGrid(year, monthNumber).flat();

  const calendar = (
    <section aria-label="開催日を選ぶ" className="mb-5">
      {options.length > 1 && (
        <nav aria-label="市で絞る" className="flex flex-wrap gap-2">
          {([["", "すべて"], ...options] as [string, string][]).map(([slug, name]) => {
            const query = new URLSearchParams({ month });
            if (slug) query.set("market", slug);
            return (
              <Link key={slug} href={`${path}?${query}`} prefetch={false}
                aria-current={(filter ?? "") === slug ? "page" : undefined}
                className={cn("inline-flex min-h-tap items-center rounded-chip border border-line bg-white px-3 text-sm aria-[current=page]:bg-sun-soft aria-[current=page]:font-bold", actionClass)}>
                {name}
              </Link>
            );
          })}
        </nav>
      )}
      <div className="relative mt-3 rounded-card border border-line bg-white p-2 sm:p-3">
        <div className="mb-1 flex items-center justify-between gap-1">
          {monthNavigation(-1)}
          <details>
            <summary aria-label={`${year}年${monthNumber}月、表示する月を選ぶ`}
              className={cn("flex min-h-tap cursor-pointer list-none items-center gap-1 rounded-btn px-2 font-bold [&::-webkit-details-marker]:hidden", actionClass)}>
              {year}年{monthNumber}月 <ChevronDown size={14} aria-hidden />
            </summary>
            <nav aria-label="表示月" className="absolute inset-x-2 top-14 z-10 grid max-h-64 grid-cols-2 gap-1 overflow-y-auto rounded-card border border-line bg-white p-2 shadow-card sm:grid-cols-3">
              {months.map(({ year, month: n }) => {
                const key = monthKey(year, n);
                return <Link key={key} href={monthHref(key)} prefetch={false}
                  aria-current={key === month ? "page" : undefined}
                  className={cn("flex min-h-tap items-center justify-center rounded-btn border border-line text-sm aria-[current=page]:bg-sun-soft aria-[current=page]:font-bold", actionClass)}>
                  {year}年{n}月
                </Link>;
              })}
            </nav>
          </details>
          {monthNavigation(1)}
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {weekdays.map((day) => <span key={day} className="py-1 text-xs text-nicchyo-ink/70">{day}</span>)}
          {days.map(({ dateIso, day, inMonth }) => {
            if (!inMonth) return <span key={dateIso} aria-hidden />;
            const rows = byDate.get(dateIso);
            if (!rows) return <span key={dateIso} className={cn(cellClass, "text-nicchyo-ink/60")} aria-current={dateIso === today ? "date" : undefined}>{day}</span>;
            const alert = rows.some(isClosed);
            const subtitle = rows.length === 1
              ? (alert ? status(rows[0]) : rows[0].status === "special" ? "特別" : rows[0].marketName)
              : (alert ? "変更あり" : `${rows.length}つの市`);
            const name = `${formatEventDate(dateIso)}、${rows.map(label).join("、")}`;
            const selected = dateIso === selectedDate;
            const cls = cn(cellClass, actionClass, "border font-bold",
              alert ? "border-rose-300 bg-rose-50 text-rose-800" : "border-leaf-deep/30 bg-nicchyo-soft-green/35",
              selected ? "ring-2 ring-inset ring-nicchyo-ink" : dateIso === today && "underline underline-offset-2");
            const body = <><span>{day}</span><span className="block w-full truncate text-[10px] font-semibold">{subtitle}</span></>;
            return (
              <button key={dateIso} id={`day-${dateIso}`} type="button" aria-label={name} aria-pressed={selected}
                aria-current={dateIso === today ? "date" : undefined} className={cls}
                onClick={() => selectDate(dateIso)}>{body}</button>
            );
          })}
        </div>
      </div>
      {selectedRows && selectedDate ? (
        <section aria-labelledby="story-selected-date" className="mt-3 rounded-card border border-line bg-white p-3">
          <h2 id="story-selected-date" ref={selectionHeading} tabIndex={-1}
            className={cn("rounded-btn font-bold", actionClass)}>{formatEventDate(selectedDate)}</h2>
          <ul className="mt-2 grid gap-3">
            {selectedRows.map((row) => (
              <li key={row.marketId}>
                <div className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold">{row.marketName}</span>
                  <span className={cn("rounded-chip px-2 py-0.5 text-xs font-semibold",
                    isClosed(row) ? "bg-rose-50 text-rose-800" : "bg-nicchyo-soft-green/35")}>{status(row)}</span>
                  <span className="text-xs text-nicchyo-ink/75">投稿{row.count}件</span>
                </div>
                <Link href={href(row)} prefetch={false}
                  aria-label={selectedRows.length > 1 ? `この日の近況を見る（${row.marketName}）` : undefined}
                  className={buttonClass({ variant: "ink", size: "sm", shape: "soft", className: "w-full justify-between" })}>
                  この日の近況を見る <ChevronRight size={16} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : <p className="mt-2 text-sm text-nicchyo-ink/75">この月に見られる開催回はありません。</p>}
    </section>
  );

  return (
    <>
      {calendar}
      <UnassignedStoriesLink path={path} filter={filter} month={month} date={selectedDate} />
    </>
  );
}
