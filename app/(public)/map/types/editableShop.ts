import type { RoadSide } from "@/lib/map/roadSlotPosition";
import { formatMarketAddress, formatPlaceName } from "@/lib/market-schedule/address";

/**
 * マップ編集画面（/admin/map-edit）で扱う区画の編集用データ型。
 * サーバー側（app/api/admin/map-layout/_shared.ts）とクライアント側
 * （app/(public)/map-edit/v3/types.ts）の両方から参照する共通定義。
 */
export type EditableShop = {
  locationId: string;
  id: number;
  /** 出店位置の番号の表示（例: su005）。接頭語が無い市などでは無い */
  markerCode?: string;
  vendorId?: string;
  /** 区画の共通出店場所名と、そこを登録した店舗（公開配置とは別） */
  placeName?: string;
  placeVendors?: { id: string; name: string }[];
  name: string;
  lat: number;
  lng: number;
  position: number;
  chome?: string;
  /**
   * 丁目を手で設定した区画（DB の chome_locked）。丁目は区画ごとに手で設定するので、画面では見ていない。
   * 区画分け（丁目の境目による自動判定）は削除済み。
   */
  chomeLocked?: boolean;
  /**
   * 道基準の位置（market_locations.road_*）。4つとも入っているか、どれも無いかのどちらか。
   * 入っている区画の lat/lng は道の形から計算した値で、道の形を直すとついてくる。
   * 無い区画（移行前の区画）は lat/lng がそのまま位置になる。
   */
  roadId?: string;
  roadDistanceM?: number;
  roadSide?: RoadSide;
  roadOffsetM?: number;
  /**
   * 日曜市の住所録の番号（「123-4」の 123 が本番号、4 が枝番）。公開ページの URL・QR に使う
   * 店番（position）とは別。CSV 取り込みはこの組で区画を探す。無い区画（移行前・手で作った区画）もある
   */
  officialNumber?: number;
  branchNumber?: number;
};

/** 地図の点に出す短い番号。住所録の番号（123-4）があればそれ、無ければ店番 */
export function slotLabel(shop: Pick<EditableShop, "position" | "officialNumber" | "branchNumber">): string {
  if (shop.officialNumber == null) return String(shop.position);
  return formatMarketAddress({ main: shop.officialNumber, branch: shop.branchNumber ?? null });
}

/** 区画の呼び名（「住所 12-1」。住所が無ければ、地図の点と同じ店番を添えて「住所未設定（店番 12）」） */
export function slotName(shop: Pick<EditableShop, "position" | "officialNumber" | "branchNumber">): string {
  return formatPlaceName(shop.officialNumber, shop.branchNumber, `店番 ${shop.position}`);
}

/**
 * マップ編集画面で扱う出店者（vendors の一部の列）。区画とは別に保存し、区画は
 * 出店者の id だけを持つ（location_assignments）。区画を動かしたり作り直したりしても
 * 出店者の情報は消えない。
 * 空き区画から新しく登録した出店者は、保存するまで id が NEW_VENDOR_ID_PREFIX で始まる仮 id。
 */
export type EditableVendor = {
  id: string;
  /** 店名（vendors.shop_name） */
  name: string;
  /** ジャンル（vendors.category_id） */
  categoryId: string | null;
  /** こだわり・説明（vendors.strength） */
  strength: string;
  /** 主な商品（vendors.main_products） */
  mainProducts: string[];
  /** 現場で記録された、公開前の位置。管理者が確認してから区画へ反映する。 */
  fieldObservation?: { lat: number; lng: number; storeNumber: number | null; accuracyM: number | null; source: string | null; updatedAt: string };
};

export const NEW_VENDOR_ID_PREFIX = "new-vendor-";

export type VendorCategory = { id: string; name: string };

/** 出店者の入力値の上限（画面とサーバーの両方で同じ値を使う） */
export const VENDOR_FIELD_LIMITS = {
  nameMaxLength: 60,
  strengthMaxLength: 400,
  mainProductsMaxCount: 10,
  mainProductMaxLength: 40,
} as const;
