"use client";
import { useEffect, useState } from "react";
import type { PlaceRow, ScheduleAdminData } from "@/lib/market-schedule/adminTypes";
import { formatMarketAddress } from "@/lib/market-schedule/address";
import { AdminNotice } from "@/components/admin";
import { FieldCard, fieldLinkClass } from "./fieldFormParts";

/** 店舗ごとの出店先。場所の位置と予定の編集は、それぞれの管理画面へ移動する。 */
export function FieldMarketPlaceCard({ shopId }: { shopId: string }) {
  const [data, setData] = useState<ScheduleAdminData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void fetch(`/api/admin/market-schedule?vendor=${encodeURIComponent(shopId)}`, { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("出店場所を取得できませんでした");
      const result = await response.json() as ScheduleAdminData;
      if (active) setData(result);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "取得できませんでした"); });
    return () => { active = false; };
  }, [shopId]);
  const memberships = data?.memberships.filter((item) => item.vendor_id === shopId) ?? [];
  const oldPlaceId = data?.vendors.find((item) => item.id === shopId)?.market_place_id;
  const oldPlace = oldPlaceId && !memberships.some((item) => item.location_id === oldPlaceId) ? data?.places.find((item) => item.id === oldPlaceId) : null;
  const marketName = (place?: PlaceRow) => data?.markets?.find((item) => item.id === place?.market_id)?.name;
  const legacyLocations = [...new Set((data?.legacyAssignments ?? []).filter((item) => item.vendor_id === shopId && item.location_id !== oldPlaceId && !memberships.some((member) => member.location_id === item.location_id)).map((item) => item.location_id))];
  return <FieldCard title="出店場所・予定" hint="出店する場所や日付は、市ごとに出店予定管理で変更できます。予定が公開地図に反映されるかは、出店予定管理で市を選ぶと確認できます。">
    {error && <AdminNotice tone="critical" announce="assertive">{error}</AdminNotice>}
    {oldPlace && <AdminNotice tone="warning">旧形式の登録「{marketName(oldPlace)} {oldPlace.place_name || `区画 ${oldPlace.store_number}`}」はまだ予定管理に移行されていません。開始日を確認して登録してください。</AdminNotice>}
    {legacyLocations.length > 0 && <AdminNotice tone="warning">旧データに未移行の配置が {legacyLocations.length} 件あります。出店予定管理で場所と日付を確認してください。</AdminNotice>}
    {data && (memberships.length ? <ul className="divide-y divide-line rounded-btn text-sm text-nicchyo-ink ring-1 ring-line">{memberships.map((member) => {
      const place = data.places.find((item) => item.id === member.location_id);
      const address = place?.official_number != null ? formatMarketAddress({ main: place.official_number, branch: place.branch_number }) : null;
      const periods = data.periods.filter((item) => item.membership_id === member.id).sort((a,b) => b.starts_on.localeCompare(a.starts_on));
      return <li key={member.id} className="space-y-1 px-3 py-3">{marketName(place) && <span className="mr-2 text-xs text-nicchyo-ink/70">{marketName(place)}</span>}<strong>{place?.place_name || (address ? `住所 ${address}` : `住所未設定（区画 ${place?.store_number ?? "不明"}）`)} ／ 店舗{member.vendor_number}</strong>{address && place?.place_name && <span>（住所 {address}）</span>}<ul className="text-xs text-nicchyo-ink/70">{periods.map((period) => <li key={period.id}>{period.starts_on}〜{period.ends_on ?? "継続中"}</li>)}</ul>{place && <a className={fieldLinkClass} href={`/admin/market-schedule?location=${encodeURIComponent(place.id)}&vendor=${encodeURIComponent(shopId)}`}>この場所の予定を管理</a>}</li>;
    })}</ul> : <p className="text-sm text-nicchyo-ink">出店予定に登録した場所はありません。</p>)}
    <a className={fieldLinkClass} href={`/admin/market-schedule?vendor=${encodeURIComponent(shopId)}`}>この店舗の出店予定を管理</a>
  </FieldCard>;
}
