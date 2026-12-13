"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CategoryArt, FavoriteHeartButton } from "@/components/ui";
import { MAP_QUIET_CONTROL_CLASS } from "./mapControlStyles";

/**
 * B案：カテゴリーは1つのボタンにまとめる。
 * 「カテゴリーで絞る」をタップすると、縦に選択肢が出る。選ぶと絞り込み、
 * 絞り込み中は「カテゴリー名 ✕」を出し、✕ で解除できる。
 */
export function GenreFilter({
  categories,
  selected,
  onSelect,
  favoritesActive,
  favoriteCount,
  onToggleFavorites,
  labelFor = (cat: string) => cat,
  trailing,
}: {
  categories: readonly string[];
  selected: string | null;
  /** 同じ値をもう一度渡すと解除になる（親の onSelect が切り替えを担う） */
  onSelect: (cat: string) => void;
  /** お気に入りだけに絞り込んでいるか */
  favoritesActive: boolean;
  /** 0件のときはお気に入りのチップ自体を出さない（初来訪者の画面を増やさないため） */
  favoriteCount: number;
  onToggleFavorites: () => void;
  /** 表示名。絞り込みの値（categories の文字列）は変えず、見た目だけを差し替える。省略時は値そのまま */
  labelFor?: (cat: string) => string;
  /** カテゴリーの右（同じ行）に並べる操作。おでかけボタンなど */
  trailing?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();

  // 開いているあいだ、外側をタップ・Escで閉じる
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node))
        setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="flex flex-wrap items-center gap-1.5">
      {favoriteCount > 0 && (
        <FavoriteHeartButton
          label="お気に入り"
          pressed={favoritesActive}
          count={favoriteCount}
          onClick={onToggleFavorites}
        />
      )}

      {/* 絞り込み中は、カテゴリー名と ✕（解除）を出す */}
      {selected !== null && (
        <span className="flex min-h-[2.5rem] shrink-0 items-center gap-1 whitespace-nowrap rounded-chip border border-line bg-sun py-0.5 pl-3 pr-0.5 text-sm font-bold text-nicchyo-ink shadow-chip">
          {labelFor(selected)}
          <button
            type="button"
            onClick={() => onSelect(selected)}
            aria-label={`${labelFor(selected)}の絞り込みを解除`}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-nicchyo-ink"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden
            >
              <path
                d="M1 1l10 10M11 1L1 11"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </span>
      )}

      {/* 絞り込み中は出さない（カテゴリー名と ✕ だけを見せる） */}
      {selected === null && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={dialogId}
          className={MAP_QUIET_CONTROL_CLASS}
        >
          カテゴリーで絞る
          <span aria-hidden className="text-sm">
            {open ? "▴" : "▾"}
          </span>
        </button>
      )}

      {trailing}

      {/* 選択肢は縦に開く（ボタンの下へ押し出して出す。重なりを作らない） */}
      {open && selected === null && (
        <div
          id={dialogId}
          role="dialog"
          aria-label="カテゴリーで絞る"
          className="flex w-full flex-col gap-1 rounded-card border border-line bg-white p-2 shadow-card"
        >
          {categories.map((cat) => {
            const isOn = selected === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={isOn}
                onClick={() => {
                  onSelect(cat);
                  setOpen(false);
                }}
                className={`flex min-h-tap items-center gap-2 rounded-chip px-2 text-left text-base font-bold text-nicchyo-ink ${
                  isOn ? "bg-sun" : "bg-transparent"
                }`}
              >
                <CategoryArt category={cat} className="h-9 w-9 shrink-0" />
                {labelFor(cat)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
