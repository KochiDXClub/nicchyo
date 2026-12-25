import { distanceInMeters } from "@/lib/facilities/geo";
import { slotLabel, type EditableShop, type EditableVendor } from "@/app/(public)/map/types/editableShop";

/** 現場の記録と区画の位置が、これ以内なら「反映済み」とみなす（反映すると同じ座標になる）距離（m） */
export const APPLIED_DISTANCE_M = 1;
/** 現場の記録と区画の位置が、これ以上離れていたら「要確認」にする距離（m） */
export const NEEDS_CHECK_DISTANCE_M = 30;

/**
 * needsCheck … 記録した店番が区画と違う、または位置が大きく離れている
 * pending    … 区画はあり、位置がずれている（まだ反映していない）
 * applied    … 区画の位置が記録と同じ
 * unplaced   … 出店者に区画が無い（新しい店舗）。反映する前に区画を決める必要がある
 * shared     … 複数の店舗が使う場所。個別の記録をそのまま反映できない
 */
export type FieldReviewStatus = "needsCheck" | "pending" | "applied" | "unplaced" | "shared";

export type FieldReviewRow = {
  vendorId: string;
  vendorName: string;
  /** 区画が無い（unplaced）ときは null */
  locationId: string | null;
  /** 区画の表示用の番号（住所録の番号があればそれ、無ければ店番）。区画が無いときは null */
  stallLabel: string | null;
  recordedStoreNumber: number | null;
  storeNumberMismatch: boolean;
  /** いまの区画から記録までの距離（m）。区画が無いときは null */
  distanceM: number | null;
  status: FieldReviewStatus;
  /** 地図に線で出す、区画と記録の位置。区画が無いときは from が null */
  from: { lat: number; lng: number } | null;
  to: { lat: number; lng: number };
};

/** 現場の記録を持つ出店者を、いまの区画と見比べた一覧（要確認 → 未反映 → 区画なし → 共有 → 反映済みの順） */
export function buildFieldReviewRows(shops: EditableShop[], vendors: EditableVendor[]): FieldReviewRow[] {
  const shopByVendor = new Map<string, EditableShop>();
  for (const shop of shops) if (shop.vendorId) shopByVendor.set(shop.vendorId, shop);

  const rows: FieldReviewRow[] = [];
  for (const vendor of vendors) {
    const observation = vendor.fieldObservation;
    if (!observation) continue;
    const shop = shopByVendor.get(vendor.id) ?? null;
    const to = { lat: observation.lat, lng: observation.lng };
    const base = { vendorId: vendor.id, vendorName: vendor.name, recordedStoreNumber: observation.storeNumber, to };

    if (!shop) {
      rows.push({ ...base, locationId: null, stallLabel: null, storeNumberMismatch: false, distanceM: null, status: "unplaced", from: null });
      continue;
    }
    const from = { lat: shop.lat, lng: shop.lng };
    const distanceM = distanceInMeters(from, to);
    const storeNumberMismatch = observation.storeNumber != null && observation.storeNumber !== shop.position;
    const shared = !!shop.placeName || (shop.placeVendors?.length ?? 0) > 1;
    const status: FieldReviewStatus = shared
      ? "shared"
      : storeNumberMismatch || distanceM >= NEEDS_CHECK_DISTANCE_M
        ? "needsCheck"
        : distanceM <= APPLIED_DISTANCE_M
          ? "applied"
          : "pending";
    rows.push({ ...base, locationId: shop.locationId, stallLabel: slotLabel(shop), storeNumberMismatch, distanceM, status, from });
  }

  const order: Record<FieldReviewStatus, number> = { needsCheck: 0, pending: 1, unplaced: 2, shared: 3, applied: 4 };
  return rows.sort((a, b) => order[a.status] - order[b.status] || (b.distanceM ?? 0) - (a.distanceM ?? 0));
}

export type FieldReviewSummary = { total: number; needsCheck: number; pending: number; applied: number; unapplied: number };

/** 件数。pending には区画の無い店舗（unplaced）も含める。unapplied は反映済み以外（ヘッダーのバッジ） */
export function summarizeFieldReview(rows: FieldReviewRow[]): FieldReviewSummary {
  const count = (status: FieldReviewStatus) => rows.filter((row) => row.status === status).length;
  const needsCheck = count("needsCheck");
  const applied = count("applied");
  const pending = count("pending") + count("unplaced") + count("shared");
  return { total: rows.length, needsCheck, pending, applied, unapplied: rows.length - applied };
}
