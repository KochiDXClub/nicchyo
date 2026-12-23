'use client';

/**
 * SearchResultsSheet
 *
 * 店舗検索 / AI おすすめの結果一覧を出すボトムシート。
 * ふだんは件数のバッジピルだけを出し、タップで一覧が開く。行をタップするとその店へ寄る。
 * Leaflet 版・MapLibre 版で共用するため、地図は MapCamera だけを使う。
 */

import Link from 'next/link';
import { shopCategoryLabel } from "@/lib/i18n/shopTranslation";
import { useT } from "@/lib/i18n/LocaleContext";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Shop } from '../data/shops';
import type { MapCamera } from '../types/mapCamera';
import { getShopPreviewImage } from '../../../../lib/shopImages';
import { pickMatchingProducts, splitSearchTerms, SEARCH_PRODUCT_PREVIEW_LIMIT } from '@/lib/search/searchMatch';

export function SpotlightCountdownBar({ shopId }: { shopId: number }) {
  return (
    <div
      key={shopId}
      className="pointer-events-none absolute left-0 right-0 top-0 z-[1200] h-1 overflow-hidden"
    >
      <div className="h-full w-full origin-left bg-amber-400 opacity-80"
        style={{ animation: "spotlight-drain 2s linear forwards" }}
      />
    </div>
  );
}

/** 行に並べる写真: 店の写真（メイン→追加）のあとに、検索で一致した商品の写真。重複は除き、最大 6 枚 */
function buildRowPhotos(shop: Shop, matchedProducts: string[]): string[] {
  const shopPhotos = [getShopPreviewImage(shop), ...(shop.images?.additional ?? [])];
  const productPhotos = matchedProducts
    .map((name) => shop.productDetails?.find((detail) => detail.name === name)?.imageUrl)
    .filter((url): url is string => Boolean(url));
  const urls = [...shopPhotos, ...productPhotos].filter((url): url is string => Boolean(url));
  return Array.from(new Set(urls)).slice(0, 6);
}

