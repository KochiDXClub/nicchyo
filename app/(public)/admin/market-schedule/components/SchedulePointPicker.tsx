"use client";

import type { SizeLayers } from "../../../map-edit/v3/slotSymbols";
import type { PlannedDay } from "@/lib/market-schedule/calendar";
import { useEffect, useMemo, useRef, useState } from "react";
import "../../../map-edit/v3/mapEditor.css";
import MapEditCanvasMapLibre from "../../../map-edit/v3/components/MapEditCanvasMapLibre";
import { useMapEditData } from "../../../map-edit/v3/useMapEditData";
import type { CanvasHandlers } from "../../../map-edit/v3/types";
import type { EntityChange } from "../../../map-edit/v3/editHistory";
import { resolveSlotPositions } from "@/lib/map/roadSlotPosition";

/**
 * 出店場所を地図の上で選ぶ（マップ編集ページと同じ地図の描画を使う）。
 *
 * 地図の描画は MapEditCanvasMapLibre をそのまま使い、区画の位置はマップ編集と同じ
 * `/api/admin/map-layout` から読む。この画面では読むだけなので、道・区画・建物の
 * 編集操作はすべて無効にし、区画を押したときだけ場所を選ぶ。
 */
const NO_CHANGES: EntityChange[] = [];
const NO_KEYS: ReadonlySet<string> = new Set<string>();
const NO_DRAFT: never[] = [];
const ZOOM_MAX = 2;
const noop = () => {};

export function SchedulePointPicker({ selected, onSelect, plan, only, className, shapes, candidates }: SizeLayers & { plan?: ReadonlyMap<string, PlannedDay>; /** 予定を重ねず、この市の区画だけを出す */ only?: ReadonlySet<string>; className?: string; selected: string; onSelect: (locationId: string) => void }) {
  const layout = useMapEditData({ changes: NO_CHANGES });
  const [zoomIdx, setZoomIdx] = useState(1);
  const [focus, setFocus] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const shops = useMemo(() => {
    const positions = resolveSlotPositions(layout.shops, layout.roads);
    if (!plan) return only ? positions.filter((shop) => only.has(shop.locationId)) : positions;
    // 旧配置は予定の代用にしない。別の市の区画も表示しない。
    return positions.flatMap(shop => {
      const row = plan.get(shop.locationId);
      if (!row) return [];
      return [{ ...shop, vendorId: row.state === "scheduled" ? row.vendorIds[0] : undefined }];
    });
  }, [layout.shops, layout.roads, plan, only]);

  // 選択中の区画があればそこから、なければ市の区画が並ぶ範囲の中央から始める（地図全体の原点は、別の市の道も含めた中心）。
  // その後に動かすのは、選択欄で選んだときだけ。地図で押した区画は見えているので動かさない。
  const { projection } = layout;
  const centered = useRef(false);
  const tapped = useRef("");
  const scoped = !!(plan || only);
  useEffect(() => {
    if (!scoped || centered.current || shops.length === 0) return;
    centered.current = true;
    const chosen = shops.find((shop) => shop.locationId === selected);
    const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    if (chosen) setFocus(projection.toLocal(chosen.lat, chosen.lng));
    else setFocus(projection.toLocal(middle(shops.map((shop) => shop.lat)), middle(shops.map((shop) => shop.lng))));
  }, [scoped, shops, projection, selected]);
  const shopsRef = useRef(shops);
  shopsRef.current = shops;
  useEffect(() => {
    if (!scoped || !selected || tapped.current === selected) return;
    const shop = shopsRef.current.find((item) => item.locationId === selected);
    if (shop) setFocus(projection.toLocal(shop.lat, shop.lng));
    // 予定の再取得では動かさない。選択が変わったときだけ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const handlers: CanvasHandlers = {
    onSelectShop: (id) => {
      tapped.current = id;
      onSelect(id);
    },
    onDropVendor: noop,
    onSelectRoad: noop,
    onSelectLandmark: noop,
    onMoveLandmark: noop,
    onMoveLandmarkEnd: noop,
    onMoveShop: noop,
    onMoveShopEnd: noop,
    onMapClick: noop,
    onMapDoubleClick: noop,
    onVertexMove: noop,
    onVertexMoveEnd: noop,
    onVertexRemove: noop,
    onMidpointInsert: noop,
  };

  if (layout.message) return <p role="alert">{layout.message}</p>;
  return <div className={className ?? "flex h-56 w-full overflow-hidden rounded-btn md:mx-auto md:w-3/5"}>
    <MapEditCanvasMapLibre
      tool="select"
      editable={false}
      slotSymbols={!!plan}
      shapes={shapes} candidates={candidates}
      selection={selected ? { kind: "slot", id: selected } : null}
      unsavedKeys={NO_KEYS}
      shops={shops}
      roads={layout.roads}
      landmarks={layout.landmarks}
      draft={NO_DRAFT}
      search=""
      zoomIdx={zoomIdx}
      setZoomIdx={setZoomIdx}
      focus={focus}
      setFocus={setFocus}
      rotation={rotation}
      setRotation={setRotation}
      projection={layout.projection}
      handlers={handlers}
      isLoading={layout.isLoading}
      onZoomIn={() => setZoomIdx((prev) => Math.min(ZOOM_MAX, prev + 1))}
      onZoomOut={() => setZoomIdx((prev) => Math.max(0, prev - 1))}
    />
  </div>;
}
