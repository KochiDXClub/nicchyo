import { useMemo, useState } from "react";
import { FilterChip, adminChipRowClass } from "@/components/admin";
import { getCategoryPresentation, normalizeCategory, type MarketEventCategory } from "@/lib/market/calendar";
import { getCategoryIcon } from "@/lib/market/categoryIcons";
import type { MarketEvent } from "@/app/api/admin/events/route";
import { CATEGORY_OPTIONS } from "./useAdminEvents";
import { CalendarDisclosure } from "./CalendarDisclosure";

/**
 * 過去の投稿を種別ごとに絞り込んで選べるUI。
 *
 * 出店者側の「そのまま再投稿」とは異なり、選択しても即座には投稿されない。
 * あくまでフォームへの下書き反映にとどめ、投稿前に必ず内容を確認・編集
 * できるようにする（雨天中止のお知らせのように繰り返しがちな投稿でも、
 * 日付や状況は毎回違うため）。
 */
export function HistoryTemplatePicker({
  events,
  onSelect,
}: {
  events: MarketEvent[];
  onSelect: (event: MarketEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<MarketEventCategory | "all">("all");

  const filtered = useMemo(
    () =>
      categoryFilter === "all"
        ? events
        : events.filter((e) => normalizeCategory(e.category) === categoryFilter),
    [events, categoryFilter]
  );

  // 履歴が無い（初めての利用）ときは出しても意味がないので出さない
  if (events.length === 0) return null;

  return (
    <CalendarDisclosure
      label="過去の投稿から下書きを作る（任意）"
      open={open}
      onToggle={() => setOpen(!open)}
    >
      <div role="group" aria-label="種別で絞り込む" className={adminChipRowClass}>
        <FilterChip active={categoryFilter === "all"} onClick={() => setCategoryFilter("all")}>
          すべて
        </FilterChip>
        {CATEGORY_OPTIONS.map((option) => {
          const { label } = getCategoryPresentation(option.value);
          const Icon = getCategoryIcon(option.value);
          return (
            <FilterChip
              key={option.value}
              active={categoryFilter === option.value}
              onClick={() => setCategoryFilter(option.value)}
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </span>
            </FilterChip>
          );
        })}
      </div>

      {/* スマホでは内側でスクロールさせない（画面全体を1つのスクロールにする） */}
      <div className="mt-3 space-y-2 sm:max-h-64 sm:overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="py-4 text-center text-xs text-nicchyo-ink/70">該当する投稿がありません</p>
        ) : (
          filtered.map((event) => {
            const category = normalizeCategory(event.category);
            const { label } = getCategoryPresentation(category);
            const Icon = getCategoryIcon(category);
            return (
              <button
                key={event.id}
                type="button"
                onClick={() => onSelect(event)}
                className="flex min-h-tap w-full items-center gap-3 rounded-btn bg-white px-3 py-2 text-left ring-1 ring-inset ring-line transition-colors hover:bg-nicchyo-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink"
              >
                {event.image_url ? (
                  // 履歴一覧の小さなプレビューなので next/image の最適化は不要
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={event.image_url}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-btn object-cover"
                  />
                ) : (
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn bg-nicchyo-ink/5 text-nicchyo-ink/70"
                    aria-hidden="true"
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-nicchyo-ink">{event.title}</p>
                  <p className="text-xs text-nicchyo-ink/70">
                    {label} ・ {event.event_date}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </CalendarDisclosure>
  );
}
