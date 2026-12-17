"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  AdminDefinitionList,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  ErrorBoundary,
  adminButtonClass,
} from "@/components/admin";
import { PAYMENT_OPTIONS, RAIN_OPTIONS } from "@/lib/vendor/storeOptions";
import type { AdminShopDetail } from "@/lib/admin/shopEdit";
import { ListingStatusBadge } from "../ListingStatusBadge";
import { ShopAccountSection } from "./components/ShopAccountSection";
import { ShopMarkerSection } from "./components/ShopMarkerSection";
import { ShopFieldMemoSection } from "./components/ShopFieldMemoSection";


const EMPTY = "未入力";

type Item = { label: ReactNode; value: ReactNode; key?: string };

/** 見出し付きの白い面に「項目名：値」を並べる（閲覧のみのまとまり） */
function Section({ title, items }: { title: string; items: Item[] }) {
  return (
    <AdminPanel as="section" title={title}>
      <AdminDefinitionList items={items} />
    </AdminPanel>
  );
}

const muted = (text: string) => <span className="text-nicchyo-ink/70">{text}</span>;
const orEmpty = (value: string | null | undefined) => (value ? value : muted(EMPTY));

function AdminShopDetailContent() {
  const { permissions, isLoading } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [shop, setShop] = useState<AdminShopDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!permissions.isAdmin) router.push("/");
  }, [isLoading, permissions.isAdmin, router]);

  useEffect(() => {
    if (isLoading || !permissions.isAdmin || !id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/shops/${id}`);
        if (res.status === 404) throw new Error("店舗が見つかりません");
        if (!res.ok) throw new Error("店舗の取得に失敗しました");
        const data = (await res.json()) as { shop: AdminShopDetail };
        if (!cancelled) setShop(data.shop);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "店舗の取得に失敗しました");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, isLoading, permissions.isAdmin]);

  if (isLoading || !permissions.isAdmin) return null;

  const products = shop?.main_products ?? [];
  const prices = shop?.main_product_prices ?? {};
  const payments = (shop?.payment_methods ?? []).map((key) => PAYMENT_OPTIONS.find((o) => o.key === key)?.label ?? key);
  const rain = RAIN_OPTIONS.find((o) => o.key === shop?.rain_policy)?.label ?? (shop?.rain_policy === "tent" ? "テントで出店" : null);

  return (
    <AdminPage
      title={shop?.shop_name ?? "店舗の詳細"}
      description="店舗の登録内容を確認できます（閲覧のみ）"
      width="form"
      actions={
        <Link href="/admin/shops" className={adminButtonClass({ variant: "secondary", size: "sm" })}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          一覧へ
        </Link>
      }
    >
      {error ? (
        <AdminNotice tone="critical" announce="assertive">
          {error}
        </AdminNotice>
      ) : !shop ? (
        <AdminLoadingState />
      ) : (
        <>
          <Section
            title="掲載の許可"
            items={[
              {
                label: "掲載許可",
                value: (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <ListingStatusBadge status={shop.listing_status} />
                    {shop.listing_status !== "allowed" ? (
                      <span className="text-xs text-nicchyo-ink/70">来訪者には表示されません</span>
                    ) : null}
                  </span>
                ),
              },
              {
                label: "写真の使用",
                value: (
                  <>
                    {shop.photo_use_allowed ? "許可あり" : "許可なし（未確認を含む）"}
                    <span className="mt-1 block text-xs text-nicchyo-ink/70">記録のみです。すでにある写真が来訪者に表示されるかどうかには使われていません。</span>
                  </>
                ),
              },
              { label: "許可をもらった日", value: orEmpty(shop.listing_consented_on) },
              { label: "許可のメモ", value: orEmpty(shop.listing_consent_note) },
            ]}
          />

          <Section
            title="基本情報"
            items={[
              { label: "店名", value: shop.shop_name },
              { label: "店番", value: shop.store_number != null ? `${shop.store_number} 番` : muted("位置が未登録") },
              { label: "カテゴリ", value: orEmpty(shop.category_name) },
              { label: "店主名", value: orEmpty(shop.owner_name) },
              { label: "こだわり", value: orEmpty(shop.strength) },
              { label: "出店スタイル", value: orEmpty(shop.style) },
              {
                label: "店舗写真",
                value: (
                  <>
                    {shop.shop_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={shop.shop_image_url} alt={`${shop.shop_name}の写真`} className="max-h-60 max-w-full rounded-btn ring-1 ring-line" />
                    ) : (
                      muted(EMPTY)
                    )}
                    {shop.shop_image_url && shop.shop_image_kind === "panorama" ? (
                      <span className="mt-1 block text-xs font-semibold text-nicchyo-ink/70">全周カメラ（360°）の写真</span>
                    ) : null}
                  </>
                ),
              },
            ]}
          />

          <Section
            title="商品と価格"
            items={
              products.length === 0
                ? [{ label: "主な商品", value: muted(EMPTY) }]
                : products.map((name) => ({
                    key: name,
                    label: name,
                    value: typeof prices[name] === "number" ? `${prices[name]!.toLocaleString()}円` : muted("価格未入力"),
                  }))
            }
          />

          <Section
            title="出店の情報"
            items={[
              {
                label: "営業時間",
                value:
                  shop.business_hours_start && shop.business_hours_end
                    ? `${shop.business_hours_start} 〜 ${shop.business_hours_end}`
                    : orEmpty(null),
              },
              { label: "決済方法", value: payments.length > 0 ? payments.join("、") : orEmpty(null) },
              { label: "雨天時", value: orEmpty(rain) },
            ]}
          />

          <Section
            title="SNS・ホームページ"
            items={[
              { label: "Instagram", value: orEmpty(shop.sns_instagram) },
              { label: "X", value: orEmpty(shop.sns_x) },
              { label: "ホームページ", value: orEmpty(shop.sns_hp) },
            ]}
          />

          <ShopMarkerSection vendorId={shop.id} />
          <ShopFieldMemoSection vendorId={shop.id} />

          <ShopAccountSection vendorId={shop.id} />

          <p className="text-right text-xs text-nicchyo-ink/70">
            最終更新: {shop.updated_at ? new Date(shop.updated_at).toLocaleString("ja-JP") : "-"}
          </p>
        </>
      )}
    </AdminPage>
  );
}

export default function AdminShopDetailPage() {
  return (
    <ErrorBoundary>
      <AdminShopDetailContent />
    </ErrorBoundary>
  );
}
