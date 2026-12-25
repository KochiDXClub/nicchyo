"use client";

import { useMemo } from "react";
import MarketMonthCalendar from "@/app/components/market/MarketMonthCalendar";
import { Badge } from "@/components/ui";
import type { MarketEvent } from "@/app/api/admin/events/route";
import { toPublicEvent } from "./EventRow";

type Props = {
  events: MarketEvent[];
  days: { market_date: string; status: string }[];
  /** 日を開いて、その日曜の一覧カードを開きにいく */
  onOpenDay: (dateIso: string) => void;
};

/**
 * 運営の画面で使う月カレンダー。見た目は来訪者向けと同じ共通部品で、
 * 運営だけ「公開中・非公開」の印と「この日のカードを開く」ボタンを足す。
 */
export default function AdminMonthCalendar({ events, days, onOpenDay }: Props) {
  const monthEvents = useMemo(
    () => events.map((event) => ({ ...toPublicEvent(event), is_published: event.is_published })),
    [events]
  );
  return (
    <MarketMonthCalendar
      events={monthEvents}
      days={days}
      onOpenDay={onOpenDay}
      // 管理画面の面に影は付けない。間隔は AdminPage が取る
      className="mb-0 shadow-none"
      renderEventStatus={(event) => (
        <Badge variant={event.is_published ? "good" : "neutral"}>
          {event.is_published ? "公開中" : "非公開"}
        </Badge>
      )}
    />
  );
}
