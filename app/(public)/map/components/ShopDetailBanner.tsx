"use client";
import { useCategorizedShop } from "@/lib/categories/CategoryContext";

import { memo, useState, useCallback, useEffect, useMemo, useRef } from "react";
import { recordShopView, sourceFromReferrer } from "@/lib/analytics/shopViews";
import { recordFeatureUsage } from "@/lib/analytics/featureUsage";
import type { CSSProperties, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ChevronRight,
  X as XIcon,
  Sparkles,
  Share2,
  Navigation,
} from "lucide-react";
import type { ShopProfile as Shop } from "../types/shopData";
import { formatShopIdToCode } from "@/lib/shops/route";
import { nextMarketStatusLabel, upcomingClosedDayLabel } from "@/lib/shops/marketStatus";
import type { PublicAttendance } from "@/lib/market/attendance";
import { ShopAttendanceBadge } from "./ShopAttendanceBadge";
import { useLocale, useT } from "@/lib/i18n/LocaleContext";
import { getShopPreviewImage, getShopThumbnailImage } from "../../../../lib/shopImages";
import {
  isProductFavorited,
  isShopFavorited,
  toggleFavoriteProduct,
} from "../../../../lib/favoriteShops";
import { useFavoriteEntries } from "../../../../lib/hooks/useFavorites";
import { buttonClass, FavoriteHeartButton } from "@/components/ui";
import { useShopFavoriteToggle } from "../../../components/favorites/useShopFavoriteToggle";
import { incrementBannerOpens } from "../../../../lib/storage/marketStats";
import { useCenterBounceTrigger } from "../../../../lib/hooks/useCenterBounceTrigger";
import {
  ShopBannerHero,
  ShopInfoList,
  resolveBannerTheme,
  type ActivePostItem,
} from "./ShopBannerHero";
import { PostCarousel } from "./PostCarousel";
import { ShopPhotoViewer, type ShopPhoto } from "./ShopPhotoViewer";
import { ShopProductGrid, formatProductPrice } from "./ShopProductGrid";
import { AiConsultPanel } from "./AiConsultPanel";
import { ShopFavoriteToast } from "./ShopFavoriteToast";
import {
  useShopDetailDrawer,
  isMainSurface,
  type MainSurface,
  type BannerSurface,
} from "./useShopDetailDrawer";

// ─── Types ────────────────────────────────────────────────────────────────────
type ShopDetailBannerProps = {
  shop: Shop;
  onClose?: () => void;
  originRect?: { x: number; y: number; width: number; height: number };
  layout?: "overlay" | "inline";
  openNonce?: number;
  initialMobileSurface?: MainSurface;
  onMobileMainSurfaceChange?: (surface: MainSurface) => void;
  reserveBottomNavSpace?: boolean;
  /** 「ここへ案内」。おでかけサポートでこの店への道案内を始める。無ければボタンを出さない */
  onNavigate?: () => void;
};

// ─── Constants ────────────────────────────────────────────────────────────────
const BOTTOM_NAV_HEIGHT = 56;

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-sm font-bold text-nicchyo-ink">{children}</h3>;
}

// ─── Main Component ───────────────────────────────────────────────────────────
function areShopDetailBannerPropsEqual(
  prev: ShopDetailBannerProps,
  next: ShopDetailBannerProps
): boolean {
  // 同じ店舗IDでも名前・カテゴリ・商品が更新されたら再描画する。
  if (prev.shop !== next.shop) return false;
  // originRect はオブジェクトなので各フィールドで比較する
  if (
    prev.originRect?.x !== next.originRect?.x ||
    prev.originRect?.y !== next.originRect?.y ||
    prev.originRect?.width !== next.originRect?.width ||
    prev.originRect?.height !== next.originRect?.height
  ) return false;
  // 残りは primitive または useCallback / setState で安定した参照
  return (
    prev.onClose === next.onClose &&
    prev.onNavigate === next.onNavigate &&
    prev.layout === next.layout &&
    prev.openNonce === next.openNonce &&
    prev.initialMobileSurface === next.initialMobileSurface &&
    prev.onMobileMainSurfaceChange === next.onMobileMainSurfaceChange &&
    prev.reserveBottomNavSpace === next.reserveBottomNavSpace
  );
}

