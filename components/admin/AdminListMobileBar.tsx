"use client";

import { useId } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown, SlidersHorizontal } from "lucide-react";
import { AdminButton } from "./AdminButton";
import type { SortDirection } from "./desktop/SortableTableHeader";
import { cn } from "@/lib/utils/cn";

/**
 * スマホ幅の一覧の上に置く、1段だけの帯（docs/ADMIN_UI.md「スマホの一覧」）。
 *
 * 「表示中をすべて選択」・件数・「絞り込み・並び順」の開閉を1行にまとめ、
 * 並び順と副フィルター（代表者・カテゴリーなど）は開いたときだけ出す。
 * スマホでは一覧そのものを画面の主役にするため、操作の段を増やさない。
 *
 * 副フィルターはページ側で1回だけ描き、`filtersOpen` を使って
 * `filtersOpen ? "flex" : "hidden"` と `sm:flex` を付ける（PC では常に出す）。
 * `filtersId` をその要素の id にすると、開閉ボタンの aria-controls がつながる。
 */
export function AdminListMobileBar({
  selectAll,
  countLabel,
  sort,
  filtersOpen,
  onToggleFilters,
  filtersId,
  activeFilterCount = 0,
  toggleLabel = "絞り込み・並び順",
}: {
  selectAll: { checked: boolean; onChange: () => void; disabled?: boolean };
  /** 「300件」「307人」など。読み上げでも変化が伝わるよう aria-live を付けて出す */
  countLabel: string;
  sort: {
    options: readonly { value: string; label: string }[];
    value: string;
    direction: SortDirection;
    /** 同じ値を渡すと並び順が反転する（useSortableData の handleSort と同じ） */
    onSort: (key: string) => void;
  };
  filtersOpen: boolean;
  onToggleFilters: () => void;
  /** 副フィルターの要素の id。無ければ開閉ボタンは並び順だけを開く */
  filtersId?: string;
  /** 初期値から変えている副フィルターの数。閉じていても絞り込み中だと分かるようにボタンに出す */
  activeFilterCount?: number;
  toggleLabel?: string;
}) {
  const panelId = useId();
  const sortId = useId();
  const controls = [panelId, filtersId].filter(Boolean).join(" ");

  return (
    <div className="mb-3 shrink-0 text-sm text-nicchyo-ink/70 sm:hidden">
      <div className="flex items-center gap-2">
        <label className="flex min-h-tap items-center gap-2">
          <input
            type="checkbox"
            checked={selectAll.checked}
            onChange={selectAll.onChange}
            disabled={selectAll.disabled}
            className="h-5 w-5 accent-nicchyo-ink"
          />
          すべて選択
        </label>
        <span aria-live="polite" className="tabular-nums">
          {countLabel}
        </span>
        <AdminButton
          variant="ghost"
          size="sm"
          className="ml-auto -mr-2"
          aria-expanded={filtersOpen}
          aria-controls={controls}
          onClick={onToggleFilters}
          icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
        >
          {toggleLabel}
          {activeFilterCount > 0 && (
            <span className="rounded-chip bg-nicchyo-ink px-1.5 text-white tabular-nums">
              {activeFilterCount}
              <span className="sr-only">件の絞り込み中</span>
            </span>
          )}
          <ChevronDown
            className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", filtersOpen && "rotate-180")}
            aria-hidden="true"
          />
        </AdminButton>
      </div>

      {/* hidden 属性ではなくクラスで隠す（hidden 属性は flex クラスに負けて消えないため） */}
      <div id={panelId} className={cn(filtersOpen ? "flex" : "hidden", "mt-2 items-center gap-2")}>
        <label htmlFor={sortId} className="shrink-0">
          並び順
        </label>
        <select
          id={sortId}
          value={sort.value}
          onChange={(event) => sort.onSort(event.target.value)}
          className="min-h-tap min-w-0 flex-1 rounded-btn bg-white px-3 text-sm text-nicchyo-ink ring-1 ring-inset ring-nicchyo-ink/55 focus:outline-none focus:ring-2 focus:ring-nicchyo-ink"
        >
          {sort.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <AdminButton
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sort.onSort(sort.value)}
          aria-label={sort.direction === "asc" ? "昇順。押すと降順にする" : "降順。押すと昇順にする"}
          icon={
            sort.direction === "asc" ? (
              <ArrowUpNarrowWide className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ArrowDownWideNarrow className="h-4 w-4" aria-hidden="true" />
            )
          }
        >
          {sort.direction === "asc" ? "昇順" : "降順"}
        </AdminButton>
      </div>
    </div>
  );
}

/**
 * スマホ幅で絞り込みのピルを1行に並べ、はみ出した分は横にスクロールさせるクラス。
 * PC 幅では折り返す。ピルが何段にも積み上がって一覧を押し下げないようにする。
 */
export const adminChipRowClass =
  "-mx-4 -my-1 flex min-w-0 flex-nowrap gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:my-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:py-0";
