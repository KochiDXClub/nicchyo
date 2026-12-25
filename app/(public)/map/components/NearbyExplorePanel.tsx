'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { motion, useDragControls, useReducedMotion } from 'framer-motion';
import { useCategories } from '@/lib/categories/CategoryContext';
import { categoryKey, resolveCategory } from '@/lib/categories/catalog';
import { getShopCategoryColor } from '../config/shopCategories';
import { chomeLabelFor } from '@/lib/market/chomeLabel';
import { DEFAULT_LOCALE } from '@/lib/i18n/config';
import { useLocale, useT } from '@/lib/i18n/LocaleContext';
import type { NearbyViewportSummary } from '../utils/viewportSummary';

export type NearbyAreaShop = {
  shopId: number;
  name: string;
  category?: string;
  imageUrl?: string;
};

export default function NearbyExplorePanel({ summary, areaShops, onSelectShop, onGenreFilter, onClose, onFocusFallback }: {
  summary: NearbyViewportSummary;
  areaShops: NearbyAreaShop[];
  onSelectShop: (shopId: number) => void;
  onGenreFilter?: (genre: string | null, shopIds: number[]) => void;
  onClose: () => void;
  onFocusFallback?: () => void;
}) {
  const categories = useCategories();
  const locale = useLocale();
  const t = useT();
  // 英語表示のときだけ、ジャンル名を英語にする（運営の英語名 → 辞書 → 日本語の順）。絞り込みの値は日本語名のまま
  const categoryLabel = (name: string) =>
    locale === DEFAULT_LOCALE ? name : resolveCategory(name, categories)?.name_en || t(name);
  const [selected, setSelected] = useState<string | null>(null);
  const panelTitle = useId();
  const panel = useRef<HTMLElement>(null);
  const [overviewHeight, setOverviewHeight] = useState<number>();
  const opener = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const categoryButtons = useRef(new Map<string, HTMLButtonElement>());
  const originCategory = useRef<string | null>(null);
  const categoryScrollTop = useRef(0);
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();
  const areaLabel = summary.chomeLabels.length
    ? t('{area}のあたり').replace('{area}', summary.chomeLabels.map((label) => chomeLabelFor(label, locale)).join('・'))
    : t('このあたり');

  const genre = summary.genres.find(({ category }) => category === selected);
  const CenterLabel = genre ? motion.h2 : motion.div;
  const matchingIds = new Set(genre?.shopIds ?? []);
  const shops = genre ? areaShops.filter(({ shopId }) => matchingIds.has(shopId)) : [];

  const colorFor = (name: string) => {
    const category = resolveCategory(name, categories);
    return getShopCategoryColor(category ? categoryKey(category) : name);
  };

  const openCategory = (category: string, shopIds: number[]) => {
    if (genre?.category === category) return;
    originCategory.current = category;
    if (!genre) {
      // 一覧の件数が変わっても、パネル上端とドーナツの位置を保つ。
      setOverviewHeight(panel.current?.getBoundingClientRect().height || undefined);
      categoryScrollTop.current = scrollArea.current?.scrollTop ?? 0;
    }
    setSelected(category);
    onGenreFilter?.(category, shopIds);
  };

  const goBack = () => {
    setSelected(null);
    onGenreFilter?.(null, []);
  };

  useEffect(() => {
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (document.activeElement !== document.body) return;
      if (opener.current?.isConnected && opener.current.tabIndex >= 0 && !opener.current.closest('[aria-hidden="true"]')) {
        opener.current.focus({ preventScroll: true });
      } else {
        onFocusFallback?.();
      }
    };
  }, [onFocusFallback]);

  useEffect(() => {
    if (selected !== null) {
      title.current?.focus({ preventScroll: true });
    } else if (originCategory.current !== null) {
      if (scrollArea.current) scrollArea.current.scrollTop = categoryScrollTop.current;
      (categoryButtons.current.get(originCategory.current) ?? closeButton.current)?.focus({ preventScroll: true });
      originCategory.current = null;
    }
  }, [selected]);

  let offset = 0;
  const segments = summary.genres.map(({ category, count, shopIds }) => {
    const size = summary.totalCount > 0 ? count / summary.totalCount * 100 : 0;
    const segment = { category, size, offset, shopIds };
    offset += size;
    return segment;
  });

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1300]">
      <motion.section
        ref={panel}
        style={genre ? { height: overviewHeight } : undefined}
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
        onDragEnd={(_, info) => { if (info.offset.y > 56 || info.velocity.y > 500) (genre ? goBack : onClose)(); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            (genre ? goBack : onClose)();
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
        <div className="flex h-tap shrink-0 items-center px-3 sm:px-5">
          {genre ? (
            <button type="button" onClick={goBack} aria-label={t('カテゴリに戻る')}
              className="inline-flex min-h-tap items-center gap-1 rounded-btn pr-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep">
              <ChevronLeft aria-hidden className="size-4 shrink-0" /> {t('カテゴリ')}
            </button>
          ) : (
            <>
              <button ref={closeButton} type="button" aria-label={t('閉じる')} onClick={onClose}
                className="absolute right-2 top-2 z-10 grid size-tap place-items-center rounded-full border border-line bg-white focus-visible:ring-2 focus-visible:ring-leaf-deep">
                <X className="size-4" aria-hidden />
              </button>
              <h2 id={panelTitle} className="line-clamp-2 pr-12 font-bold leading-snug">{areaLabel}</h2>
            </>
          )}
        </div>
        <div ref={scrollArea} className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-5 [overflow-anchor:none] [scrollbar-gutter:stable_both-edges] sm:px-5">
          {summary.totalCount > 0 && (
            <div className="relative mx-auto my-2 grid size-36 shrink-0 place-items-center sm:size-40">
              <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
                {segments.map(({ category, size, offset, shopIds }) => {
                  const highlighted = genre?.category === category;
                  return (
                    <circle key={category} cx="50" cy="50" r="40" pathLength="100" fill="none"
                      stroke={colorFor(category)} strokeWidth={highlighted ? 19 : 16}
                      strokeOpacity={genre && !highlighted ? 0.3 : 1}
                      strokeDasharray={`${size} 100`} strokeDashoffset={-offset}
                      className="cursor-pointer motion-safe:transition-[stroke-width,stroke-opacity] motion-safe:duration-300 motion-safe:ease-out"
                      onClick={() => openCategory(category, shopIds)} />
                  );
                })}
              </svg>
              <CenterLabel key={genre ? `category:${genre.category}` : 'all'}
                ref={genre ? title : undefined}
                id={genre ? panelTitle : undefined}
                tabIndex={genre ? -1 : undefined}
                initial={reduceMotion ? false : { opacity: 0.65, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
                className="pointer-events-none relative flex w-[56%] flex-col items-center gap-0.5 text-center outline-none">
                <span className="line-clamp-2 break-all text-xs font-semibold leading-tight">{genre ? categoryLabel(genre.category) : t('すべて')}</span>
                <span className="whitespace-nowrap text-xl font-bold leading-none tabular-nums">
                  {genre?.count ?? summary.totalCount}<span className="ml-0.5 text-xs">{t('店')}</span>
                </span>
              </CenterLabel>
            </div>
          )}
          {genre ? (
            shops.length > 0 ? (
              <ul className="grid gap-2 pt-3" aria-label={t('{category}のお店').replace('{category}', categoryLabel(genre.category))}>
                {shops.map((shop) => (
                  <li key={shop.shopId}>
                    <button type="button"
                      className="flex min-h-tap w-full items-center gap-3 rounded-card border border-line bg-white p-2 text-left focus-visible:ring-2 focus-visible:ring-leaf-deep"
                      onClick={() => onSelectShop(shop.shopId)}>
                      {shop.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="size-14 shrink-0 rounded-btn bg-sun-soft object-cover" src={shop.imageUrl} alt="" loading="lazy" draggable={false} />
                      )}
                      <span className="min-w-0 flex-1 break-words text-sm font-bold">{shop.name}</span>
                      <ChevronRight aria-hidden className="size-4 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="py-4 text-sm">{t('このカテゴリに表示できるお店はありません。')}</p>
          ) : summary.totalCount > 0 ? (
            <>
              <h3 className="mb-2 text-sm font-bold">{t('カテゴリからお店を探す')}</h3>
              <ul className="grid grid-cols-2 gap-1.5">
                {summary.genres.map(({ category, count, shopIds }) => (
                  <li key={category} className="min-w-0">
                    <button type="button"
                      ref={(node) => { if (node) categoryButtons.current.set(category, node); else categoryButtons.current.delete(category); }}
                      className="flex min-h-tap w-full items-center gap-1 rounded-btn border border-line bg-white px-2 py-1 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-deep"
                      onClick={() => openCategory(category, shopIds)}>
                      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorFor(category) }} />
                      <span className="min-w-0 flex-1 break-words font-semibold">{categoryLabel(category)}</span>
                      <span className="shrink-0 tabular-nums">{t('{count}店').replace('{count}', String(count))}</span>
                      <ChevronRight aria-hidden className="size-3 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="py-4 text-sm">{t('この範囲にお店はありません。')}</p>}
        </div>
      </motion.section>
    </div>
  );
}
