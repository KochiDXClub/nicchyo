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
      .filter((s) => q === "" || s.name.toLowerCase().includes(q) || (s.placeName?.toLowerCase().includes(q) ?? false) || (s.storeNumber !== null && String(s.storeNumber) === q) || (s.places?.some((place) => place.name?.toLowerCase().includes(q) || String(place.storeNumber) === q) ?? false))
      // 店番の順（位置が未登録の店舗は後ろ）
      .sort((a, b) => (a.storeNumber ?? Infinity) - (b.storeNumber ?? Infinity) || a.name.localeCompare(b.name, "ja"));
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
            placeholder="店名、または店番の数字"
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
                return (
                  <AdminListItem
                    key={shop.id}
                    href={`/admin/field/${shop.id}`}
                    leading={
                      <span
                        className={cn(
                          "flex h-12 w-12 shrink-0 items-center justify-center rounded-btn text-lg font-bold",
                          shop.storeNumber !== null || shop.hasLocation
                            ? "bg-status-good-bg text-status-good-fg"
                            : "bg-nicchyo-ink/[0.05] text-nicchyo-ink/70"
                        )}
                        aria-label={multiple ? "出店場所が複数" : shop.storeNumber !== null ? `店番 ${shop.storeNumber}` : shop.hasLocation ? "店番なし・位置は記録済み" : "位置が未登録"}
                      >
                        {multiple ? "複数" : shop.storeNumber ?? "–"}
                      </span>
                    }
                    title={<span className="block truncate text-base font-semibold">{shop.name}</span>}
                    meta={
                      <>
                        {shop.placeName && <span className="block truncate">出店場所：{shop.placeName}</span>}
                        {multiple && <span className="block">登録場所（旧配置を含む）：{shop.places?.map((place) => place.name || String(place.storeNumber)).join("、")}</span>}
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