// ===== Search results bottom sheet =====
export default function SearchResultsSheet({
  shops,
  searchShopIds,
  map,
  onClearSearch,
  badgeBottom,
  highlightQuery = '',
}: {
  shops: Shop[];
  searchShopIds: number[];
  map: MapCamera | null;
  onClearSearch?: () => void;
  badgeBottom?: string;
  /** 検索バーの語。店名・商品名の一致部分を強調し、一致した商品を店の下に出す */
  highlightQuery?: string;
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const searchTerms = useMemo(() => splitSearchTerms(highlightQuery), [highlightQuery]);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartY = useRef<number | null>(null);

  const searchShopSet = useMemo(() => new Set(searchShopIds), [searchShopIds]);
  const searchShops = useMemo(() => {
    const firstShopById = new Map<number, Shop>();
    shops.forEach((shop) => {
      if (searchShopSet.has(shop.id) && !firstShopById.has(shop.id)) {
        firstShopById.set(shop.id, shop);
      }
    });

    const orderedUniqueIds = Array.from(new Set(searchShopIds));
    return orderedUniqueIds
      .map((id) => firstShopById.get(id))
      .filter((shop): shop is Shop => Boolean(shop));
  }, [shops, searchShopIds, searchShopSet]);

  // 検索結果が変わったらシートを閉じる
  useEffect(() => {
    setIsOpen(false);
    setFocusedId(null);
  }, [searchShopIds]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const handleRowTap = useCallback((shop: Shop) => {
    if (!map) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setFocusedId(shop.id);
    map.flyTo([shop.lat, shop.lng], map.getMaxZoom(), { animate: true, duration: 0.8, easeLinearity: 0.25 });
    timerRef.current = setTimeout(() => {
      setFocusedId(null);
      timerRef.current = null;
    }, 2000);
    setIsOpen(false);
  }, [map]);

  const handleDragStart = (clientY: number) => { dragStartY.current = clientY; };
  const handleDragEnd = (clientY: number) => {
    if (dragStartY.current !== null && clientY - dragStartY.current > 60) setIsOpen(false);
    dragStartY.current = null;
  };

  if (searchShops.length === 0) return null;
  const shopCountLabel = t('{count}件のお店').replace('{count}', String(searchShops.length));

  return (
    <>
      {focusedId != null && <SpotlightCountdownBar shopId={focusedId} />}

      {/* バッジピル: 件数タップでシートを開く */}
      {!isOpen && (
        <div
          className="absolute left-1/2 z-[1100] -translate-x-1/2 pointer-events-auto"
          style={{ bottom: badgeBottom ?? 'calc(4.5rem + env(safe-area-inset-bottom,0px) + 0.5rem + 25px)' }}
        >
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setIsOpen(true); }}
            onTouchStart={(e) => e.stopPropagation()}
            className="flex items-center gap-2 rounded-full bg-amber-500 px-4 py-2.5 text-white shadow-lg active:scale-95 transition-transform"
          >
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" className="shrink-0">
              <circle cx="5.5" cy="5.5" r="4.5" stroke="white" strokeWidth="1.8"/>
              <path d="M9 9l3 3" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
            </svg>
            <span className="text-sm font-bold">{shopCountLabel}</span>
            <svg width="10" height="6" viewBox="0 0 10 6" fill="none" className="shrink-0 opacity-80">
              <path d="M1 5L5 1L9 5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      )}

      {/* 背景オーバーレイ */}
      {isOpen && (
        <div
          className="absolute inset-0 z-[1620] bg-black/20 pointer-events-auto"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* ボトムシート本体 */}
      <div
        className={`absolute left-0 right-0 z-[1650] pointer-events-auto rounded-t-[1.75rem] bg-white shadow-2xl transition-transform duration-300 ease-out ${
          isOpen ? 'translate-y-0' : 'translate-y-full'
        }`}
        style={{ bottom: 0, maxHeight: '62vh', display: 'flex', flexDirection: 'column' }}
        onTouchStart={(e) => { e.stopPropagation(); handleDragStart(e.touches[0].clientY); }}
        onTouchEnd={(e) => { e.stopPropagation(); handleDragEnd(e.changedTouches[0].clientY); }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ドラッグハンドル + ヘッダー */}
        <div
          className="shrink-0 cursor-grab active:cursor-grabbing"
          onTouchStart={(e) => { e.stopPropagation(); handleDragStart(e.touches[0].clientY); }}
          onTouchEnd={(e) => { e.stopPropagation(); handleDragEnd(e.changedTouches[0].clientY); }}
        >
          <div className="flex justify-center pt-3 pb-1">
            <div className="h-1 w-10 rounded-full bg-slate-300" />
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-2.5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Search Results</p>
              <h3 className="text-base font-bold text-slate-900">{shopCountLabel}</h3>
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onClearSearch?.(); setIsOpen(false); }}
              className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 active:bg-slate-200 transition-colors"
            >
              {t('検索を解除')}
            </button>
          </div>
        </div>

        {/* 一覧は縦スクロール可能 */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
          {searchShops.map((shop) => {
            const matched = pickMatchingProducts(shop.products ?? [], searchTerms);
            const photos = buildRowPhotos(shop, matched.items);
            const rowLabel = (
              <>
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <p className="min-w-0 text-base font-bold leading-tight text-nicchyo-ink">{shop.name}</p>
                    {shop.position && (
                      <span className="shrink-0 text-xs text-nicchyo-ink/50">{t('{n}番').replace('{n}', String(shop.position))}</span>
                    )}
                  </div>
                  {shop.category && (
                    <span className="text-sm text-nicchyo-ink/70">{shopCategoryLabel(shop)}</span>
                  )}
              </>
            );
            return (
              <div
                key={shop.id}
                className={`border-b-8 border-nicchyo-ink/10 py-3 transition-colors ${
                  focusedId === shop.id ? 'bg-amber-50' : 'bg-white'
                }`}
              >
                {/* 描画前は地図を動かせないので、店舗情報へ直接進める。 */}
                {map ? (
                  <button type="button" onClick={(e) => { e.stopPropagation(); handleRowTap(shop); }} className="flex w-full flex-col gap-1 px-5 text-left">
                    {rowLabel}
                  </button>
                ) : (
                  <Link href={`/shops/${shop.id}`} className="flex w-full flex-col gap-1 px-5 text-left">
                    {rowLabel}
                  </Link>
                )}

                {/* 写真を横に並べる（店の写真 → 一致した商品の写真） */}
                {photos.length > 0 && (
                  <div className="mt-3 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
                    {photos.map((url, index) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${url}-${index}`}
                        src={url}
                        alt=""
                        className="h-36 w-44 shrink-0 rounded-card bg-nicchyo-base object-cover"
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    ))}
                  </div>
                )}

                {/* 検索で一致した商品 */}
                {matched.total > 0 && (
                  <ul className="mt-3 space-y-1 px-5 text-sm text-nicchyo-ink/80">
                    {matched.items.map((product, index) => (
                      <li key={`${product}-${index}`}>・{product}</li>
                    ))}
                    {matched.total > SEARCH_PRODUCT_PREVIEW_LIMIT && (
                      <li className="text-xs text-nicchyo-ink/60">{t('ほか {count} 件').replace('{count}', String(matched.total - SEARCH_PRODUCT_PREVIEW_LIMIT))}</li>
                    )}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
