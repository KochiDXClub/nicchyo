"use client";

import { shopCategoryLabel } from "@/lib/i18n/shopTranslation";
import Link from "next/link";
import Image from "next/image";
import { memo } from "react";
import type { MouseEvent } from "react";
import type { ShopProfile as Shop } from "../../map/types/shopData";
import { saveSearchMapPayload } from "../../../../lib/searchMapStorage";
import { getShopPreviewImage } from "../../../../lib/shopImages";
import { nextMarketStatusLabel } from "@/lib/shops/marketStatus";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { HighlightText } from "@/components/ui/highlight-text";
import { pickMatchingProducts, SEARCH_PRODUCT_PREVIEW_LIMIT } from "@/lib/search/searchMatch";

interface ShopResultCardProps {
  shop: Shop;
  isFavorite: boolean;
  onToggleFavorite?: (shopId: number) => void;
  onSelectShop?: (shop: Shop) => void;
  compact?: boolean;
  enableSearchMapHighlight?: boolean;
  mapLabel?: string;
  /** 検索語（splitSearchTerms で分けたもの）。一致部分を強調し、一致した商品を並べる */
  searchTerms?: string[];
}

/**
 * 店舗検索結果カードコンポーネント
 * 店舗情報と「地図で見る」リンクを表示
 */
function ShopResultCard({
  shop,
  isFavorite,
  onToggleFavorite,
  onSelectShop,
  compact = false,
  enableSearchMapHighlight = false,
  mapLabel: mapLabelProp,
  searchTerms = [],
}: ShopResultCardProps) {
  const locale = useLocale();
  const matchedProducts = pickMatchingProducts(shop.products, searchTerms);
  const previewImage = getShopPreviewImage(shop);
  const mapLabel = mapLabelProp ?? shop.name;
  const mapHref = shop.hasMapLocation === false ? `/shops/${shop.id}` : enableSearchMapHighlight
    ? `/map?search=1&label=${encodeURIComponent(mapLabel)}&shop=${shop.id}`
    : `/map?shop=${shop.id}`;

  const handleOpenMap = (event: MouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    if (enableSearchMapHighlight && shop.hasMapLocation !== false) {
      saveSearchMapPayload({ ids: [shop.id], label: mapLabel });
    }
  };

  return (
    <div
      className={`cursor-pointer rounded-xl border-2 border-orange-300 bg-amber-50/40 shadow-sm transition hover:bg-orange-50 active:scale-[1.02] active:bg-orange-50 ${
        compact ? "px-3 py-1.5 w-64 shrink-0" : "px-3.5 py-2"
      }`}
      role="button"
      tabIndex={0}
      onClick={() => onSelectShop?.(shop)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelectShop?.(shop);
        }
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div>
            <h3 className={`${compact ? "text-sm" : "text-base"} font-semibold text-gray-900`}>
              <HighlightText text={shop.name} terms={searchTerms} />
            </h3>
            <p className={`${compact ? "text-[10px]" : "text-xs"} text-gray-600`}>
              {shop.ownerName}
            </p>
            {nextMarketStatusLabel(shop, locale) && <p className="mt-1 text-xs text-nicchyo-ink/70">{nextMarketStatusLabel(shop, locale)}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite?.(shop.id)}
            onMouseDown={(event) => event.stopPropagation()}
            onClickCapture={(event) => event.stopPropagation()}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? "Remove favorite" : "Add favorite"}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold shadow-sm transition ${
              isFavorite
                ? "border-pink-300 bg-pink-500 text-white"
                : "border-pink-200 bg-white text-pink-500 hover:bg-pink-50"
            }`}
          >
            {"\u2665"}
          </button>
          {shop.id < 1000 && <span
            className={`rounded-full bg-amber-600 px-2 py-1 font-semibold text-white ${
              compact ? "text-[10px]" : "text-xs"
            }`}
          >
            #{shop.id}
          </span>}
        </div>
      </div>

      <div className={`${compact ? "mt-1.5" : "mt-2"} flex gap-3 overflow-hidden rounded-xl border border-amber-100 bg-white p-2.5`}>
        <Image
          src={previewImage}
          alt={`${shop.name}の画像`}
          width={128}
          height={96}
          className={`${compact ? "h-20 w-20" : "h-24 w-28 sm:w-32"} shrink-0 rounded-lg object-cover bg-white`}
        />
        <div className="min-w-0 flex-1">
          <p className={`${compact ? "text-[10px]" : "text-xs"} text-amber-700`}>
            {shopCategoryLabel(shop)}
          </p>
          {matchedProducts.total > 0 ? (
            <ul className={`${compact ? "mt-1 text-[11px]" : "mt-1.5 text-sm leading-5"} space-y-0.5 text-nicchyo-ink/80`}>
              {matchedProducts.items.map((product) => (
                <li key={product} className="line-clamp-1">
                  <HighlightText text={product} terms={searchTerms} />
                </li>
              ))}
              {matchedProducts.total > SEARCH_PRODUCT_PREVIEW_LIMIT && (
                <li className="text-xs text-nicchyo-ink/60">ほか {matchedProducts.total - SEARCH_PRODUCT_PREVIEW_LIMIT} 件</li>
              )}
            </ul>
          ) : (
            <p className={`${compact ? "mt-1 text-[11px]" : "mt-1.5 text-sm leading-5"} line-clamp-2 text-gray-700`}>
              取り扱い: {shop.products.slice(0, 4).join("・")}
              {shop.products.length > 4 && "..."}
            </p>
          )}
        </div>
      </div>

      <Link
        href={mapHref}
        onClick={handleOpenMap}
        className={`inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-3 py-1 font-semibold text-amber-800 shadow-sm transition hover:bg-amber-50 lg:hidden ${
          compact ? "mt-2 text-[10px]" : "mt-2 text-xs"
        }`}
      >
        {shop.hasMapLocation === false ? "店舗情報を見る →" : "地図で見る →"}
      </Link>
    </div>
  );
}

export default memo(ShopResultCard);
