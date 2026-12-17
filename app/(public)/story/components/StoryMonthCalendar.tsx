"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatEventDate } from "@/lib/market/calendar";
import { buildMonthGrid, shiftMonth } from "@/lib/market/monthCalendar";
import { getStoryOccurrencePeriod, storyOccurrenceStatus, type StoryOccurrence } from "@/lib/story/occurrences";
import { cn } from "@/lib/utils/cn";

type Row = StoryOccurrence & { count: number };
const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
const cellClass = "flex min-h-tap min-w-0 flex-col items-center justify-center rounded-btn px-0.5 text-sm leading-tight";
const actionClass = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf-deep";
const isClosed = (row: Row) => row.status === "cancelled" || row.status === "closed";

export default function StoryMonthCalendar({ occurrences, today, path, filter, requestedMonth }: {
  occurrences: Row[];
  today: string;
  path: string;
  filter?: string;
  requestedMonth?: string;
}) {
  const { p_from, p_to } = getStoryOccurrencePeriod(new Date(`${today}T00:00:00+09:00`));
  const firstMonth = p_from.slice(0, 7);
  const lastMonth = p_to.slice(0, 7);
  const initialMonth = requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) &&
    requestedMonth >= firstMonth && requestedMonth <= lastMonth ? requestedMonth : today.slice(0, 7);
  const [month, setMonth] = useState(initialMonth);
  const [choice, setChoice] = useState<string | null>(null);
  const [year, monthNumber] = month.split("-").map(Number);
  const byDate = new Map<string, Row[]>();
  const options = [...new Map(occurrences.map((row) => [row.marketSlug, row.marketName]))];
  for (const row of occurrences) {
    if (filter && filter !== row.marketSlug) continue;
    byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]);
  }
  const monthChanged = (delta: number) => {
    const next = shiftMonth(year, monthNumber, delta);
    setMonth(`${next.year}-${String(next.month).padStart(2, "0")}`);
    setChoice(null);
  };
  const href = (row: Row) => `${path}/${encodeURIComponent(row.marketSlug)}/${row.date}${filter ? `?market=${encodeURIComponent(filter)}` : ""}`;
  const status = (row: Row) => storyOccurrenceStatus(row.status, row.date > today);
  const label = (row: Row) => `${row.marketName}、${status(row)}、投稿${row.count}件`;
  const days = buildMonthGrid(year, monthNumber).flat();
  const hasDays = days.some((day) => day.inMonth && byDate.has(day.dateIso));

  return (
    <section aria-labelledby="story-calendar-heading" className="mb-5">
      <h2 id="story-calendar-heading" className="font-bold">開催日を選ぶ</h2>
      <p className="mt-1 text-sm text-nicchyo-ink/75">色のついた日を押すと、その日の投稿やお知らせが見られます。</p>
      {options.length > 1 && (
        <nav aria-label="市で絞る" className="mt-3 flex flex-wrap gap-2">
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
      <div className="-mx-2 mt-3 rounded-card border border-line-warm bg-white p-2 sm:mx-0 sm:p-3">
        <div className="mb-1 flex items-center justify-between">
          <button type="button" aria-label="前の月" disabled={month <= firstMonth} onClick={() => monthChanged(-1)}
            className={cn("flex size-11 items-center justify-center rounded-btn border border-line disabled:opacity-35", actionClass)}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <p aria-live="polite" className="font-bold">{year}年{monthNumber}月</p>
          <button type="button" aria-label="次の月" disabled={month >= lastMonth} onClick={() => monthChanged(1)}
            className={cn("flex size-11 items-center justify-center rounded-btn border border-line disabled:opacity-35", actionClass)}>
            <ChevronRight size={18} aria-hidden />
          </button>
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
            const name = `${formatEventDate(dateIso)}、${rows.map(label).join("、")}${rows.length > 1 ? "、市を選ぶ" : "の近況を見る"}`;
            const cls = cn(cellClass, actionClass, "border font-bold",
              alert ? "border-rose-300 bg-rose-50 text-rose-800" : "border-leaf-deep/30 bg-nicchyo-soft-green/35",
              dateIso === today && "ring-1 ring-inset ring-leaf-deep");
            const body = <><span>{day}</span><span className="block w-full truncate text-[10px] font-semibold">{subtitle}</span></>;
            return rows.length === 1 ? (
              <Link key={dateIso} id={`day-${dateIso}`} href={href(rows[0])} prefetch={false}
                aria-label={name} aria-current={dateIso === today ? "date" : undefined} className={cls}>{body}</Link>
            ) : (
              <button key={dateIso} id={`day-${dateIso}`} type="button" aria-label={name} aria-expanded={choice === dateIso}
                aria-current={dateIso === today ? "date" : undefined} className={cls}
                onClick={() => setChoice(choice === dateIso ? null : dateIso)}>{body}</button>
            );
          })}
        </div>
        {choice && (
          <section aria-label={`${formatEventDate(choice)}の市`} className="mt-3 border-t border-line-warm pt-2">
            <p role="status" className="text-sm font-bold">{formatEventDate(choice)}の市を選ぶ</p>
            <ul>
              {byDate.get(choice)?.map((row) => (
                <li key={row.marketId}>
                  <Link href={href(row)} prefetch={false} className={cn("flex min-h-tap items-center justify-between gap-1 rounded-btn px-2 text-sm font-semibold", actionClass)}>
                    {row.marketName}・{status(row)} <ChevronRight size={16} aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {!hasDays && <p className="mt-2 text-sm text-nicchyo-ink/75">この月に見られる開催回はありません。</p>}
    </section>
  );
}
