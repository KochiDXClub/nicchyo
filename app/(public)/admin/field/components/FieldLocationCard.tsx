"use client";

import { useEffect, useState } from "react";
import type { PublicPlacement } from "@/app/api/admin/shops/[id]/location/publicPlacement";
import { showToast } from "@/lib/admin/toast";
import { Card, Field, buttonClass, inputClass, readError } from "./fieldFormParts";

type Overview = {
  placement: PublicPlacement | null;
  history: { date: string; labels: string[] }[];
  locations: { markerId: string; label: string }[];
  current: { markerId: string | null; sharedPlace?: boolean; markerNumber?: number } | null;
};

export function FieldLocationCard({ shopId, number, listingStatus }: {
  shopId: string; number?: number | null; listingStatus: string;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [selection, setSelection] = useState<string | null>(null);
  const savedMarkerId = data?.current?.markerId ?? "";
  const markerId = selection ?? savedMarkerId;
  const [locationBusy, setLocationBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`/api/admin/shops/${shopId}/location/overview`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const result: Overview = await res.json();
        if (!active) return;
        setData(result);
        setFailed(false);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [shopId, listingStatus]);

  /** 店を出店位置（マーカー）に紐づけて保存する。座標は店が持たない（位置はマーカーが持つ） */
  const saveMarkerLink = async () => {
    setLocationBusy(true);
    try {
      const res = await fetch(`/api/admin/shops/${shopId}/location`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markerId: markerId || null }),
      });
      if (!res.ok) throw new Error((await readError(res, "紐づけを保存できませんでした")).message);
      showToast.success(markerId ? "現場記録を保存しました" : "現場記録の紐づけを外しました");
      setData((previous) => previous && { ...previous, current: { markerId: markerId || null } });
      setSelection(null);
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "紐づけを保存できませんでした");
    } finally {
      setLocationBusy(false);
    }
  };

  const placement = data?.placement;
  const saved = data?.locations.find((row) => row.markerId === savedMarkerId);
  const single = data?.history.filter((group) => group.labels.length === 1) ?? [];
  const conflicts = data?.history.filter((group) => group.labels.length > 1) ?? [];
  return (
    <Card title="お店の位置">
      <p className="text-sm">店舗番号　<strong>{number ?? "未採番"}</strong></p>
      {failed ? <p role="alert">位置を取得できませんでした。再読み込みしてください。</p>
        : !data ? <p>位置を確認中…</p> : <>
          <div className="space-y-2 rounded-card bg-nicchyo-base p-3 text-sm">
            <p>公開マップ　<strong>{!placement ? "確認できませんでした"
              : placement.status === "listed" ? "掲載中"
              : placement.status === "hidden" ? "一般公開停止中" : "ピンなし"}</strong></p>
            {placement?.labels.map((label) => <p key={label} className="text-base font-bold">{label}</p>)}
            {placement?.href && <a className="inline-block underline" href={placement.href} target="_blank" rel="noopener noreferrer">
              {placement.href === "/map" ? "公開マップ全体を開く" : "このお店を地図で見る"}
            </a>}
          </div>
          {conflicts.map(({date, labels}) => (
            <p key={labels.join()} className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <strong>要確認　{date} に同じ市で複数の配置記録があります。</strong><br />
              {labels.map((label) => <span key={label} className="block">{label}</span>)}
            </p>
          ))}
          {data.current?.sharedPlace ? <p>出店位置 {data.current.markerNumber} の区画を使用しています。</p> :
            <details>
              <summary className="cursor-pointer py-2 font-semibold">現場記録　{markerId !== savedMarkerId ? "変更中（未保存）" : saved?.label ?? "未登録"}</summary>
              <div className="space-y-3 pt-2">
                <Field label="現場で確認した出店位置（新しい店は未登録でも可）">
                  <select disabled={locationBusy} value={markerId} onChange={(e) => setSelection(e.target.value)} className={inputClass}>
                    <option value="">未登録</option>
                    {data.locations.map((row) => <option key={row.markerId} value={row.markerId}>{row.label}</option>)}
                  </select>
                </Field>
                <p className="text-sm">公開マップの位置は変わりません。</p>
                <button type="button" onClick={() => void saveMarkerLink()} disabled={locationBusy || markerId === savedMarkerId}
                  className={`${buttonClass} w-full bg-nicchyo-ink text-white`}>
                  {locationBusy ? "保存しています…" : markerId || !savedMarkerId ? "現場記録を保存" : "現場記録の紐づけを外す"}
                </button>
              </div>
            </details>}
          {single.length > 0 && <details className="text-sm">
            <summary className="cursor-pointer py-2">過去の配置記録（各市の最新日）</summary>
            {single.map(({date, labels}) => <p key={labels.join()}>{date}　{labels.join(" ／ ")}</p>)}
          </details>}
          <a className="inline-block text-sm underline" href="/admin/map-edit" target="_blank" rel="noopener noreferrer">地図編集で区画の座標を直す</a>
        </>}
    </Card>
  );
}
