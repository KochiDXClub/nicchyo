"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronRight } from "lucide-react";
import { formatEventDate } from "@/lib/market/calendar";
import type { IntentionSeason } from "@/lib/vendor/intention";
import { cn } from "@/lib/utils/cn";

type SeasonSummary = { season: IntentionSeason | null; answered: boolean };

/** Render only when the authorised vendor has an open survey. Not part of the weekly actions. */
export default function VendorSeasonInvitation({ className }: { className?: string }) {
  const [summary, setSummary] = useState<SeasonSummary | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/vendor/intention?view=summary", { credentials: "same-origin", signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<SeasonSummary> : null)
      .then((result) => {
        if (!controller.signal.aborted) setSummary(result);
      })
      .catch(() => {
        // A temporary survey failure must not block the weekly tasks.
      });
    return () => controller.abort();
  }, []);

  if (!summary?.season) return null;

  return (
    <Link
      href="/vendor/intention"
      className={cn("flex min-h-16 items-center gap-3 rounded-card border border-amber-200 bg-white/85 p-3 text-amber-900 shadow-card hover:bg-amber-50", className)}
    >
      <CalendarClock size={22} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold">来季の出店について</span>
        <span className="block text-base font-bold">{summary.answered ? "回答を確認・変更する" : "出店場所の希望を答える"}</span>
        <span className="block text-xs">締切：{formatEventDate(summary.season.closesOn)}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
    </Link>
  );
}
