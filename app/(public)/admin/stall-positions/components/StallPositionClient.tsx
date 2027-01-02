"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminButton, AdminField, AdminLoadingState, AdminNotice, AdminPanel, AdminSelect, EmptyState } from "@/components/admin";
import { MarketScope } from "@/components/admin/MarketScope";
import { compareAlongStreet, estimateStallPosition } from "@/lib/map/otesuji";
import { formatMarketAddress } from "@/lib/market-schedule/address";
import { placeName } from "@/lib/market-schedule/dayPlan";
import type { StallPosition, StallPositionSheet } from "@/lib/market/stallPosition";

const PositionMap = dynamic(() => import("./PositionMap").then((module) => module.PositionMap), { ssr: false, loading: () => <AdminLoadingState /> });

/** 地図の上で指したときの、見込みの誤差（m） */
const PIN_ACCURACY = 1;
type LatLng = { lat: number; lng: number };
type Message = { tone: "success" | "critical"; text: string };

/** 画面に出す理由と、応答の番号。つながらなかったときは 0 */
class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init).catch(() => null);
  const body = (await response?.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response?.ok && body) return body;
  if (response?.status === 401) throw new RequestError("ログインが切れています。別のタブでログインし直してから、もう一度お試しください", 401);
  throw new RequestError(body?.error ?? "通信に失敗しました。電波の状態を確かめて、もう一度お試しください", response?.status ?? 0);
}

export function StallPositionClient() {
  return <MarketScope>{(scope) => <PositionSheet {...scope} />}</MarketScope>;
}

function PositionSheet({ market, loaded, lock }: { market: string | null; loaded: (sheet: StallPositionSheet) => void; lock: (busy: boolean) => void }) {
  const [sheet, setSheet] = useState<StallPositionSheet | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [aim, setAim] = useState<LatLng | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const next = await request<StallPositionSheet>(`/api/admin/stall-positions${market ? `?market=${market}` : ""}`);
      setSheet(next);
      loaded(next);
    } catch (error) {
      setFailed((error as Error).message);
    }
    // loaded は描画ごとに作り直されるが、中身は同じ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market]);
  useEffect(() => void load(), [load]);

  const places = useMemo(() => [...(sheet?.places ?? [])].sort(compareAlongStreet), [sheet?.places]);
  const records = useMemo(() => new Map(sheet?.positions.map((position) => [position.location_id, position])), [sheet?.positions]);
  const dots = useMemo(
    () => places.map((place) => {
      const record = records.get(place.id);
      const at = record ? { lat: record.latitude, lng: record.longitude } : estimateStallPosition(place);
      return { id: place.id, label: place.official_number == null ? place.marker_code ?? String(place.store_number) : formatMarketAddress({ main: place.official_number, branch: place.branch_number }), recorded: Boolean(record), ...at };
    }),
    [places, records],
  );

  if (failed) return <AdminNotice tone="critical" announce="assertive">{failed}<AdminButton size="sm" onClick={() => void load()}>読み直す</AdminButton></AdminNotice>;
  if (!sheet) return <AdminLoadingState />;
  if (dots.length === 0) return <EmptyState title="区画がまだありません" description="マップ編集で出店場所を作ると、ここで実際の位置を記録できます。" />;

  const index = Math.max(0, dots.findIndex((dot) => (selectedId ? dot.id === selectedId : !dot.recorded)));
  const current = dots[index];
  const record = records.get(current.id);
  const select = (id: string) => {
    setSelectedId(id);
    setAim(null);
  };
  // 選択中の点を押しても地図は動かないので、合わせた位置を捨てない
  const pick = (id: string) => {
    if (!saving && id !== current.id) select(id);
  };
  const step = (by: number) => {
    setMessage(null);
    select(dots[index + by].id);
  };

  async function save() {
    const at = aim ?? current;
    setSaving(true);
    lock(true);
    setMessage(null);
    try {
      const { version } = await request<{ version: number }>("/api/admin/stall-positions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marketId: sheet!.market.id, locationId: current.id, expected: record?.version ?? null,
          latitude: at.lat, longitude: at.lng, facing: record?.facing ?? null, method: "pin", accuracyM: PIN_ACCURACY,
        }),
      });
      const saved: StallPosition = {
        location_id: current.id, version, latitude: at.lat, longitude: at.lng, facing: record?.facing ?? null,
        method: "pin", accuracy_m: PIN_ACCURACY, recorded_at: new Date().toISOString(),
      };
      setSheet((old) => old && { ...old, positions: [...old.positions.filter((position) => position.location_id !== current.id), saved] });
      setMessage({ tone: "success", text: `${placeName(places[index])} の位置を記録しました` });
      select(dots[index + 1]?.id ?? current.id);
    } catch (error) {
      if (error instanceof RequestError && error.status === 409) {
        // 古い記録を見たままでは何度押しても断られるので、先に直された位置を出す
        await load();
        select(current.id);
        setMessage({ tone: "critical", text: `${placeName(places[index])} は、ほかの人が先に直しています。最新の位置を出したので、確かめてから記録してください` });
      } else setMessage({ tone: "critical", text: (error as Error).message });
    } finally {
      setSaving(false);
      lock(false);
    }
  }

  return (
    <AdminPanel
      title={`記録 ${records.size} / ${dots.length} か所`}
      description="地図を動かして、屋台の中心を赤い十字に合わせます。白い点は推定、緑の点は記録済みです。黄色い線は車道の縁、緑の帯は中央分離帯です。"
    >
      <div className="space-y-4">
        <AdminField label="区画">
          <AdminSelect value={current.id} disabled={saving} onChange={(event) => select(event.target.value)}>
            {dots.map((dot, i) => <option key={dot.id} value={dot.id}>{placeName(places[i])}（{dot.recorded ? "記録済み" : "推定"}）</option>)}
          </AdminSelect>
        </AdminField>
        <PositionMap dots={dots} selectedId={current.id} start={current} aimed={aim !== null} onAim={setAim} onPick={pick} />
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <AdminButton disabled={saving || index === 0} onClick={() => step(-1)}>前の区画</AdminButton>
          <AdminButton variant="primary" className="col-span-2 row-start-1" loading={saving} loadingText="記録しています" onClick={() => void save()}>十字の位置で記録</AdminButton>
          <AdminButton disabled={saving || index === dots.length - 1} onClick={() => step(1)}>次の区画</AdminButton>
        </div>
        {message && <AdminNotice tone={message.tone} announce={message.tone === "success" ? "polite" : "assertive"}>{message.text}</AdminNotice>}
      </div>
    </AdminPanel>
  );
}
