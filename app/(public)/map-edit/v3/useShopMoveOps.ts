"use client";
import { useCallback, useRef } from "react";
import { isInsideSundayMarket } from "../../map/config/roadConfig";
import type { EditState } from "./editHistory";
import type { EditableShop } from "../../map/types/editableShop";

/** 道の上の位置を外す（座標をそのまま位置にする）。道に乗せた区画を地図で動かしたときに使う */
const freeShop = (s: EditableShop, lat: number, lng: number): EditableShop => ({
  ...s,
  lat,
  lng,
  roadId: undefined,
  roadDistanceM: undefined,
  roadSide: undefined,
  roadOffsetM: undefined,
});

/**
 * 店のマーカー（区画）の座標を動かす操作。地図のドラッグと座標欄の両方から使う。
 * 日曜市の表示範囲の外へは動かせない。
 */
export function useShopMoveOps(deps: {
  shops: EditableShop[];
  setShops: React.Dispatch<React.SetStateAction<EditableShop[]>>;
  currentState: () => EditState;
  commit: (patch: Partial<EditState>, area: string, text: string) => void;
  commitTransition: (before: EditState, after: EditState, area: string, text: string) => void;
  setMessage: (message: string) => void;
}) {
  const { shops, setShops, currentState, commit, commitTransition, setMessage } = deps;
  const dragBeforeRef = useRef<EditState | null>(null);

  const moveShopLive = useCallback(
    (locationId: string, lat: number, lng: number) => {
      if (!isInsideSundayMarket(lat, lng)) return;
      if (!dragBeforeRef.current) dragBeforeRef.current = currentState();
      setShops((prev) => prev.map((s) => (s.locationId === locationId ? freeShop(s, lat, lng) : s)));
    },
    [currentState, setShops]
  );

  const moveShopEnd = useCallback(
    (locationId: string, lat: number, lng: number) => {
      // 動かしている間は表示だけ先に変えているので、範囲外で離したら元の位置へ戻す（取り消せない移動を残さない）
      const snapshot = dragBeforeRef.current;
      dragBeforeRef.current = null;
      const before = snapshot ?? currentState();
      const shop = before.shops.find((s) => s.locationId === locationId);
      if (!shop || !isInsideSundayMarket(lat, lng)) {
        if (snapshot) setShops(snapshot.shops);
        return;
      }
      commitTransition(
        before,
        { ...before, shops: before.shops.map((s) => (s.locationId === locationId ? freeShop(s, lat, lng) : s)) },
        "区画",
        `${shop.position} の場所を移動`
      );
    },
    [currentState, commitTransition, setShops]
  );

  /** 座標欄から直接入力された位置を設定する。表示範囲の外なら設定せず false を返す */
  const setShopCoordinates = useCallback(
    (locationId: string, lat: number, lng: number): boolean => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return false;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isInsideSundayMarket(lat, lng)) {
        setMessage("座標は日曜市の表示範囲の中で指定してください。");
        return false;
      }
      commit({ shops: shops.map((s) => (s.locationId === locationId ? freeShop(s, lat, lng) : s)) }, String(shop.position), "場所の座標を入力");
      return true;
    },
    [shops, commit, setMessage]
  );

  return { moveShopLive, moveShopEnd, setShopCoordinates };
}
