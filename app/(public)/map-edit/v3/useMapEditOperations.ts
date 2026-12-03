import { useCallback, useRef } from "react";
import type { MapRouteConfig, MapRoutePoint } from "../../map/types/mapRoute";
import { projectOntoRoad, roadIdOfSlot, roadLengthMeters, roadSlotLatLng, type RoadSide } from "@/lib/map/roadSlotPosition";
import { MAX_SHOP_ID, MIN_SHOP_ID } from "@/lib/shops/route";
import {
  recordOperation,
  redoOperation,
  undoOperation,
  type EditHistory,
  type EditState,
} from "./editHistory";
import {
  ROAD_KIND_DEFAULT_WIDTH,
  type EditableLandmark,
  type EditableRoad,
  type EditableShop,
  type EditableVendor,
} from "./types";
import { NEW_VENDOR_ID_PREFIX } from "../../map/types/editableShop";
import { isInsideSundayMarket } from "../../map/config/roadConfig";
import type { MapSettingsLimits } from "./useMapEditData";

let operationIdCounter = 0;

/** 記録に付ける補足（同じ入力欄への連続入力を1件にまとめるキーなど） */
export type CommitOptions = { coalesceKey?: string };

type Params = {
  /** 操作の記録。保存・復元の処理（useMapEditData）も参照するため、呼び出し側が持つ */
  history: EditHistory;
  setHistory: React.Dispatch<React.SetStateAction<EditHistory>>;
  shops: EditableShop[];
  setShops: React.Dispatch<React.SetStateAction<EditableShop[]>>;
  roads: EditableRoad[];
  setRoads: React.Dispatch<React.SetStateAction<EditableRoad[]>>;
  landmarks: EditableLandmark[];
  setLandmarks: React.Dispatch<React.SetStateAction<EditableLandmark[]>>;
  vendors: EditableVendor[];
  setVendors: React.Dispatch<React.SetStateAction<EditableVendor[]>>;
  routeConfig: MapRouteConfig;
  mapSettingsLimits: MapSettingsLimits;
  setMessage: (message: string | null) => void;
};

/** 空き区画の表示名（出店者がいない区画は店番から名前を作る） */
export function vacantShopName(position: number) {
  return `未設定店舗 ${position}`;
}

/**
 * マップ編集の編集操作と、その記録（取り消し・やり直し）を持つ。
 *
 * 編集操作はすべて commit / commitTransition を通して状態を変える。
 * 通さずに状態だけ変えると、変更一覧・取り消し・保存のどれにも載らない変更に
 * なってしまうため（ドラッグ中の見た目だけの更新は例外で、終了時に記録する）。
 */
