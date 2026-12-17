"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatEventDate } from "@/lib/market/calendar";
import { buildMonthGrid, shiftMonth } from "@/lib/market/monthCalendar";
import { getStoryOccurrencePeriod, storyArchiveStart, storyOccurrenceStatus, type StoryOccurrence } from "@/lib/story/occurrences";
import { cn } from "@/lib/utils/cn";

type Row = StoryOccurrence & { count: number };
const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
const cellClass = "flex min-h-tap min-w-0 flex-col items-center justify-center rounded-btn px-0.5 text-sm leading-tight";
const actionClass = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf-deep";
const isClosed = (row: Row) => row.status === "cancelled" || row.status === "closed";

export default function StoryMonthCalendar({ occurrences, today, path, filter, requestedMonth, marketOptions }: {
  occurrences: Row[];
  today: string;
  path: string;
  filter?: string;
  requestedMonth: string;
  marketOptions: Array<[string, string]>;
}) {
  const { p_to } = getStoryOccurrencePeriod(new Date(`${today}T00:00:00+09:00`));
  const firstMonth = storyArchiveStart(today).slice(0, 7);
  const lastMonth = p_to.slice(0, 7);
  const month = requestedMonth;
  const [choice, setChoice] = useState<string | null>(null);
  const firstMarketLink = useRef<HTMLAnchorElement>(null);
  const choiceTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (choice) firstMarketLink.current?.focus();
  }, [choice]);
  const [year, monthNumber] = month.split("-").map(Number);
  const byDate = new Map<string, Row[]>();
  const options = marketOptions;
  for (const row of occurrences) {
    if (filter && filter !== row.marketSlug) continue;
    byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]);
  }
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
  const hasDays = days.some((day) => day.inMonth && byDate.has(day.dateIso));

  return (
    <section aria-labelledby="story-calendar-heading" className="mb-5">
      <h2 id="story-calendar-heading" className="font-bold">開催日を選ぶ</h2>
      <p className="mt-1 text-sm text-nicchyo-ink/75">市の名前や開催状況が書かれた日を選ぶと、その日の投稿やお知らせが見られます。</p>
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
          {monthNavigation(-1)}
          <p className="font-bold">{year}年{monthNumber}月</p>
          {monthNavigation(1)}
        </div>
        <details className="mb-2 text-sm">
          <summary className={cn("mx-auto w-fit cursor-pointer rounded-btn px-2 py-2 font-semibold underline underline-offset-4", actionClass)}>
            表示する月を選ぶ
          </summary>
          <nav aria-label="表示月" className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {months.map(({ year, month: n }) => {
              const key = monthKey(year, n);
              return <Link key={key} href={monthHref(key)} prefetch={false}
                aria-current={key === month ? "page" : undefined}
                className={cn("flex min-h-tap items-center justify-center rounded-btn border border-line aria-[current=page]:bg-sun-soft aria-[current=page]:font-bold", actionClass)}>
                {year}年{n}月
              </Link>;
            })}
          </nav>
        </details>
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
              <button key={dateIso} id={`day-${dateIso}`} type="button" aria-label={name} aria-expanded={choice === dateIso} aria-controls={choice === dateIso ? "story-market-choices" : undefined}
                aria-current={dateIso === today ? "date" : undefined} className={cls}
                onClick={(event) => { choiceTrigger.current = event.currentTarget; setChoice(choice === dateIso ? null : dateIso); }}>{body}</button>
            );
          })}
        </div>
        {choice && (
          <section id="story-market-choices" aria-label={`${formatEventDate(choice)}の市`}
            className="mt-3 border-t border-line-warm pt-2"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              choiceTrigger.current?.focus();
              setChoice(null);
            }}>
            <p role="status" className="text-sm font-bold">{formatEventDate(choice)}の市を選ぶ</p>
            <ul>
              {byDate.get(choice)?.map((row, index) => (
                <li key={row.marketId}>
                  <Link ref={index === 0 ? firstMarketLink : undefined} href={href(row)} prefetch={false} className={cn("flex min-h-tap items-center justify-between gap-1 rounded-btn px-2 text-sm font-semibold", actionClass)}>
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
