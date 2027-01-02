"use client";

/**
 * 現場で、住所録（2024年版）に無い店舗を新しく登録する。
 * 店名（とカテゴリ）だけで店舗を作り、続きは編集画面で入れる。作った店舗は掲載許可が「未取得」なので、
 * 許可を取って「許可済み」にするまで来訪者には出ない。
 * 登録済みの店舗と同じ名前なら、二重に作らないよう、先にその店舗を見せて確かめる。
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { showToast } from "@/lib/admin/toast";
import { describeShopPlace } from "../shopPlace";
import { findSameNameShops } from "@/lib/admin/shopName";
import {
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminNotice,
  AdminPanel,
  AdminSelect,
} from "@/components/admin";

type Category = { id: string; name: string };
type FieldMarker = { markerId: string; marketId: string; markerNumber: number | null };
type FieldMarket = { id: string; name: string };
type ExistingShop = { id: string; name: string; storeNumber: number | null };

export function NewShopForm({ shops, onClose }: { shops: ExistingShop[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [markets, setMarkets] = useState<FieldMarket[]>([]);
  const [markers, setMarkers] = useState<FieldMarker[]>([]);
  const [marketId, setMarketId] = useState("");
  const [markerId, setMarkerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmedDuplicate, setConfirmedDuplicate] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/categories");
        if (res.ok) setCategories(((await res.json()) as { categories: Category[] }).categories ?? []);
      } catch {
        // カテゴリは任意。取れなくても店名だけで作れる
      }
      try {
        const res = await fetch("/api/admin/field-markers");
        if (res.ok) {
          const data = (await res.json()) as { markets?: FieldMarket[]; markers?: FieldMarker[] };
          setMarkets(data.markets ?? []);
          setMarkers(data.markers ?? []);
        }
      } catch {
        // 出店位置は任意。取れなくても店は作れる
      }
    })();
  }, []);

  const duplicates = useMemo(() => {
    return findSameNameShops(name, shops);
  }, [name, shops]);

  const create = async () => {
    const trimmed = name.trim();
    if (trimmed === "") {
      showToast.error("店名を入力してください");
      return;
    }
    if (duplicates.length > 0 && !confirmedDuplicate) {
      showToast.error("同じ名前の店舗があります。確かめてください");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shop_name: trimmed,
          category_id: categoryId || null,
          marker_id: markerId || null,
          // 同じ名前の店があっても、別の店だと確かめたうえで作る（サーバー側の確認を通すため）
          confirm_duplicate: confirmedDuplicate,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "店舗を作れませんでした");
      showToast.success("店舗を作りました。続きの情報を入れてください");
      router.push(`/admin/field/${data.id}`);
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "店舗を作れませんでした");
      setBusy(false);
    }
  };

  return (
    <AdminPanel
      as="section"
      title="新しい店舗を登録"
      description="2024年の住所録に無い店舗を作ります。作った店舗は「許可が未取得」で、許可を取って「許可済み」にするまで来訪者には出ません。"
      actions={
        <AdminButton variant="ghost" size="sm" onClick={onClose}>
          閉じる
        </AdminButton>
      }
    >
      <div className="space-y-4">
        <AdminField label="店名">
          <AdminInput
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setConfirmedDuplicate(false);
            }}
            maxLength={100}
          />
        </AdminField>
        <AdminField label="市">
          <AdminSelect
            value={marketId}
            onChange={(e) => {
              // 市を変えたら、前の市の出店位置は外す（別の市の位置が残らないように）
              setMarketId(e.target.value);
              setMarkerId("");
            }}
          >
            <option value="">市を選んでください</option>
            {markets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="出店位置（あとで選んでもよい）">
          <AdminSelect value={markerId} onChange={(e) => setMarkerId(e.target.value)} disabled={marketId === ""}>
            <option value="">（選ばない）</option>
            {markers
              .filter((m) => m.marketId === marketId)
              .map((m) => (
                <option key={m.markerId} value={m.markerId}>
                  出店位置 {m.markerNumber ?? "（番号なし）"}
                </option>
              ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="カテゴリ（あとで入れてもよい）">
          <AdminSelect value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">未設定</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </AdminSelect>
        </AdminField>

        {duplicates.length > 0 ? (
          <AdminNotice tone="warning" announce="assertive" title="同じ名前の店舗がすでにあります">
            <ul className="space-y-1">
              {duplicates.map((s) => { const place = describeShopPlace(s); return (
                <li key={s.id}>
                  <Link href={`/admin/field/${s.id}`} className="inline-flex min-h-tap items-center text-nicchyo-ink underline">
                    {s.name}
                    {place ? ` ${place}` : ""}
                  </Link>
                </li>
              ); })}
            </ul>
            <AdminCheckbox
              label="別の店舗なので、新しく作る"
              checked={confirmedDuplicate}
              onChange={(e) => setConfirmedDuplicate(e.target.checked)}
            />
          </AdminNotice>
        ) : null}

        <AdminButton
          variant="primary"
          block
          onClick={() => void create()}
          loading={busy}
          loadingText="作っています…"
          disabled={name.trim() === "" || (duplicates.length > 0 && !confirmedDuplicate)}
        >
          この店舗を作る
        </AdminButton>
      </div>
    </AdminPanel>
  );
}
