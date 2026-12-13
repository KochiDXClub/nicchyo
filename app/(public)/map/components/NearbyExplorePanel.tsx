'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { motion, useDragControls, useReducedMotion } from 'framer-motion';
import { useCategories } from '@/lib/categories/CategoryContext';
import { categoryKey, resolveCategory } from '@/lib/categories/catalog';
import { cn } from '@/lib/utils/cn';
import { getShopCategoryColor } from '../config/shopCategories';
import type { NearbyViewportSummary } from '../utils/viewportSummary';
import type { NearbyRecommendationReason } from '../utils/nearbyRecommendations';

export type NearbyRecommendedShop = {
  shopId: number;
  name: string;
  category?: string;
  imageUrl?: string;
  reason: NearbyRecommendationReason;
};

const PRIMARY_CATEGORIES = 2;
const FILTER_CLASS = 'flex min-h-tap w-full items-center gap-2 rounded-chip border px-3 py-1 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep';

export default function NearbyExplorePanel({ summary, recommendations, areaShops, onSelectShop, onGenreFilter, onClose }: {
  summary: NearbyViewportSummary;
  recommendations: NearbyRecommendedShop[];
  areaShops: NearbyRecommendedShop[];
  onSelectShop: (shopId: number) => void;
  onGenreFilter?: (genre: string | null, shopIds: number[]) => void;
  onClose: () => void;
}) {
  const categories = useCategories();
  const [selected, setSelected] = useState<string | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const panelTitle = useId();
  const opener = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const shopButtons = useRef(new Map<number, HTMLButtonElement>());
  const focusNextShop = useRef(false);
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();
  const areaLabel = summary.chomeLabels.length ? `${summary.chomeLabels.join('・')}のあたり` : 'このあたり';

  const genre = summary.genres.find(({ category }) => category === selected);
  const matchingIds = genre ? new Set(genre.shopIds) : null;
  const recommendedIds = new Set(recommendations.map(({ shopId }) => shopId));
  const shops = matchingIds
    ? areaShops.filter(({ shopId }) => matchingIds.has(shopId))
    : [...recommendations, ...areaShops.filter(({ shopId }) => !recommendedIds.has(shopId))];
  const nextShopId = shops[1]?.shopId;
  const visibleShops = showMore ? shops : shops.slice(0, 1);

  const colorFor = (name: string) => {
    const category = resolveCategory(name, categories);
    return getShopCategoryColor(category ? categoryKey(category) : name);
  };
  const select = (category: string | null) => {
    const next = selected === category ? null : category;
    if (category === null) setShowMore(false);
    if (next === selected) return;
    setSelected(next);
    setShowMore(false);
    const index = summary.genres.findIndex((entry) => entry.category === next);
    if (index >= PRIMARY_CATEGORIES) setShowCategories(true);
    onGenreFilter?.(next, summary.genres[index]?.shopIds ?? []);
  };

  useEffect(() => {
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (opener.current?.isConnected && document.activeElement === document.body) {
        opener.current.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    if (showMore && focusNextShop.current && nextShopId !== undefined) {
      focusNextShop.current = false;
      shopButtons.current.get(nextShopId)?.focus();
    }
  }, [showMore, nextShopId]);

  let offset = 0;
  const segments = summary.genres.map(({ category, count }) => {
    const size = count / summary.totalCount * 100;
    const segment = { category, size, offset };
    offset += size;
    return segment;
  });
  const filterButton = (category: string | null, count: number) => (
    <button
      key={category}
      type="button"
      aria-pressed={selected === category}
      className={cn(FILTER_CLASS, selected === category ? 'border-nicchyo-ink/30 bg-sun-soft font-bold' : 'border-line bg-white')}
      onClick={() => select(category)}
    >
      {category && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorFor(category) }} />}
      <span className="min-w-0 flex-1 break-words">{category ?? 'すべて'}</span>
      <span className="shrink-0 text-xs tabular-nums">{count}店</span>
    </button>
  );

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1300]">
      <motion.section
        role="dialog"
        aria-labelledby={panelTitle}
        className="pointer-events-auto relative mx-auto flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-t-sheet border border-line bg-nicchyo-base text-nicchyo-ink shadow-float"
        initial={reduceMotion ? false : { opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.25 }}
        onDragEnd={(_, info) => { if (info.offset.y > 56 || info.velocity.y > 500) onClose(); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
      >
        <div
          aria-hidden
          className="flex shrink-0 touch-none cursor-grab justify-center py-3"
          onPointerDown={(event) => dragControls.start(event)}
        >
          <span className="h-1 w-9 rounded-full bg-nicchyo-ink/25" />
        </div>
        <button ref={closeButton} type="button" aria-label="閉じる" onClick={onClose}
          className="absolute right-2 top-2 z-10 grid size-10 place-items-center rounded-full border border-line bg-white focus-visible:ring-2 focus-visible:ring-leaf-deep">
          <X className="size-4" aria-hidden />
        </button>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-5 sm:px-5">
          <h2 id={panelTitle} className="mb-3 pr-12 font-bold leading-snug">{areaLabel}</h2>
          {summary.totalCount > 0 ? (
            <>
              <div className="flex items-start gap-3">
                <div className="relative mt-1 grid size-24 shrink-0 place-items-center">
                  <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
                    {segments.map(({ category, size, offset }) => (
                      <circle
                        key={category}
                        cx="50" cy="50" r="40" pathLength="100" fill="none"
                        stroke={colorFor(category)}
                        strokeWidth={selected === category ? 18 : 14}
                        strokeOpacity={selected && selected !== category ? 0.38 : 1}
                        strokeDasharray={`${size} 100`}
                        strokeDashoffset={-offset}
                        className="cursor-pointer"
                        onClick={() => select(category)}
                      />
                    ))}
                  </svg>
                  <span className="pointer-events-none relative text-lg font-bold tabular-nums">{summary.totalCount}<span className="ml-0.5 text-xs">店</span></span>
                </div>
                <div className="grid min-w-0 flex-1 gap-1" aria-label="カテゴリで絞る" role="group">
                  {filterButton(null, summary.totalCount)}
                  {summary.genres.filter(({ category }, index) => showCategories || index < PRIMARY_CATEGORIES || category === selected).map(({ category, count }) => filterButton(category, count))}
                  {summary.genres.length > PRIMARY_CATEGORIES && (
                    <button type="button" aria-expanded={showCategories} onClick={() => setShowCategories(!showCategories)} className="min-h-tap text-left text-xs underline underline-offset-4">
                      {showCategories ? 'カテゴリをたたむ' : 'ほかのカテゴリ'}
                    </button>
                  )}
                </div>
              </div>
              <h3 className="mb-2 mt-4 text-sm font-bold">{selected ? `${selected}のお店` : 'このへんのお店'}</h3>
              <ul className="grid gap-2">
                {visibleShops.map((shop) => (
                  <li key={shop.shopId}>
                    <button type="button" ref={(node) => { if (node) shopButtons.current.set(shop.shopId, node); else shopButtons.current.delete(shop.shopId); }}
                      className="flex w-full items-center gap-3 rounded-card border border-line bg-white p-2 text-left focus-visible:ring-2 focus-visible:ring-leaf-deep"
                      onClick={() => onSelectShop(shop.shopId)}>
                      {shop.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="size-16 shrink-0 rounded-btn bg-sun-soft object-cover" src={shop.imageUrl} alt="" loading="lazy" draggable={false} />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-bold">{shop.name}</span>
                        <span className="mt-1 flex items-center gap-1 text-xs">
                          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorFor(shop.category || 'その他') }} />
                          {shop.category || 'その他'}
                        </span>
                        {shop.reason === 'favorite' && <span className="mt-1 block text-xs">お気に入り</span>}
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
              {!showMore && shops.length > 1 && (
                <button type="button" className="mx-auto flex min-h-tap items-center gap-1 px-3 text-sm underline underline-offset-4"
                  onClick={() => { focusNextShop.current = true; setShowMore(true); }}>
                  もっと見る <ChevronRight aria-hidden className="size-4" />
                </button>
              )}
            </>
          ) : <p className="py-4 text-sm">この範囲にお店はありません。</p>}
        </div>
      </motion.section>
    </div>
  );
}
