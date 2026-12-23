"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, HelpCircle, Minus } from "lucide-react";
import { Button } from "@/components/ui";

const badges = {
  confirmed: {
    Icon: Check,
    tone: "bg-status-good-bg text-status-good-fg ring-status-good-line",
    ja: "出店予定です（お店が確認）",
    en: "Planning to attend (confirmed by the shop).",
  },
  unconfirmed: {
    Icon: HelpCircle,
    tone: "bg-nicchyo-base text-nicchyo-muted ring-line",
    ja: "この日の出店は、まだ確認できていません",
    en: "Attendance for this date is not confirmed yet.",
  },
  closed: {
    Icon: Minus,
    tone: "bg-status-critical-bg text-status-critical-fg ring-status-critical-line",
    ja: "この日はお休みです",
    en: "This shop will not attend on this date.",
  },
};

export function ShopAttendanceBadge({
  status,
  date,
  marketName,
  locale = "ja",
  marketClosed = false,
}: {
  status: keyof typeof badges;
  date: string;
  marketName: string;
  locale?: "ja" | "en";
  marketClosed?: boolean;
}) {
  const { Icon, tone, [locale]: shopMessage } = badges[status];
  const message = marketClosed ? (locale === "ja" ? "この日の市は中止・休市です" : "This market is closed on this date.") : shopMessage;
  const occurrenceId = `${date}:${marketName}:${status}`;
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === occurrenceId;
  const root = useRef<HTMLSpanElement>(null);
  const popupId = useId();
  // YYYY-MM-DD is a market-local calendar date, not the device's instant.
  const day = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "medium" }).format(
    new Date(`${date}T00:00:00Z`)
  );
  const occurrence = locale === "ja" ? `${day}の${marketName}` : `${marketName}, ${day}`;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpenFor(null);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [open]);

  return (
    <span ref={root} className="relative inline-flex shrink-0">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${occurrence}：${message}`}
        aria-expanded={open}
        aria-controls={popupId}
        onClick={(event) => {
          event.stopPropagation();
          setOpenFor(open ? null : occurrenceId);
        }}
        onBlur={() => setOpenFor(null)}
        onKeyDown={(event) => {
          if (!open || event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          setOpenFor(null);
        }}
      >
        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-chip ring-1 ${tone}`}>
          <Icon aria-hidden="true" className="h-4 w-4" />
        </span>
      </Button>
      <span
        id={popupId}
        hidden={!open}
        className="absolute right-0 top-full z-20 w-48 max-w-[calc(100vw-2rem)] rounded-tile border border-line bg-white p-2 text-left text-xs leading-relaxed text-nicchyo-ink shadow-md"
      >
        <span className="block font-bold">{occurrence}</span>
        {message}
      </span>
    </span>
  );
}