export function useMapEditOperations(params: Params) {
  const {
    history,
    setHistory,
    shops,
    setShops,
    roads,
    setRoads,
    landmarks,
    setLandmarks,
    vendors,
    setVendors,
    routeConfig,
    mapSettingsLimits,
    setMessage,
  } = params;

  // ドラッグ開始時点の状態。ドラッグ中は記録せずに見た目だけ動かし、
  // ドラッグを終えた時点で「開始時点 → 終了時点」を1件の操作として記録する
  const dragBeforeRef = useRef<EditState | null>(null);

  const currentState = useCallback(
    (): EditState => ({ shops, roads, landmarks, vendors }),
    [shops, roads, landmarks, vendors]
  );

  const applyState = useCallback(
    (next: EditState) => {
      if (next.shops !== shops) setShops(next.shops);
      if (next.roads !== roads) setRoads(next.roads);
      if (next.landmarks !== landmarks) setLandmarks(next.landmarks);
      if (next.vendors !== vendors) setVendors(next.vendors);
    },
    [shops, roads, landmarks, vendors, setShops, setRoads, setLandmarks, setVendors]
  );

  /** 状態を before → after に変え、その変化を1件の操作として記録する */
  const commitTransition = useCallback(
    (before: EditState, after: EditState, label: string, text: string, options: CommitOptions = {}) => {
      applyState(after);
      operationIdCounter += 1;
      const id = operationIdCounter;
      setHistory((prev) =>
        recordOperation(prev, { id, label, text, coalesceKey: options.coalesceKey, recordedAt: Date.now(), before, after })
      );
    },
    [applyState, setHistory]
  );

  const commit = useCallback(
    (next: Partial<EditState>, label: string, text: string, options?: CommitOptions) => {
      const before = currentState();
      commitTransition(before, { ...before, ...next }, label, text, options);
    },
    [currentState, commitTransition]
  );

  const undo = useCallback(() => {
    const result = undoOperation(history, currentState());
    if (!result) return;
    applyState(result.state);
    setHistory(result.history);
  }, [history, currentState, applyState, setHistory]);

  const redo = useCallback(() => {
    const result = redoOperation(history, currentState());
    if (!result) return;
    applyState(result.state);
    setHistory(result.history);
  }, [history, currentState, applyState, setHistory]);

  // 区画が乗っている道。サーバー側（app/api/admin/map-layout/_shared.ts）と同じ共通実装
  // （roadSlotPosition.ts）を呼ぶ（別々に実装すると、保存時にサーバーが検証する道の割り当てと
  // エディタの表示がズレる恐れがあるため）
  const roadIdOf = useCallback(
    (shop: EditableShop): string | null => roadIdOfSlot(shop, roads, routeConfig.snapDistanceMeters),
    [roads, routeConfig.snapDistanceMeters]
  );

  const shopCountOnRoad = useCallback(
    (roadId: string) => shops.filter((s) => roadIdOf(s) === roadId).length,
    [shops, roadIdOf]
  );

  // ── 区画・出店者 ──────────────────────────────
  const vendorName = useCallback(
    (vendorId: string, list: EditableVendor[] = vendors) => list.find((v) => v.id === vendorId)?.name ?? "名称未設定",
    [vendors]
  );

  /**
   * 出店者を別の区画へ移す。移動先に別の出店者がいれば入れ替える。移動元は空きになる。
   * 移せなかったら false
   */
  const moveVendor = useCallback(
    (fromLocationId: string, toLocationId: string): boolean => {
      const from = shops.find((s) => s.locationId === fromLocationId);
      const to = shops.find((s) => s.locationId === toLocationId);
      if (!from || !to || !from.vendorId || from.locationId === to.locationId) return false;
      if (from.placeName || to.placeName || shops.some((s) => s.placeName && s.locationId !== toLocationId && s.placeVendors?.some((entry) => entry.id === from.vendorId)) || (to.vendorId && shops.some((s) => s.placeName && s.locationId !== fromLocationId && s.placeVendors?.some((entry) => entry.id === to.vendorId)))) {
        setMessage("出店場所が登録された区画への店舗の移動は、先に現場登録で場所を確認してください。");
        return false;
      }
      const movingName = vendorName(from.vendorId);
      const swapped = to.vendorId;
      commit(
        {
          shops: shops.map((s) => {
            if (s.locationId === from.locationId) {
              return swapped
                ? { ...s, vendorId: swapped, name: vendorName(swapped) }
                : { ...s, vendorId: undefined, name: vacantShopName(s.position) };
            }
            if (s.locationId === to.locationId) return { ...s, vendorId: from.vendorId, name: movingName };
            return s;
          }),
        },
        String(to.position),
        swapped
          ? `${movingName}（${from.position}）と ${vendorName(swapped)}（${to.position}）を入れ替え`
          : `${movingName} を ${from.position} から移動`
      );
      return true;
    },
    [shops, commit, vendorName, setMessage]
  );

  /**
   * 区画に登録済みの出店者を割り当てる（空文字なら空きにする）。
   * その出店者が別の区画にいれば、そちらは空きにする（同じ出店者を2つの区画に置かないため）
   */
  const assignVendor = useCallback(
    (locationId: string, vendorId: string) => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return;
      if (vendorId && shop.placeName && !shop.placeVendors?.some((entry) => entry.id === vendorId)) {
        setMessage("先に現場登録で、この店舗の出店場所を設定してください。");
        return;
      }
      const previous = vendorId ? shops.find((s) => s.vendorId === vendorId && s.locationId !== locationId) : undefined;
      if (previous?.placeName || (vendorId && shops.some((s) => s.placeName && s.locationId !== locationId && s.placeVendors?.some((entry) => entry.id === vendorId)))) {
        setMessage("出店場所が登録された店舗を移すには、先に現場登録で場所を確認してください。");
        return;
      }
      commit(
        {
          shops: shops.map((s) => {
            if (s.locationId === locationId) {
              return { ...s, vendorId: vendorId || undefined, name: vendorId ? vendorName(vendorId) : vacantShopName(s.position) };
            }
            if (previous && s.locationId === previous.locationId) {
              return { ...s, vendorId: undefined, name: vacantShopName(s.position) };
            }
            return s;
          }),
        },
        String(shop.position),
        !vendorId
          ? "空きに変更"
          : previous
            ? `${vendorName(vendorId)} を ${previous.position} から移して割り当て`
            : `${vendorName(vendorId)} を割り当て`
      );
    },
    [shops, commit, vendorName, setMessage]
  );

  const applyFieldObservation = useCallback((locationId: string) => {
    const shop = shops.find((item) => item.locationId === locationId);
    const observation = vendors.find((item) => item.id === shop?.vendorId)?.fieldObservation;
    if (!shop || shop.placeName || (shop.placeVendors?.length ?? 0) > 1 || !observation) return;
    commit({ shops: shops.map((item) => item.locationId === locationId
      ? { ...item, lat: observation.lat, lng: observation.lng, roadId: undefined, roadDistanceM: undefined, roadSide: undefined, roadOffsetM: undefined }
      : item) }, String(shop.position), "確認した現場の位置を反映");
    setMessage("現場の位置を編集内容に追加しました。マップへ反映するには「変更を保存」を押してください。");
  }, [shops, vendors, commit, setMessage]);

  /** 空き区画に新しい出店者を登録して割り当てる（1件の操作）。登録した出店者の仮 id を返す */
  const registerVendor = useCallback(
    (locationId: string, draft: Omit<EditableVendor, "id">): string | null => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return null;
      if (shop.placeName) {
        setMessage("名前付きの出店場所には、先に現場登録で店舗を作ってから紐付けてください。");
        return null;
      }
      const id = `${NEW_VENDOR_ID_PREFIX}${Date.now()}`;
      const vendor: EditableVendor = { ...draft, id, name: draft.name.trim() };
      commit(
        {
          vendors: [...vendors, vendor],
          shops: shops.map((s) => (s.locationId === locationId ? { ...s, vendorId: id, name: vendor.name } : s)),
        },
        String(shop.position),
        `${vendor.name} を新しく登録`
      );
      return id;
    },
    [shops, vendors, commit, setMessage]
  );

  /** 出店者の情報を直す。店名を変えたら、その出店者の区画の表示名も揃える */
  const updateVendor = useCallback(
    (vendorId: string, patch: Partial<Omit<EditableVendor, "id">>, logText: string, options?: CommitOptions) => {
      const vendor = vendors.find((v) => v.id === vendorId);
      if (!vendor) return;
      const nextVendor = { ...vendor, ...patch };
      commit(
        {
          vendors: vendors.map((v) => (v.id === vendorId ? nextVendor : v)),
          ...(patch.name !== undefined
            ? { shops: shops.map((s) => (s.vendorId === vendorId ? { ...s, name: nextVendor.name } : s)) }
            : {}),
        },
        "出店者",
        `${vendor.name} ${logText}`,
        options
      );
    },
    [vendors, shops, commit]
  );

  /** 区画を空きにする。出店者の情報は消さず、割り当てだけを外す */
  const clearVendor = useCallback(
    (locationId: string) => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return;
      commit(
        {
          shops: shops.map((s) =>
            s.locationId === locationId ? { ...s, vendorId: undefined, name: vacantShopName(s.position) } : s
          ),
        },
        String(shop.position),
        `${shop.name} を空きに変更`
      );
    },
    [shops, commit]
  );

  /** 区画を1つ削除する。出店者がいる区画は削除しない（先に空きにしてもらう）。削除できたら true */
  const deleteSlot = useCallback(
    (locationId: string): boolean => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return false;
      if (shop.placeName) {
        setMessage(`区画 ${shop.position} は名前付きの出店場所のため削除できません。`);
        return false;
      }
      if (shop.vendorId) {
        setMessage(`区画 ${shop.position} には出店者がいます。先に「空きにする」で出店者を外してから削除してください。`);
        return false;
      }
      commit({ shops: shops.filter((s) => s.locationId !== locationId) }, String(shop.position), "区画を削除");
      return true;
    },
    [shops, commit, setMessage]
  );

  /** 空いている店番を1つ選ぶ。空きが無いときは理由を知らせて null を返す */
  const takeFreePosition = useCallback((): number | null => {
    const used = new Set(shops.map((s) => s.position));
    for (let n = MIN_SHOP_ID; n <= MAX_SHOP_ID; n += 1) {
      if (!used.has(n)) return n;
    }
    setMessage(`空いている店番（${MIN_SHOP_ID}〜${MAX_SHOP_ID}）がないため、出店場所を追加できません。`);
    return null;
  }, [shops, setMessage]);

  /**
   * 地図の好きな場所に、空きの出店場所（丸いマーカー）を1つ置く。道には乗せず、緯度経度だけを持つ。
   * 店番は空いている番号を使う。置いた区画の locationId を返す（置けなかったら null）。
   */
  const addShopAt = useCallback(
    (lat: number, lng: number): string | null => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const position = takeFreePosition();
      if (position === null) return null;
      const locationId = `new-${Date.now()}-${position}`;
      const created: EditableShop = {
        locationId,
        id: position,
        position,
        name: vacantShopName(position),
        lat,
        lng,
      };
      commit({ shops: [...shops, created] }, "店舗", `店番 ${position} の出店場所を地図に追加`);
      return locationId;
    },
    [shops, commit, takeFreePosition]
  );

  /**
   * 道の上に、空きの出店場所（丸いマーカー）を1つ追加する。道の真ん中・左側に置き、店番は空いている番号を使う。
   * 出店者は後から、この丸に結び付ける（moveVendor など）。
   */
  const addSlot = useCallback(
    (road: EditableRoad): boolean => {
      if (road.points.length < 2) {
        setMessage("道の点が足りないため、出店場所を置けません。");
        return false;
      }
      const position = takeFreePosition();
      if (position === null) return false;
      const side: RoadSide = "left";
      const distanceM = roadLengthMeters(road.points) / 2;
      const latLng = roadSlotLatLng(road.points, { distanceM, side, offsetM: 0 });
      const created: EditableShop = {
        locationId: `new-${Date.now()}-${position}`,
        id: position,
        position,
        name: vacantShopName(position),
        roadId: road.id,
        roadDistanceM: distanceM,
        roadSide: side,
        roadOffsetM: 0,
        ...latLng,
      };
      commit({ shops: [...shops, created] }, "道", `${road.name} に出店場所（${position}番）を追加`);
      return true;
    },
    [shops, commit, setMessage, takeFreePosition]
  );

  /** 区画の住所番号を直す（同じ住所の区画があれば止める） */
  const setSlotAddress = useCallback((locationId: string, address: { main: number; branch: number | null } | null) => {
    const shop = shops.find((item) => item.locationId === locationId);
    if (!shop) return false;
    if (address && shops.some((item) => item.locationId !== locationId && item.officialNumber === address.main && (item.branchNumber ?? null) === address.branch)) {
      setMessage("同じ住所の場所がすでにあります。登録済みの場所を選んでください。");
      return false;
    }
    commit({ shops: shops.map((item) => item.locationId === locationId ? { ...item, officialNumber: address?.main, branchNumber: address?.branch ?? undefined } : item) }, String(shop.position), "場所の住所を変更");
    return true;
  }, [shops, commit, setMessage]);

  /** 区画の丁目を手で設定する。空欄は未設定。丁目は区画ごとに設定し、道の位置からは決めない */
  const setSlotChome = useCallback(
    (locationId: string, value: string) => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return;
      const chome = value || undefined;
      commit(
        { shops: shops.map((s) => (s.locationId === locationId ? { ...s, chome, chomeLocked: chome ? true : false } : s)) },
        String(shop.position),
        `丁目を ${chome ?? "未設定"} に設定`
      );
    },
    [shops, commit]
  );

  /** CSV 取り込みの結果（storeCsvImport.ts の planStoreImport）を1件の操作として当てはめる */
  const applyStoreImport = useCallback(
    (next: { shops: EditableShop[]; vendors: EditableVendor[] }, text: string) => {
      commit({ shops: next.shops, vendors: next.vendors }, "CSV", text);
    },
    [commit]
  );

  // ── 道 ──────────────────────────────
  const patchRoad = useCallback(
    (roadId: string, patch: Partial<EditableRoad>, logText: string, options?: CommitOptions) => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return;
      commit({ roads: roads.map((r) => (r.id === roadId ? { ...r, ...patch } : r)) }, "道", `${road.name} ${logText}`, options);
    },
    [roads, commit]
  );

  /** 道を削除する。区画が乗っていて削除できなければ false */
  const deleteRoad = useCallback(
    (roadId: string): boolean => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return false;
      if (shopCountOnRoad(roadId) > 0) {
        setMessage(`${road.name} には区画があるため削除できません。`);
        return false;
      }
      commit({ roads: roads.filter((r) => r.id !== roadId) }, "道", `${road.name} を削除`);
      return true;
    },
    [roads, shopCountOnRoad, commit, setMessage]
  );

  /** 描いた点列から新しい道を作る。作った道の id を返す */
  const createRoad = useCallback(
    (draftPoints: { lat: number; lng: number }[]): string | null => {
      if (draftPoints.length < 2) return null;
      const id = `r${Date.now()}`;
      const name = `新しい道 ${roads.length + 1}`;
      const points: MapRoutePoint[] = draftPoints.map((p, index) => ({
        id: `${id}-p${index}`,
        lat: p.lat,
        lng: p.lng,
        order: index,
        roadId: id,
      }));
      const newRoad: EditableRoad = { id, name, kind: "street", widthMeters: ROAD_KIND_DEFAULT_WIDTH.street, points };
      commit({ roads: [...roads, newRoad] }, "道", `${name} を追加（頂点${points.length}）`);
      return id;
    },
    [roads, commit]
  );

  const moveVertexLive = useCallback(
    (roadId: string, pointId: string, lat: number, lng: number) => {
      if (!dragBeforeRef.current) dragBeforeRef.current = currentState();
      setRoads((prev) =>
        prev.map((r) =>
          r.id === roadId ? { ...r, points: r.points.map((p) => (p.id === pointId ? { ...p, lat, lng } : p)) } : r
        )
      );
    },
    [currentState, setRoads]
  );

  // 終了時の座標は引数で受け取り、ドラッグ開始時点の状態に当てはめて「後」を作る
  // （最後の drag イベントによる状態更新がまだ描画に反映されていなくても、記録がずれないようにするため）
  const moveVertexEnd = useCallback(
    (roadId: string, pointId: string, lat: number, lng: number) => {
      const before = dragBeforeRef.current ?? currentState();
      dragBeforeRef.current = null;
      const road = before.roads.find((r) => r.id === roadId);
      if (!road) return;
      commitTransition(
        before,
        {
          ...before,
          roads: before.roads.map((r) =>
            r.id === roadId ? { ...r, points: r.points.map((p) => (p.id === pointId ? { ...p, lat, lng } : p)) } : r
          ),
        },
        "道",
        `${road.name} の形を変更`
      );
    },
    [currentState, commitTransition]
  );

  const removeVertex = useCallback(
    (roadId: string, pointId: string) => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return;
      if (road.points.length <= 2) {
        setMessage("道の点は2つより少なくできません。");
        return;
      }
      commit(
        { roads: roads.map((r) => (r.id === roadId ? { ...r, points: r.points.filter((p) => p.id !== pointId) } : r)) },
        "道",
        `${road.name} の点を削除`
      );
    },
    [roads, commit, setMessage]
  );

  const insertVertex = useCallback(
    (roadId: string, afterIndex: number, lat: number, lng: number) => {
      const road = roads.find((r) => r.id === roadId);
      if (!road) return;
      const newPoint: MapRoutePoint = { id: `${roadId}-p${Date.now()}`, lat, lng, order: afterIndex + 1, roadId };
      commit(
        {
          roads: roads.map((r) =>
            r.id === roadId
              ? { ...r, points: [...r.points.slice(0, afterIndex + 1), newPoint, ...r.points.slice(afterIndex + 1)] }
              : r
          ),
        },
        "道",
        `${road.name} に点を追加`
      );
    },
    [roads, commit]
  );

  // ── 建物 ──────────────────────────────
  const patchLandmark = useCallback(
    (key: string, patch: Partial<EditableLandmark>, logText: string, options?: CommitOptions) => {
      const landmark = landmarks.find((l) => l.key === key);
      if (!landmark) return;
      commit(
        { landmarks: landmarks.map((l) => (l.key === key ? { ...l, ...patch } : l)) },
        "建物",
        `${landmark.name} ${logText}`,
        options
      );
    },
    [landmarks, commit]
  );

  const deleteLandmark = useCallback(
    (key: string) => {
      const landmark = landmarks.find((l) => l.key === key);
      if (!landmark) return;
      commit({ landmarks: landmarks.filter((l) => l.key !== key) }, "建物", `${landmark.name} を削除`);
    },
    [landmarks, commit]
  );

  /** 建物を新しく置く。置いた建物の key を返す（上限を超えるときは null） */
  const addLandmark = useCallback(
    (lat: number, lng: number): string | null => {
      if (landmarks.length >= mapSettingsLimits.maxLandmarks) {
        setMessage(`建物オブジェクトは最大 ${mapSettingsLimits.maxLandmarks} 件までです。`);
        return null;
      }
      const key = `landmark-${Date.now()}`;
      const newLandmark: EditableLandmark = {
        key,
        name: "新しい建物",
        description: "",
        url: "/images/maps/elements/buildings/KochiCastle.webp",
        lat,
        lng,
        widthPx: 120,
        heightPx: 80,
        showAtMinZoom: false,
      };
      commit({ landmarks: [...landmarks, newLandmark] }, "建物", "新しい建物を追加");
      return key;
    },
    [landmarks, commit, setMessage, mapSettingsLimits.maxLandmarks]
  );

  /**
   * 出店位置を地図上の点へ置いたときの、道の上の位置。
   * 出店位置が今乗っている道の市の道の中で、いちばん近い道の上に置く。道に乗っていない区画（空きの点）は
   * 全市の道から選ぶ（市の判定ができないため。点が乗った道の市が、そのまま区画の市になる）。
   * 道の上（中心線から道の半幅以内）の点は距離の制限をかけずに置く。道の外に落としたときだけ
   * snapDistanceMeters（既定 18m）以内なら道へ吸着させ、それより離れていれば null（動かさない）。
   */
  const shopPositionOnRoad = useCallback(
    (lat: number, lng: number, shop: EditableShop | undefined) => {
      const current = shop?.roadId ? roads.find((r) => r.id === shop.roadId) : undefined;
      const marketId = current?.marketId;
      const candidates = current ? roads.filter((r) => r.marketId === marketId) : roads;
      let best: { road: (typeof roads)[number]; projected: NonNullable<ReturnType<typeof projectOntoRoad>> } | null = null;
      for (const road of candidates) {
        const projected = projectOntoRoad(road.points, { lat, lng });
        if (!projected) continue;
        if (!best || projected.lateralM < best.projected.lateralM) best = { road, projected };
      }
      // 道の上（半幅以内）なら距離の制限をかけない。道の外は snapDistanceMeters 以内だけ吸着する
      const onRoad = !!best && best.projected.lateralM <= routeConfig.roadHalfWidthMeters;
      if (!best || (!onRoad && best.projected.lateralM > routeConfig.snapDistanceMeters)) return null;
      const { road, projected } = best;
      const point = roadSlotLatLng(road.points, { distanceM: projected.distanceM, side: projected.side, offsetM: projected.offsetM });
      return {
        lat: point.lat,
        lng: point.lng,
        roadId: road.id,
        roadDistanceM: projected.distanceM,
        roadSide: projected.side,
        roadOffsetM: projected.offsetM,
      };
    },
    [roads, routeConfig.snapDistanceMeters, routeConfig.roadHalfWidthMeters]
  );

  /** 出店位置をドラッグ中。道の近くにいる間だけ位置を更新し、記録はしない */
  const moveShopLive = useCallback(
    (locationId: string, lat: number, lng: number) => {
      if (!dragBeforeRef.current) dragBeforeRef.current = currentState();
      const placed = shopPositionOnRoad(lat, lng, shops.find((s) => s.locationId === locationId));
      if (!placed) return;
      setShops((prev) => prev.map((s) => (s.locationId === locationId ? { ...s, ...placed } : s)));
    },
    [currentState, shopPositionOnRoad, shops, setShops]
  );

  /** 出店位置のドラッグを終える。道から離れた位置で離したら、動かさずに戻す */
  const moveShopEnd = useCallback(
    (locationId: string, lat: number, lng: number) => {
      const before = dragBeforeRef.current ?? currentState();
      dragBeforeRef.current = null;
      const shop = before.shops.find((s) => s.locationId === locationId);
      if (!shop) return;
      const placed = shopPositionOnRoad(lat, lng, shop);
      if (!placed) {
        applyState(before);
        setMessage("出店位置は道の近くにだけ置けます。道の上に近づけて離してください。");
        return;
      }
      commitTransition(
        before,
        { ...before, shops: before.shops.map((s) => (s.locationId === locationId ? { ...s, ...placed } : s)) },
        "出店位置",
        `${shop.name} の出店位置を移動`
      );
    },
    [currentState, shopPositionOnRoad, applyState, commitTransition, setMessage]
  );

  /**
   * 座標欄に入力された位置へ出店位置を置く。表示範囲の中で、かつ道の近くでなければ置けない
   * （ドラッグと同じく、道の上の位置として記録する）。置けなければ false
   */
  const setShopCoordinates = useCallback(
    (locationId: string, lat: number, lng: number): boolean => {
      const shop = shops.find((s) => s.locationId === locationId);
      if (!shop) return false;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isInsideSundayMarket(lat, lng)) {
        setMessage("座標は日曜市の表示範囲の中で指定してください。");
        return false;
      }
      const placed = shopPositionOnRoad(lat, lng, shop);
      if (!placed) {
        setMessage("出店位置は道の上にだけ置けます。道に近い座標を入力してください。");
        return false;
      }
      commit({ shops: shops.map((s) => (s.locationId === locationId ? { ...s, ...placed } : s)) }, String(shop.position), "出店位置の座標を入力");
      return true;
    },
    [shops, shopPositionOnRoad, commit, setMessage]
  );

  const moveLandmarkLive = useCallback(
    (key: string, lat: number, lng: number) => {
      if (!dragBeforeRef.current) dragBeforeRef.current = currentState();
      setLandmarks((prev) => prev.map((l) => (l.key === key ? { ...l, lat, lng } : l)));
    },
    [currentState, setLandmarks]
  );

  const moveLandmarkEnd = useCallback(
    (key: string, lat: number, lng: number) => {
      const before = dragBeforeRef.current ?? currentState();
      dragBeforeRef.current = null;
      const landmark = before.landmarks.find((l) => l.key === key);
      if (!landmark) return;
      commitTransition(
        before,
        { ...before, landmarks: before.landmarks.map((l) => (l.key === key ? { ...l, lat, lng } : l)) },
        "建物",
        `${landmark.name} を移動`
      );
    },
    [currentState, commitTransition]
  );

  return {
    undo,
    redo,
    roadIdOf,
    shopCountOnRoad,
    moveVendor,
    assignVendor,
    applyFieldObservation,
    registerVendor,
    updateVendor,
    clearVendor,
    setSlotChome,
    setSlotAddress,
    addSlot,
    addShopAt,
    deleteSlot,
    applyStoreImport,
    patchRoad,
    deleteRoad,
    createRoad,
    moveVertexLive,
    moveVertexEnd,
    removeVertex,
    insertVertex,
    patchLandmark,
    deleteLandmark,
    addLandmark,
    moveLandmarkLive,
    moveLandmarkEnd,
    moveShopLive,
    moveShopEnd,
    setShopCoordinates,
  };
}