const ShopDetailBanner = memo(function ShopDetailBanner({
  shop: sourceShop,
  onClose,
  onNavigate,
  originRect,
  layout = "overlay",
  openNonce = 0,
  initialMobileSurface = "detail",
  onMobileMainSurfaceChange,
  reserveBottomNavSpace = true,
}: ShopDetailBannerProps) {
  const shop = useCategorizedShop(sourceShop);
  const locale = useLocale();
  const t = useT();
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const favoriteEntries = useFavoriteEntries();
  const { toggleShopFavorite, confirmDialog: removeShopFavoriteDialog } =
    useShopFavoriteToggle();
  const [currentPostIndex, setCurrentPostIndex] = useState(0);
  const [heroImageError, setHeroImageError] = useState(false);
  /** 写真の拡大表示で開いている写真の番号。閉じているときは null */
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<{ product: string } | null>(null);
  const [surface, setSurface] = useState<BannerSurface>(initialMobileSurface);
  const [contentInteractive, setContentInteractive] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interactionLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activePostRef = useRef<HTMLDivElement | null>(null);
  const activePostCarouselRef = useRef<HTMLDivElement | null>(null);
  const mainScrollTopRef = useRef(0);
  const bottomNavOffsetPx = reserveBottomNavSpace ? BOTTOM_NAV_HEIGHT : 0;

  const {
    isMobileOverlay,
    sheetBodyRef,
    drawerHeights,
    lastMainSurfaceRef,
    syncDrawerSurface,
    handleDrawerTouchStart,
    handleDrawerTouchMove,
    handleDrawerTouchEnd,
    handleDrawerHandleClick,
  } = useShopDetailDrawer({
    layout,
    initialMobileSurface,
    openNonce,
    shopId: shop.id,
    bottomNavOffsetPx,
    surface,
    setSurface,
    onMobileMainSurfaceChange,
  });

  // body scroll lock
  useEffect(() => {
    if (layout !== "overlay" || typeof document === "undefined") return;
    document.body.classList.add("shop-banner-open");
    return () => { document.body.classList.remove("shop-banner-open"); };
  }, [layout]);

  // バナー開封カウント
  useEffect(() => {
    incrementBannerOpens();
  }, [shop.id, openNonce]);

  // 出店者の「お店の分析」のために、お店が開かれたことを数える（同じタブでは1店1回）
  useEffect(() => {
    recordShopView(
      shop.id,
      layout === "inline" ? sourceFromReferrer(document.referrer, window.location.origin) : "map"
    );
    recordFeatureUsage("shop");
  }, [shop.id, layout]);

  // お気に入りは商品名の日本語の原文で保存する（英語表示で訳された名前でも、言語を切り替えてもずれない）
  const productOriginalNames = shop.productOriginalNames;
  const favoriteKeyOf = useCallback(
    (product: string) => productOriginalNames?.[product] ?? product,
    [productOriginalNames]
  );

  const handleProductTap = useCallback((product: string) => {
    const nextEntries = toggleFavoriteProduct(shop.id, favoriteKeyOf(product));
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    // 外したときは黙って消す。入れたときだけ、どこに入ったかを伝える
    if (isProductFavorited(nextEntries, shop.id, favoriteKeyOf(product))) {
      setToast({ product });
      toastTimerRef.current = setTimeout(() => setToast(null), 3500);
    } else {
      setToast(null);
    }
  }, [shop.id, favoriteKeyOf]);

  const handleUndoAdd = useCallback((product: string) => {
    toggleFavoriteProduct(shop.id, favoriteKeyOf(product));
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, [shop.id, favoriteKeyOf]);

  // 商品がぶら下がっているときの確認は useShopFavoriteToggle が持つ
  const handleToggleShopFavorite = useCallback(() => {
    toggleShopFavorite(shop.id);
  }, [toggleShopFavorite, shop.id]);

  const handleFavoritesClick = useCallback(() => { router.push("/favorites"); }, [router]);

  const isShopFavorite = isShopFavorited(favoriteEntries, shop.id);
  const attendanceVendor = layout === "overlay" ? shop.vendorId : undefined;
  const attendanceMarket = shop.marketId;
  const attendanceKey = attendanceVendor && attendanceMarket ? `${attendanceVendor}:${attendanceMarket}:${openNonce}` : null;
  const [loadedAttendance, setLoadedAttendance] = useState<{ key: string; value: PublicAttendance } | null>(null);
  useEffect(() => {
    if (!attendanceKey || !attendanceVendor || !attendanceMarket) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ vendorId: attendanceVendor, marketId: attendanceMarket });
    fetch(`/api/shops/attendance?${query}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const { attendance } = await res.json() as { attendance: PublicAttendance | null };
        if (attendance && !controller.signal.aborted) setLoadedAttendance({ key: attendanceKey, value: attendance });
      })
      .catch(() => { /* 補足の取得失敗でバナー本体は止めない */ });
    return () => controller.abort();
  }, [attendanceKey, attendanceVendor, attendanceMarket]);
  const attendance = loadedAttendance?.key === attendanceKey ? loadedAttendance.value : null;
  const attendanceBadge = attendance && <ShopAttendanceBadge {...attendance} locale={locale} />;
  const marketStatusLabel = attendance ? null : nextMarketStatusLabel(shop, locale);
  const closedDayLabel = upcomingClosedDayLabel(shop, locale);
  // 全周写真の店は、バナーにはサムネイルを出し、重い本体はタップして拡大表示を開いたときに読む。
  // 全周かどうかは、登録のときに付けたラベル（images.mainKind）で決める
  const mainImage = shop.images?.main;
  const hasPanoramaBanner = !!mainImage && shop.images?.mainKind === "panorama";
  // サムネイルが読めないときは本体に戻す（全周写真の店でも写真が消えないように）
  const [panoramaThumbFailed, setPanoramaThumbFailed] = useState(false);
  const bannerImage = hasPanoramaBanner && !panoramaThumbFailed ? getShopThumbnailImage(shop) : getShopPreviewImage(shop);
  // 拡大表示で開く写真。全周写真の店は、バナーのサムネイルでなく本体
  const handleHeroImageError = useCallback(() => {
    if (hasPanoramaBanner && !panoramaThumbFailed && bannerImage !== mainImage) setPanoramaThumbFailed(true);
    else setHeroImageError(true);
  }, [bannerImage, hasPanoramaBanner, mainImage, panoramaThumbFailed]);
  const heroPhotoSrc = hasPanoramaBanner && mainImage ? mainImage : bannerImage;


  const bannerStyle = useMemo(() => {
    if (!originRect || typeof window === "undefined") return undefined;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const originCenterX = originRect.x + originRect.width / 2;
    const originCenterY = originRect.y + originRect.height / 2;
    const translateX = originCenterX - vw / 2;
    const translateY = originCenterY - vh / 2;
    const scaleX = Math.max(0.08, originRect.width / vw);
    const scaleY = Math.max(0.08, originRect.height / vh);
    return {
      "--banner-translate-x": `${translateX}px`,
      "--banner-translate-y": `${translateY}px`,
      "--banner-scale-x": scaleX,
      "--banner-scale-y": scaleY,
    } as CSSProperties;
  }, [originRect]);

  const activePosts = useMemo(() => {
    if (shop.activePosts && shop.activePosts.length > 0) return shop.activePosts;
    if (shop.activePost) {
      return [{ text: shop.activePost.text, imageUrl: shop.activePost.imageUrl, expiresAt: shop.activePost.expiresAt, createdAt: shop.activePost.createdAt ?? "" }];
    }
    return [] as ActivePostItem[];
  }, [shop.activePost, shop.activePosts]);

  const productDetailsByName = useMemo(() => {
    const entries = (shop.productDetails ?? []).map((detail) => [
      detail.name.trim().toLowerCase(),
      detail,
    ] as const);
    return new Map(entries);
  }, [shop.productDetails]);
  const productImageOf = useCallback(
    (product: string) => productDetailsByName.get(product.trim().toLowerCase())?.imageUrl,
    [productDetailsByName]
  );

  // 拡大表示で順に見られる写真。出店者が出した店の写真（既定のカテゴリ画像や小さいサムネイルは除く）と、商品の写真
  const shopPhotoSources = useMemo(
    // バナーの写真は main が無いと thumbnail になる（getShopPreviewImage）。それも拡大できるよう、最後に加える
    () => Array.from(new Set([shop.images?.main, ...(shop.images?.additional ?? []), shop.images?.thumbnail].filter((src): src is string => !!src))),
    [shop.images]
  );
  const photos = useMemo<ShopPhoto[]>(() => [
    ...(heroImageError ? [] : shopPhotoSources).map((src) => ({
      src,
      alt: t("{name}の写真").replace("{name}", shop.name),
      caption: shop.name,
      kind: src === mainImage ? shop.images?.mainKind : undefined,
    })),
    ...shop.products.flatMap((product) => {
      const src = productImageOf(product);
      const price = shop.productPrices?.[product];
      return src ? [{ src, alt: t("{name}の写真").replace("{name}", product), caption: price != null ? `${product}　${formatProductPrice(price)}` : product }] : [];
    }),
  ], [heroImageError, mainImage, productImageOf, shop.images?.mainKind, shop.name, shop.productPrices, shop.products, shopPhotoSources, t]);
  const openPhoto = useCallback((src: string) => {
    const index = photos.findIndex((photo) => photo.src === src);
    if (index >= 0) setViewerIndex(index);
  }, [photos]);
  // 上の写真が出店者の写真のときだけ拡大できる（既定のカテゴリ画像は拡大しても仕方がない）
  const handleOpenHeroPhoto = useMemo(
    () => (shopPhotoSources.includes(heroPhotoSrc) ? () => openPhoto(heroPhotoSrc) : undefined),
    [heroPhotoSrc, openPhoto, shopPhotoSources]
  );

  const armInteractionLock = useCallback((delayMs: number = 650) => {
    if (interactionLockTimerRef.current) clearTimeout(interactionLockTimerRef.current);
    setContentInteractive(false);
    interactionLockTimerRef.current = setTimeout(() => {
      setContentInteractive(true);
    }, delayMs);
  }, []);

  useEffect(() => {
    setCurrentPostIndex(0);
    setHeroImageError(false);
    setPanoramaThumbFailed(false);
    setViewerIndex(null);
    setToast(null);
    setSurface(initialMobileSurface);
    lastMainSurfaceRef.current = initialMobileSurface;
    // モバイルのドロワー高さ自体のリセットは useShopDetailDrawer 内の
    // useLayoutEffect（同じ initialMobileSurface / openNonce / shopId を見ている）が担う
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    armInteractionLock();
    return () => {
      if (interactionLockTimerRef.current) clearTimeout(interactionLockTimerRef.current);
    };
  }, [armInteractionLock, initialMobileSurface, lastMainSurfaceRef, shop.id, openNonce]);

  useEffect(() => {
    if (activePosts.length <= 1) return;
    const timer = window.setInterval(() => {
      setCurrentPostIndex((prev) => (prev + 1) % activePosts.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activePosts.length]);

  useEffect(() => {
    const container = activePostCarouselRef.current;
    if (!container) return;
    const target = container.children[currentPostIndex] as HTMLElement | undefined;
    if (!target) return;
    container.scrollTo({ left: target.offsetLeft, behavior: "smooth" });
  }, [currentPostIndex]);

  const isActivePostCentered = useCenterBounceTrigger(scrollContainerRef, activePostRef);
  const isInline = layout === "inline";
  // PC は「はじめての方へ」パネルと同じ、暗幕つきの中央ダイアログで見せる
  const isDesktopDialog = !isInline && !isMobileOverlay;
  useEffect(() => {
    if (!isDesktopDialog || viewerIndex !== null) return;
    const panel = sheetBodyRef.current;
    const previous = document.activeElement as HTMLElement | null;
    panel?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose?.(); }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]')).filter(el => el.getClientRects().length > 0);
      const first = items[0]; const last = items[items.length - 1];
      if (!first) { event.preventDefault(); panel.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", handleKey);
    return () => { document.removeEventListener("keydown", handleKey); previous?.focus(); };
  }, [isDesktopDialog, onClose, viewerIndex, sheetBodyRef]);

  const isExpandedMobileMain = isMobileOverlay && surface === "detail";
  const showMobileSummaryHeader = isMobileOverlay && surface === "summary";
  const showMobileDetailControls = isMobileOverlay && surface === "detail";

  const handleBackToMain = useCallback(() => {
    const nextSurface = lastMainSurfaceRef.current;
    setSurface(nextSurface);
    const container = scrollContainerRef.current;
    if (container) {
      requestAnimationFrame(() => {
        container.scrollTop = mainScrollTopRef.current;
      });
    }
    if (isMobileOverlay) {
      syncDrawerSurface(nextSurface, { immediate: false });
    }
    armInteractionLock(420);
  }, [armInteractionLock, isMobileOverlay, lastMainSurfaceRef, syncDrawerSurface]);

  const handleOpenAiPanel = useCallback(() => {
    if (!contentInteractive) return;
    mainScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? 0;
    if (isMainSurface(surface)) {
      lastMainSurfaceRef.current = surface;
    }
    setSurface("ai");
    if (isMobileOverlay) {
      syncDrawerSurface("detail");
    }
  }, [contentInteractive, isMobileOverlay, lastMainSurfaceRef, surface, syncDrawerSurface]);

  // ─── 共有 ──────────────────────────────────────────────────────────────────
  // 店舗ページ（/shops/1001 のような店舗 ID の URL）を送る。OGP があるので LINE では店名と写真のカードになる。
  // 共有シートが使える端末はそれを出し、無い端末は LINE の共有画面へ（URL はクリップボードにも入れる）
  const shareCode = formatShopIdToCode(shop.id);
  const handleShare = useCallback(async () => {
    if (typeof window === "undefined" || !shareCode) return;
    const url = `${window.location.origin}/shops/${shareCode}`;
    const title = t("{name}｜高知・日曜市").replace("{name}", shop.name);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: title, url });
      } catch {
        // 利用者がキャンセルしたときも来る。何もしない
      }
      return;
    }
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // クリップボードが使えない環境。LINE の共有画面だけ開く
    }
    window.open(
      `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }, [shareCode, shop.name, t]);

  // ─── Theme ──────────────────────────────────────────────────────────────────
  const theme = resolveBannerTheme(shop.themeColor);

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div
      className={
        isInline
          ? "relative min-h-[calc(100vh-7.5rem)]"
          // Mobile: bottom sheet / Desktop: side panel
          // peek 状態ではバックドロップを透明＆pointer-events-none にしてマップを操作可能にする
          : `fixed inset-0 z-[2000] flex flex-col items-end justify-end lg:items-center lg:justify-center lg:!pb-0${
              isMobileOverlay && surface === "summary"
                ? " bg-transparent backdrop-blur-none pointer-events-none"
                : " bg-black/40 backdrop-blur-[2px] md:bg-nicchyo-ink/35"
            }`
      }
      style={isInline ? undefined : {
        right: "var(--desktop-menu-offset, 0px)",
        paddingBottom: `calc(${bottomNavOffsetPx}px + var(--safe-bottom, 0px))`,
      }}
    >
      {isDesktopDialog && (
        <button
          type="button"
          onClick={onClose}
          aria-label={t("閉じる")}
          tabIndex={-1}
          className="absolute inset-0 cursor-default"
        />
      )}
      {/* ── Panel container (overflow-hidden for slide rail) ───────────────── */}
      <div
        ref={sheetBodyRef}
        role={isDesktopDialog ? "dialog" : undefined}
        aria-modal={isDesktopDialog || undefined}
        aria-label={isDesktopDialog ? shop.name : undefined}
        tabIndex={isDesktopDialog ? -1 : undefined}
        className={`
          relative overflow-hidden bg-white flex flex-col pointer-events-auto
          ${isDesktopDialog ? "" : "w-full"}
          ${isMobileOverlay ? "will-change-transform" : ""}
          ${isInline
            ? "h-[100vh] border-l border-nicchyo-ink "
            : isMobileOverlay
              ? "rounded-t-3xl shadow-2xl"
              : "w-[min(1040px,calc(100%-3rem))] rounded-tile shadow-[0_32px_80px_-24px_rgba(58,58,58,0.55)] ring-1 ring-nicchyo-ink/[0.08]"
          }
        `}
        style={isInline ? undefined : isMobileOverlay
          ? { ...bannerStyle, height: `${drawerHeights.full}px`, maxHeight: `${drawerHeights.full}px` }
          : { height: `min(88vh, calc(100vh - ${bottomNavOffsetPx}px))` }}
      >
        {!isMobileOverlay && (
          <button
            onClick={onClose}
            className={
              isDesktopDialog
                ? "absolute right-4 top-4 z-40 flex h-9 w-9 items-center justify-center rounded-full bg-nicchyo-ink/[0.06] text-nicchyo-ink/70 transition hover:bg-nicchyo-ink/10"
                : "absolute right-8 top-8 z-40 flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white shadow backdrop-blur-sm transition hover:bg-black/50"
            }
            type="button"
            aria-label={t("閉じる")}
          >
            <XIcon className="h-4 w-4" />
          </button>
        )}

          {showMobileSummaryHeader && (
            <div
              className="relative z-40 shrink-0 overflow-visible border-b border-nicchyo-ink bg-white px-4 pb-3 pt-2 touch-none"
              style={{ height: `${drawerHeights.peek}px` }}
              onTouchStart={handleDrawerTouchStart}
              onTouchMove={handleDrawerTouchMove}
              onTouchEnd={handleDrawerTouchEnd}
              onTouchCancel={handleDrawerTouchEnd}
            >
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleDrawerHandleClick}
                  className="flex h-8 w-16 items-center justify-center"
                  aria-label={t("ドロワーを展開")}
                >
                  <span className="h-1.5 w-10 rounded-full bg-nicchyo-ink/20" />
                </button>
              </div>
              <button
                onClick={onClose}
                className="absolute right-4 top-4 z-40 flex h-9 w-9 items-center justify-center rounded-full bg-nicchyo-base text-nicchyo-ink/80  transition hover:bg-nicchyo-ink/10"
                type="button"
                aria-label={t("閉じる")}
              >
                <XIcon className="h-4 w-4" />
              </button>
              {attendanceBadge && <div className="absolute right-14 top-2 z-40">{attendanceBadge}</div>}
              <ShopBannerHero
                shop={shop}
                bannerImage={bannerImage}
                theme={theme}
                heroImageError={heroImageError}
                onImageError={handleHeroImageError}
                mode="compact"
                onOpenPhoto={handleOpenHeroPhoto}
              />
            </div>
          )}

          {showMobileDetailControls && (
            <div className="relative z-40 flex h-11 shrink-0 items-center justify-center bg-white px-4">
              <button
                type="button"
                onClick={handleDrawerHandleClick}
                className="flex h-8 w-16 items-center justify-center"
                aria-label={t("ドロワーをたたむ")}
                onTouchStart={handleDrawerTouchStart}
                onTouchMove={handleDrawerTouchMove}
                onTouchEnd={handleDrawerTouchEnd}
                onTouchCancel={handleDrawerTouchEnd}
              >
                <span className="h-1.5 w-10 rounded-full bg-nicchyo-ink/20" />
              </button>
              {attendanceBadge && <div className="absolute right-14 top-0">{attendanceBadge}</div>}
              <button
                type="button"
                onClick={onClose}
                className="absolute right-4 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-nicchyo-ink/[0.06] text-nicchyo-ink/70 transition hover:bg-nicchyo-ink/10"
                aria-label={t("閉じる")}
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="relative flex-1 overflow-hidden">
            <div
              className={`flex h-full ${
                contentInteractive ? "pointer-events-auto" : "pointer-events-none"
              }`}
            >
              {/* PC のダイアログ: 写真だけを左に置き、それ以外は右の列で読む */}
              {isDesktopDialog && (
                <div className="relative h-full w-1/2 shrink-0">
                  <ShopBannerHero
                    shop={shop}
                    bannerImage={hasPanoramaBanner && mainImage ? mainImage : bannerImage}
                    theme={theme}
                    heroImageError={heroImageError}
                    onImageError={handleHeroImageError}
                    mode="photo"
                    isPanorama={hasPanoramaBanner}
                    onOpenPhoto={handleOpenHeroPhoto}
                  />
                </div>
              )}
              {/* ── Main panel ─────────────────────────────────────────────── */}
              <div
                ref={scrollContainerRef}
                className={`h-full overflow-y-auto ${isDesktopDialog ? "min-w-0 flex-1" : "w-full"} ${isInline ? "px-0 pb-16 pt-0" : isMobileOverlay ? "pb-10" : "pb-10 md:pb-16"}`}
              >
        {/* PC とモバイルで同じ中身を同じ順に出す。違うのは外枠（モバイルは下から出るシート、PC は横のパネル）だけ */}

        {/* ── 写真 ─────────────────────────────────────────────────────────── */}
        {(!isMobileOverlay || isExpandedMobileMain) && (
          <div className={isDesktopDialog ? "px-5 pb-1 pt-5 pr-16" : "px-5 pt-4"}>
            {!isMobileOverlay && attendanceBadge && <div className="mb-1 flex justify-end">{attendanceBadge}</div>}
            <ShopBannerHero
              shop={shop}
              bannerImage={bannerImage}
              theme={theme}
              heroImageError={heroImageError}
              onImageError={handleHeroImageError}
              mode={isDesktopDialog ? "info" : "expanded"}
              isPanorama={hasPanoramaBanner}
              isFavorite={isShopFavorite}
              onToggleFavorite={handleToggleShopFavorite}
              onOpenPhoto={handleOpenHeroPhoto}
            />
          </div>
        )}

        {(marketStatusLabel || closedDayLabel) && (
          <div className="mx-5 mt-4 rounded-btn bg-nicchyo-base px-4 py-3 text-sm text-nicchyo-ink" role="status">
            {marketStatusLabel && <p className="font-bold">{marketStatusLabel}</p>}
            {closedDayLabel && <p className={marketStatusLabel ? "mt-1 text-xs text-nicchyo-ink/70" : "font-bold"}>{closedDayLabel}</p>}
          </div>
        )}
        {/* ── ここへ案内 / 共有 ─────────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-5 pt-4">
          {onNavigate && shop.hasMapLocation !== false && (
            <motion.button
              type="button"
              onClick={onNavigate}
              className={buttonClass({ size: "sm", className: "flex-1" })}
            >
              <Navigation className="h-4 w-4" aria-hidden />
              {t("ここへ案内")}
            </motion.button>
          )}
          {shareCode && (
          <motion.button
            type="button"
            onClick={handleShare}
            aria-label={t("このお店を共有する")}
            className={buttonClass({ variant: "quiet", size: "sm", className: onNavigate && shop.hasMapLocation !== false ? undefined : "flex-1" })}
          >
            <Share2 className="h-4 w-4" aria-hidden />
            {t("共有")}
          </motion.button>
          )}
        </div>

        <div className="space-y-6 px-5 pb-8 pt-5">
          {/* ── お店の情報（先頭の2行と SNS・サイト。ほかは「もっと見る」で開く） ── */}
          {/* 店が変わったら「もっと見る」を閉じた状態に戻す */}
          <ShopInfoList key={shop.id} shop={shop} />

          {/* ── 今日のお知らせ ──────────────────────────────────────────── */}
          {activePosts.length > 0 && (
            <PostCarousel
              activePosts={activePosts}
              theme={theme}
              currentPostIndex={currentPostIndex}
              isActivePostCentered={isActivePostCentered}
              activePostRef={activePostRef}
              activePostCarouselRef={activePostCarouselRef}
            />
          )}

          {/* ── お店の紹介（出店者が書いた平文。空なら出さない） ── */}
          {shop.introduction && (
            <section>
              <SectionTitle>{t("お店の紹介")}</SectionTitle>
              <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-nicchyo-ink">{shop.introduction}</p>
            </section>
          )}

          {/* ── 商品（写真が主役） ──────────────────────────────────────── */}
          <section>
            <div className="mb-2.5 flex items-center justify-between gap-3">
              <SectionTitle>{t("商品")}</SectionTitle>
              {shop.products.length > 0 && (
                <FavoriteHeartButton
                  label={t("お気に入り")}
                  text={t("お気に入り")}
                  pressed={false}
                  onClick={handleFavoritesClick}
                  className="min-h-0 py-0.5 text-xs"
                />
              )}
            </div>
            <ShopProductGrid
              shop={shop}
              imageOf={productImageOf}
              isProductFavorite={(product) => isProductFavorited(favoriteEntries, shop.id, favoriteKeyOf(product))}
              onToggleProduct={handleProductTap}
              onOpenPhoto={openPhoto}
            />
          </section>

          {/* ── AI に相談 ──────────────────────────────────────────────── */}
          <button
            type="button"
            onClick={handleOpenAiPanel}
            className="flex w-full items-center gap-3 rounded-card border px-4 py-3.5 text-left transition hover:opacity-90 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ borderColor: theme.border, backgroundColor: theme.light }}
          >
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: theme.accent }}
            >
              <Sparkles className="h-5 w-5 text-white" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold" style={{ color: theme.text }}>{t("AIに相談する")}</p>
              <p className="mt-0.5 text-xs text-nicchyo-ink/55">{t("このお店について何でも聞いてみよう")}</p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-nicchyo-ink/40" aria-hidden />
          </button>
        </div>
          </div>{/* main panel */}
        </div>

        {/* ── AI panel (absolute overlay) ─────── */}
        <div
          className="absolute inset-0 z-20 bg-white transition-transform duration-300 ease-in-out"
          style={{ transform: surface === "ai" ? "translateX(0)" : "translateX(100%)" }}
        >
          <AiConsultPanel
            shop={shop}
            bannerImage={bannerImage}
            heroImageError={heroImageError}
            theme={theme}
            onBack={handleBackToMain}
            onClose={isMobileOverlay ? onClose : undefined}
            isActive={surface === "ai"}
          />
        </div>
          </div>
      </div>

      <ShopFavoriteToast
        product={toast?.product ?? null}
        onUndo={handleUndoAdd}
        reduceMotion={!!prefersReducedMotion}
      />

      {removeShopFavoriteDialog}

      {viewerIndex !== null && (
        <ShopPhotoViewer photos={photos} initialIndex={viewerIndex} onClose={() => setViewerIndex(null)} />
      )}
    </div>
  );
}, areShopDetailBannerPropsEqual);

export default ShopDetailBanner;
