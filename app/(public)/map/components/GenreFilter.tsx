"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Heart } from "lucide-react";
import { LG_MEDIA_QUERY, useMediaQuery } from "@/lib/hooks/useMediaQuery";

// モバイル（375px基準）でチップ3件が収まり、残りは折りたたむUX判断
const GENRE_PREVIEW_COUNT = 3;

export function GenreFilter({
  categories,
  selected,
  onSelect,
  favoritesActive,
  favoriteCount,
  onToggleFavorites,
  labelFor = (cat: string) => cat,
}: {
  categories: readonly string[];
  selected: string | null;
  onSelect: (cat: string) => void;
  /** お気に入りだけに絞り込んでいるか */
  favoritesActive: boolean;
  /** 0件のときはチップ自体を出さない（初来訪者の画面を増やさないため） */
  favoriteCount: number;
  onToggleFavorites: () => void;
  /** チップに出す表示名。絞り込みの値（categories の文字列）は変えず、見た目だけを差し替える。省略時は値そのまま */
  labelFor?: (cat: string) => string;
}) {
  const isSelectedHidden = selected !== null && categories.indexOf(selected) >= GENRE_PREVIEW_COUNT;
  const [expanded, setExpanded] = useState(isSelectedHidden);
  // PC・ノートPC（lg 以上）は場所に余裕があるので、折りたたまずに全部のジャンルを出し、
  // ＋ ボタンも出さない。スマホは従来どおり、3件＋「＋」で折りたたむ
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const showHidden = isDesktop || expanded;

  useEffect(() => {
    if (isSelectedHidden) setExpanded(true);
  }, [isSelectedHidden]);

  const previewCategories = categories.slice(0, GENRE_PREVIEW_COUNT);
  const hiddenCategories = categories.slice(GENRE_PREVIEW_COUNT);

  function chipClass(cat: string) {
    return `inline-flex min-h-tap shrink-0 items-center whitespace-nowrap rounded-chip border-2 px-4 text-base font-bold shadow-photo transition-all duration-[120ms] ${
      selected === cat
        ? 'border-forest bg-forest text-cream-raised'
        : 'border-cream-raised bg-cream-raised text-forest active:bg-forest-soft'
    }`;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {favoriteCount > 0 && (
        <motion.button
          type="button"
          onClick={onToggleFavorites}
          aria-pressed={favoritesActive}
          className={`flex min-h-tap shrink-0 items-center gap-1.5 whitespace-nowrap rounded-chip border-2 px-4 text-base font-bold shadow-photo transition-all duration-[120ms] ${
            favoritesActive
              ? 'border-favorite-fg bg-favorite-fg text-white'
              : 'border-cream-raised bg-cream-raised text-favorite-fg hover:bg-favorite-bg active:bg-favorite-bg'
          }`}
          whileTap={{ scale: 0.88 }}
        >
          <Heart
            className="h-5 w-5"
            fill={favoritesActive ? 'currentColor' : 'none'}
            aria-hidden
          />
          お気に入り
          <span
            className={`rounded-full px-2 text-sm font-bold ${
              favoritesActive ? 'bg-white/25 text-white' : 'bg-favorite-bg text-favorite-fg'
            }`}
          >
            {favoriteCount}
          </span>
        </motion.button>
      )}
      {previewCategories.map((cat) => (
        <motion.button key={cat} type="button" onClick={() => onSelect(cat)} className={chipClass(cat)} whileTap={{ scale: 0.88 }}>
          {labelFor(cat)}
        </motion.button>
      ))}

      {/* 展開中の追加チップ（アニメ付き） */}
      <AnimatePresence initial={false}>
        {showHidden && hiddenCategories.map((cat, i) => (
          <motion.button
            key={cat}
            type="button"
            onClick={() => onSelect(cat)}
            className={chipClass(cat)}
            initial={{ opacity: 0, scale: 0.82, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.82, y: -4 }}
            transition={{ duration: 0.18, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] }}
          >
            {labelFor(cat)}
          </motion.button>
        ))}
      </AnimatePresence>

      {/* ＋ / × トグルボタン（チップと同列・オレンジ）。全部見えている PC では要らない */}
      {!isDesktop && (
        <motion.button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'ジャンルを閉じる' : 'ジャンルをもっと見る'}
          className="flex h-tap w-tap shrink-0 items-center justify-center rounded-full bg-sun text-forest-deep shadow-photo active:scale-90"
          animate={{ rotate: expanded ? 45 : 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          whileTap={{ scale: 0.88 }}
        >
          <svg width="20" height="20" viewBox="0 0 10 10" fill="none" aria-hidden>
            <path d="M5 1v8M1 5h8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </motion.button>
      )}
    </div>
  );
}
