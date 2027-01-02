"use client";

export const dynamic = "force-dynamic";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { Plus, Store } from "lucide-react";
import {
  AdminButton,
  AdminField,
  AdminInput,
  AdminList,
  AdminListItem,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  EmptyState,
  ErrorBoundary,
  FilterChip,
  adminChipRowClass,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import type { AdminShop } from "@/app/api/admin/shops/route";
import { ListingStatusBadge } from "../shops/ListingStatusBadge";
import { compareShopPlaces, shopPlaceName, describeShopPlace, matchesShopPlace } from "./shopPlace";
import { NewShopForm } from "./components/NewShopForm";

type Filter = "all" | "unlisted" | "noLocation" | "noPhoto";

const FILTERS: { key: Filter; label: string; match: (s: AdminShop) => boolean }[] = [
  { key: "all", label: "すべて", match: () => true },
  { key: "unlisted", label: "許可が未取得", match: (s) => s.listingStatus === "pending" },
  { key: "noLocation", label: "位置が未登録", match: (s) => !s.hasLocation },
  { key: "noPhoto", label: "写真なし", match: (s) => !s.hasPhoto },
];

function FieldListContent() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();
  const [shops, setShops] = useState<AdminShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isAdmin) router.push("/");
  }, [isLoading, permissions.isAdmin, router]);

  useEffect(() => {
    if (isLoading || !permissions.isAdmin) return;
    (async () => {
      try {
        const res = await fetch("/api/admin/shops");
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { shops: AdminShop[] };
        setShops(Array.isArray(data.shops) ? data.shops : []);
      } catch {
        setError("店舗を取得できませんでした。電波の良いところで開き直してください");
      } finally {
        setLoading(false);
      }
    })();
  }, [isLoading, permissions.isAdmin]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, shops.filter(f.match).length])) as Record<Filter, number>, [shops]);

  const visible = useMemo(() => {
    const active = FILTERS.find((f) => f.key === filter)!;
    const q = query.trim().toLowerCase();
    return shops
      .filter(active.match)
      .filter((s) => q === "" || s.name.toLowerCase().includes(q) || matchesShopPlace(s, q))
      .sort((a, b) => compareShopPlaces(a, b) || a.name.localeCompare(b.name, "ja"));
  }, [shops, filter, query]);

  if (isLoading || !permissions.isAdmin) return null;

  return (
    <AdminPage title="現場登録" width="list">
      {isCreating ? (
        <NewShopForm shops={shops} onClose={() => setIsCreating(false)} />
      ) : (
        <AdminButton
          className="w-full sm:w-auto"
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setIsCreating(true)}
        >
          新しい店舗を登録（住所録に無い店）
        </AdminButton>
      )}
      <section aria-label="店舗の一覧" className="space-y-3">
        <AdminField label="店舗を探す">
          <AdminInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="店名、または住所番号"
          />
        </AdminField>
        <div className={adminChipRowClass}>
          {FILTERS.map((f) => (
            <FilterChip key={f.key} active={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} {loading ? "" : counts[f.key]}
            </FilterChip>
          ))}
        </div>

        {error ? (
          <AdminNotice tone="critical" announce="assertive">
            {error}
          </AdminNotice>
        ) : loading ? (
          <AdminLoadingState />
        ) : visible.length === 0 ? (
          <EmptyState icon={Store} title="該当する店舗がありません" />
        ) : (
          <AdminPanel padding="none">
            <AdminList label="店舗">
              {visible.map((shop) => {
                const multiple = (shop.places?.length ?? 0) > 1;
                const place = describeShopPlace(shop);
                return (
                  <AdminListItem
                    key={shop.id}
                    href={`/admin/field/${shop.id}`}
                    leading={
                      <span
                        className={cn(
                          "flex h-12 min-w-12 shrink-0 items-center justify-center whitespace-nowrap rounded-btn px-1 font-bold",
                          // 枝番のある住所（123-4）も枠に収める
                          (shop.places?.[0]?.address?.length ?? 0) > 4 ? "text-sm" : "text-lg",
                          shop.storeNumber !== null || shop.hasLocation
                            ? "bg-status-good-bg text-status-good-fg"
                            : "bg-nicchyo-ink/[0.05] text-nicchyo-ink/70"
                        )}
                        aria-label={multiple ? "出店場所が複数" : place ?? (shop.hasLocation ? "住所未設定・位置は記録済み" : "位置が未登録")}
                      >
                        {multiple ? "複数" : shop.places?.[0]?.address ?? "–"}
                      </span>
                    }
                    title={<span className="block truncate text-base font-semibold">{shop.name}</span>}
                    meta={
                      <>
                        {multiple && <span className="block">登録場所（旧配置を含む）：{shop.places?.map(shopPlaceName).join("、")}</span>}
                        {!multiple && place && !shop.places?.[0]?.address && <span className="block text-xs">{place}</span>}
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <ListingStatusBadge status={shop.listingStatus} />
                          {!shop.hasPhoto ? <Badge>写真なし</Badge> : null}
                          {shop.category !== "未分類" ? <Badge>{shop.category}</Badge> : null}
                        </span>
                      </>
                    }
                  />
                );
              })}
            </AdminList>
          </AdminPanel>
        )}
      </section>
    </AdminPage>
  );
}

export default function AdminFieldPage() {
  return (
    <ErrorBoundary>
      <FieldListContent />
    </ErrorBoundary>
  );
}
