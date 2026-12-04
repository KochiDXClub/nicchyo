'use client';

/**
 * お気に入り一覧
 *
 * 店ごとにまとめて表示し、商品をぶら下げる。商品を入れていない店は店名だけが並ぶ。
 * 現地で使う主導線はマップ側のお気に入り絞り込みで、このページは
 * 「歩き終わったあとに見返す」「次にどこへ戻るか決める」ための場所。
 *
 * 並びは既定で場所順（丁目 → 道沿いの位置）。日曜市は約1.3kmの一本道なので、
 * 追加した順よりも「どっちの方向に何軒あるか」の方が現地では役に立つ。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Heart, Map as MapIcon, X as XIcon } from "lucide-react";
import { MarketStall } from "@/components/ui";
import NavigationBar from "../../components/NavigationBar";
import ShopDetailBanner from "../map/components/ShopDetailBanner";
import { useShops } from "../../../lib/hooks/useShops";
import { getShopPreviewImage } from "../../../lib/shopImages";
import { saveSearchMapPayload } from "../../../lib/searchMapStorage";
import { useFavoriteEntries } from "../../../lib/hooks/useFavorites";
import RemoveShopFavoriteDialog from "../../components/favorites/RemoveShopFavoriteDialog";
import {
  groupFavoritesByShop,
  loadFavoriteEntries,
  saveFavoriteEntries,
  type FavoriteEntry,
  type FavoriteShopGroup,
} from "../../../lib/favoriteShops";
import type { Shop } from "../map/data/shops";
import type { ShopProfile } from "../map/types/shopData";
import { nextMarketStatusLabel } from "@/lib/shops/marketStatus";
import { useLocale } from "@/lib/i18n/LocaleContext";

const MAP_LABEL = "お気に入りのお店";
const SORT_STORAGE_KEY = "nicchyo-favorites-sort";
const NO_CHOME_LABEL = "地図に表示されていないお店";

type SortKey = "place" | "added";

/** 取り消しを出しておく時間 */
const UNDO_DURATION_MS = 6000;

type UndoItem = { id: number; label: string; entries: FavoriteEntry[] };

/** 並びの好みは端末に覚えさせる。毎回選び直させない */
function loadSort(): SortKey {
  if (typeof window === "undefined") return "place";
  try {
    return localStorage.getItem(SORT_STORAGE_KEY) === "added" ? "added" : "place";
  } catch {
    return "place";
  }
}

type Row = FavoriteShopGroup & { shop: ShopProfile | undefined; location: Shop | undefined };
type Section = { key: string; label: string | null; rows: Row[] };

/**
 * 表示用の並びを作る。
 * 場所順は丁目ごとに区切り、丁目の中は道沿いの位置で並べる。
 * 追加順は区切らずに1本の並びにする（新しいものが上）。
 */
function buildSections(rows: Row[], sort: SortKey): Section[] {
  if (sort === "added") {
    return rows.length > 0 ? [{ key: "added", label: null, rows }] : [];
  }

  const byChome = new Map<string, Row[]>();
  for (const row of rows) {
    const key = row.location?.chome ?? NO_CHOME_LABEL;
    const list = byChome.get(key);
    if (list) list.push(row);
    else byChome.set(key, [row]);
  }

  return Array.from(byChome.entries())
    .map(([label, groupRows]) => ({
      key: label,
      label,
      rows: groupRows.sort(
        (a, b) => (a.location?.position ?? Infinity) - (b.location?.position ?? Infinity),
      ),
    }))
    // 丁目そのものの並びも道沿いの順にする。丁目が分からないものは最後
    .sort((a, b) => {
      if (a.label === NO_CHOME_LABEL) return 1;
      if (b.label === NO_CHOME_LABEL) return -1;
      return (a.rows[0]?.location?.position ?? Infinity) - (b.rows[0]?.location?.position ?? Infinity);
    });
}

