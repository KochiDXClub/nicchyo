"use client";

import { useEffect, useState } from "react";
import type { PublicPlacement } from "@/app/api/admin/shops/[id]/location/publicPlacement";
import { showToast } from "@/lib/admin/toast";
import { AdminButton, AdminDefinitionList, AdminField, AdminNotice, AdminSelect } from "@/components/admin";
import { FieldCard, FieldDisclosure, fieldLinkClass, readError } from "./fieldFormParts";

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
  const mapStatus = !placement ? "確認できませんでした"
    : placement.status === "listed" ? "掲載中"
    : placement.status === "hidden" ? "一般公開停止中" : "ピンなし";
  return (
    <FieldCard title="お店の位置">
      <AdminDefinitionList
        items={[
          { key: "number", label: "店舗番号", value: <strong>{number ?? "未採番"}</strong> },
          ...(data && !failed
            ? [{
                key: "map",
                label: "公開マップ",
                value: (
                  <div className="space-y-1">
                    <strong>{mapStatus}</strong>
                    {placement?.labels.map((label) => <p key={label} className="text-base font-bold">{label}</p>)}
                    {placement?.href && <a className={fieldLinkClass} href={placement.href} target="_blank" rel="noopener noreferrer">
                      {placement.href === "/map" ? "公開マップ全体を開く" : "このお店を地図で見る"}
                    </a>}
                  </div>
                ),
              }]
            : []),
        ]}
      />
      {failed ? <AdminNotice tone="critical" announce="assertive">位置を取得できませんでした。再読み込みしてください。</AdminNotice>
        : !data ? <p className="text-sm text-nicchyo-ink/70">位置を確認中…</p> : <>
          {conflicts.map(({date, labels}) => (
            <AdminNotice key={labels.join()} tone="warning" title={`要確認　${date} に同じ市で複数の配置記録があります。`}>
              {labels.map((label) => <span key={label} className="block">{label}</span>)}
            </AdminNotice>
          ))}
          {data.current?.sharedPlace ? <p className="text-sm text-nicchyo-ink">出店位置 {data.current.markerNumber} の区画を使用しています。</p> :
            <FieldDisclosure summary={<span>現場記録　{markerId !== savedMarkerId ? "変更中（未保存）" : saved?.label ?? "未登録"}</span>}>
              <div className="space-y-3">
                <AdminField label="現場で確認した出店位置（新しい店は未登録でも可）" hint="公開マップの位置は変わりません。">
                  <AdminSelect disabled={locationBusy} value={markerId} onChange={(e) => setSelection(e.target.value)}>
                    <option value="">未登録</option>
                    {data.locations.map((row) => <option key={row.markerId} value={row.markerId}>{row.label}</option>)}
                  </AdminSelect>
                </AdminField>
                <AdminButton
                  variant="primary"
                  block
                  onClick={() => void saveMarkerLink()}
                  loading={locationBusy}
                  loadingText="保存しています…"
                  disabled={markerId === savedMarkerId}
                >
                  {markerId || !savedMarkerId ? "現場記録を保存" : "現場記録の紐づけを外す"}
                </AdminButton>
              </div>
            </FieldDisclosure>}
          {single.length > 0 && <FieldDisclosure summary="過去の配置記録（各市の最新日）">
            <div className="space-y-1 text-sm text-nicchyo-ink">
              {single.map(({date, labels}) => <p key={labels.join()}>{date}　{labels.join(" ／ ")}</p>)}
            </div>
          </FieldDisclosure>}
          <a className={fieldLinkClass} href="/admin/map-edit" target="_blank" rel="noopener noreferrer">地図編集で区画の座標を直す</a>
        </>}
    </FieldCard>
  );
}