export default function FavoritesPageClient() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const entries = useFavoriteEntries();
  const { shops, profiles, isLoading } = useShops();
  const [pendingRemoval, setPendingRemoval] = useState<FavoriteShopGroup | null>(null);
  // 店をタップしたらこのページの上でバナーを開く（/consult と同じ形）
  const [selectedShop, setSelectedShop] = useState<ShopProfile | null>(null);
  const [sort, setSort] = useState<SortKey>("place");
  // 外したものを戻せるようにする。1タップで消せる代わりに、必ず戻せる。
  // ハート1つで消せる以上、続けて何件も外すのは普通に起きるので、
  // 1件しか覚えないと2件目を外した時点で1件目が戻せなくなる。積んで持つ
  const [undos, setUndos] = useState<UndoItem[]>([]);
  const undoTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const undoSeqRef = useRef(0);

  useEffect(() => setSort(loadSort()), []);

  useEffect(() => {
    const timers = undoTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const dropUndo = useCallback((id: number) => {
    const timer = undoTimersRef.current.get(id);
    if (timer) clearTimeout(timer);
    undoTimersRef.current.delete(id);
    setUndos((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const offerUndo = useCallback(
    (label: string, removed: FavoriteEntry[]) => {
      if (removed.length === 0) return;
      const id = ++undoSeqRef.current;
      setUndos((prev) => [...prev, { id, label, entries: removed }]);
      undoTimersRef.current.set(
        id,
        setTimeout(() => dropUndo(id), UNDO_DURATION_MS),
      );
    },
    [dropUndo],
  );

  // 新しく外したものから戻す。戻すと、その1つ前の取り消しが顔を出す
  const handleUndo = useCallback(() => {
    const latest = undos[undos.length - 1];
    if (!latest) return;
    saveFavoriteEntries([...loadFavoriteEntries(), ...latest.entries]);
    dropUndo(latest.id);
  }, [undos, dropUndo]);

  const changeSort = useCallback((next: SortKey) => {
    setSort(next);
    try {
      localStorage.setItem(SORT_STORAGE_KEY, next);
    } catch {
      // 保存できなくても並び替えそのものは効かせる
    }
  }, []);

  const shopById = useMemo(() => {
    const map = new Map<number, ShopProfile>();
    (profiles ?? shops).forEach((shop) => map.set(shop.id, shop));
    return map;
  }, [profiles, shops]);
  const locationsById = useMemo(() => new Map(shops.map((shop) => [shop.id, shop])), [shops]);

  const rows = useMemo<Row[]>(
    () => groupFavoritesByShop(entries).map((group) => ({ ...group, shop: shopById.get(group.shopId), location: locationsById.get(group.shopId) })),
    [entries, shopById, locationsById],
  );
  const sections = useMemo(() => buildSections(rows, sort), [rows, sort]);
  const productCount = entries.filter((entry) => entry.product !== null).length;

  const removeShop = useCallback(
    (shopId: number, label: string) => {
      const current = loadFavoriteEntries();
      const removed = current.filter((entry) => entry.shopId === shopId);
      saveFavoriteEntries(current.filter((entry) => entry.shopId !== shopId));
      offerUndo(label, removed);
    },
    [offerUndo],
  );

  const handleShopHeartClick = useCallback(
    (row: Row) => {
      // 商品がぶら下がっている店を消すと商品も一緒に消えるので、そこだけ確認を出す。
      // 店だけのときは1タップで外して、取り消しで戻せるようにする
      if (row.products.length > 0) {
        setPendingRemoval(row);
        return;
      }
      removeShop(row.shopId, row.shop?.name ?? "お店");
    },
    [removeShop],
  );

  const handleConfirmRemoval = useCallback(() => {
    if (!pendingRemoval) return;
    removeShop(pendingRemoval.shopId, shopById.get(pendingRemoval.shopId)?.name ?? "お店");
    setPendingRemoval(null);
  }, [pendingRemoval, removeShop, shopById]);

  const handleRemoveProduct = useCallback(
    (shopId: number, product: string) => {
      const current = loadFavoriteEntries();
      const matches = (entry: FavoriteEntry) => entry.shopId === shopId && entry.product === product;
      const removed = current.filter(matches);
      saveFavoriteEntries(current.filter((entry) => !matches(entry)));
      offerUndo(product, removed);
    },
    [offerUndo],
  );

  const handleOpenMap = useCallback(() => {
    const ids = rows.filter((row) => row.location).map((row) => row.shopId);
    if (ids.length === 0) {
      router.push("/map");
      return;
    }
    saveSearchMapPayload({ ids, label: MAP_LABEL });
    router.push(`/map?search=1&label=${encodeURIComponent(MAP_LABEL)}`);
  }, [rows, router]);

  const handleSelectShop = useCallback(
    (shopId: number) => {
      const shop = shopById.get(shopId);
      if (shop) setSelectedShop(shop);
    },
    [shopById],
  );

  const isEmpty = rows.length === 0;

  return (
    <main className="min-h-screen bg-cream pb-24 text-nicchyo-ink">
      {/* スクロール中も残すのは、見出しと「地図でみる」だけにする。
          並び替えは一度決めれば触らないので、本文と一緒に流す */}
      <header className="sticky top-0 z-20 rounded-b-sheet bg-forest text-cream-raised shadow-photo">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-gutter pt-safe-top">
          <h1 className="flex min-w-0 items-center gap-2 py-4">
            <Heart aria-hidden size={28} fill="currentColor" className="text-sun" />
            <span className="text-3xl font-black leading-none tracking-tight">お気に入り</span>
            {!isEmpty && (
              <span className="shrink-0 rounded-chip bg-sun px-3 py-1 text-base font-black text-forest-deep">
                {rows.length}
              </span>
            )}
          </h1>

          {rows.some((row) => row.location) && (
            <button
              type="button"
              onClick={handleOpenMap}
              className="my-1.5 inline-flex min-h-tap shrink-0 items-center gap-2 rounded-full bg-cream-raised px-4 text-base font-bold text-forest transition active:scale-95"
            >
              <MapIcon size={22} />
              地図
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-xl px-gutter pb-4 pt-5">
        {isEmpty ? (
          <EmptyState onOpenMap={() => router.push("/map")} />
        ) : (
          <div className="space-y-5">
            <SortToggle value={sort} onChange={changeSort} />
            {sections.map((section) => (
              <section key={section.key}>
                {section.label && (
                  <h2 className="mb-2 flex items-baseline gap-2 px-1">
                    <span className="text-xl font-black text-forest">
                      {section.label}
                    </span>
                    <span className="text-base font-semibold text-nicchyo-ink/70">
                      {section.rows.length}店
                    </span>
                  </h2>
                )}

                <ul className="flex flex-col gap-5">
                  {section.rows.map((row) => (
                    <FavoriteRow
                      key={row.shopId}
                      row={row}
                      isLoadingShops={isLoading}
                      showChome={sort === "added"}
                      onSelectShop={handleSelectShop}
                      onRemoveShop={handleShopHeartClick}
                      onRemoveProduct={handleRemoveProduct}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <UndoToast
        undo={undos[undos.length - 1] ?? null}
        pendingCount={undos.length}
        onUndo={handleUndo}
        reduceMotion={!!prefersReducedMotion}
      />

      <RemoveShopFavoriteDialog
        productCount={pendingRemoval?.products.length ?? 0}
        open={!!pendingRemoval}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={handleConfirmRemoval}
        reduceMotion={!!prefersReducedMotion}
        zIndexClassName="z-50"
      />

      {selectedShop && (
        <ShopDetailBanner shop={selectedShop} onClose={() => setSelectedShop(null)} />
      )}

      <NavigationBar />
    </main>
  );
}

/** 並び替え。選択肢が2つなので、開くのではなくその場で切り替えられる形にする */
function SortToggle({ value, onChange }: { value: SortKey; onChange: (next: SortKey) => void }) {
  const options: { key: SortKey; label: string }[] = [
    { key: "place", label: "場所順" },
    { key: "added", label: "追加順" },
  ];

  return (
    <div
      role="group"
      aria-label="並び替え"
      className="inline-flex rounded-full bg-cream-raised p-1 ring-2 ring-forest"
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          onClick={() => onChange(option.key)}
          aria-pressed={value === option.key}
          className={`min-h-tap rounded-full px-5 text-base font-bold transition ${
            value === option.key ? "bg-forest text-cream-raised" : "text-forest"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function FavoriteRow({
  row,
  isLoadingShops,
  showChome,
  onSelectShop,
  onRemoveShop,
  onRemoveProduct,
}: {
  row: Row;
  isLoadingShops: boolean;
  /** 丁目で区切っていないときだけ、行のほうに丁目を出す */
  showChome: boolean;
  onSelectShop: (shopId: number) => void;
  onRemoveShop: (row: Row) => void;
  onRemoveProduct: (shopId: number, product: string) => void;
}) {
  const { shop } = row;
  const locale = useLocale();
  const previewImage = shop ? getShopPreviewImage(shop) : null;

  const place = shop
    ? nextMarketStatusLabel(shop, locale) ?? [showChome ? row.location?.chome : null, "マップで場所を確認"].filter(Boolean).join(" ・ ")
    : isLoadingShops
      ? "読み込み中"
      : "出店情報が見つかりません";

  return (
    <li className="overflow-hidden rounded-card bg-cream-raised shadow-photo">
      <div className="relative aspect-[16/10] w-full bg-forest-soft">
        <button
          type="button"
          onClick={() => onSelectShop(row.shopId)}
          className="absolute inset-0 text-left"
          aria-label={shop ? `${shop.name}の詳細を開く` : "お店の詳細を開く"}
        >
          {previewImage ? (
            <Image src={previewImage} alt="" fill className="object-cover" sizes="(min-width: 640px) 576px, 100vw" />
          ) : (
            <span className="flex h-full w-full items-center justify-center">
              <MarketStall className="w-1/2" />
            </span>
          )}
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-forest-deep/90 to-transparent" />
          <span className="absolute inset-x-4 bottom-3 flex items-end gap-3">
            <span className="shrink-0 rounded-chip bg-sun px-3 py-1 text-lg font-black leading-none text-forest-deep">
              {row.shopId}
            </span>
            <span className="min-w-0 flex-1 truncate text-2xl font-black leading-tight text-cream-raised">
              {shop?.name ?? (isLoadingShops ? "読み込み中…" : "出店情報なし")}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => onRemoveShop(row)}
          aria-label="お気に入りから外す"
          className="absolute right-3 top-3 inline-flex h-tap w-tap items-center justify-center rounded-full bg-cream-raised text-favorite-fg shadow-chip transition active:scale-90"
        >
          <Heart size={24} fill="currentColor" />
        </button>
      </div>
      <span className="sr-only">{place}</span>

      {row.products.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-4 py-3">
          {row.products.map((product) => {
            const price = shop?.productPrices?.[product] ?? null;
            return (
              <li key={product}>
                <span className="inline-flex h-tap items-center gap-1 rounded-full bg-favorite-bg pl-4 pr-1 text-base font-bold text-favorite-fg">
                  <span className="max-w-[10rem] truncate">{product}</span>
                  {price != null && (
                    <span className="text-sm font-bold opacity-70">¥{price.toLocaleString()}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveProduct(row.shopId, product)}
                    aria-label={`${product}をお気に入りから外す`}
                    className="inline-flex h-tap w-tap items-center justify-center rounded-full transition hover:bg-white active:scale-90"
                  >
                    <XIcon size={18} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function EmptyState({ onOpenMap }: { onOpenMap: () => void }) {
  return (
    <div className="flex min-h-[58vh] flex-col items-center justify-center px-6 text-center">
      <div className="relative w-56">
        <MarketStall />
        <span className="absolute -right-3 -top-3 flex h-16 w-16 items-center justify-center rounded-full bg-cream-raised text-favorite-fg shadow-photo ring-4 ring-forest">
          <Heart size={32} fill="currentColor" />
        </span>
      </div>
      <p className="mt-6 text-2xl font-black text-forest">♡ をためよう</p>
      <button
        type="button"
        onClick={onOpenMap}
        className="mt-6 inline-flex min-h-16 items-center gap-3 rounded-full bg-forest px-8 text-xl font-black text-cream-raised shadow-photo transition active:scale-[0.98]"
      >
        <MapIcon size={26} />
        地図でさがす
      </button>
    </div>
  );
}

/**
 * 外したものを戻す知らせ。
 *
 * ハート1つで消せるようにしている以上、取り消せることが前提になる。
 * 位置は下部ナビとセーフエリアの上。
 */
function UndoToast({
  undo,
  pendingCount,
  onUndo,
  reduceMotion,
}: {
  undo: UndoItem | null;
  /** まだ戻せるものの数。2件以上なら「あと何件戻せるか」を出す */
  pendingCount: number;
  onUndo: () => void;
  reduceMotion: boolean;
}) {
  return (
    <AnimatePresence>
      {undo && (
        <motion.div
          key={undo.id}
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
          transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none fixed inset-x-0 z-40 px-4"
          style={{ bottom: "calc(4.75rem + var(--safe-bottom, 0px))" }}
        >
          <div className="pointer-events-auto mx-auto flex max-w-sm items-center gap-3 rounded-card border border-white/10 bg-forest-deep/95 px-4 py-3 text-white shadow-2xl backdrop-blur-md">
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-bold">{undo.label}</p>
              <p className="text-sm text-white/75">
                お気に入りから外しました
                {pendingCount > 1 && ` ・ ほかに${pendingCount - 1}件戻せます`}
              </p>
            </div>
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex min-h-tap shrink-0 items-center rounded-full bg-white/15 px-4 text-base font-bold transition hover:bg-white/25 active:scale-95"
            >
              元に戻す
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

