/**
 * 開催日の出店の写し（market_day_snapshots）を組み立てる純粋な処理。読み出しと保存は daySnapshot.server.ts。
 * 位置の決め方は、その日の公開地図に合わせる（予定の公開切替の前は、日付のない常設の配置も地図に出る）。
 */
import { isOpenAttendanceMarket, resolveAttendance, type AttendanceStatus } from "@/lib/market/attendance";
import type { ScheduleAdminData, ScheduleMarket } from "@/lib/market-schedule/adminTypes";
import { managedVendorIdsForDate, publicDay } from "@/lib/market-schedule/publicAssignments";
import { stallPlan, type Measurements } from "@/lib/market-schedule/stalls";
import { listedProducts, type ListedProductRow } from "@/lib/shops/productList";

export type SnapshotPlacement = "schedule" | "dated" | "map";

export type SnapshotShop = {
  vendor_id: string;
  shop_name: string | null;
  category_id: string | null;
  location_id: string | null;
  marker_code: string | null;
  area_id: string | null;
  latitude: number | null;
  longitude: number | null;
  road_side: string | null;
  placement: SnapshotPlacement | null;
  attendance: AttendanceStatus;
  width_mm: number | null;
  depth_mm: number | null;
  bearing: number | null;
  products: { name: string; price: number | null }[];
};

export type SnapshotVendor = { id: string; shop_name: string | null; category_id: string | null; closed_dates: string[] | null };
export type SnapshotPlace = { id: string; area_id: string | null; road_side: string | null };

export type SnapshotInput = {
  market: ScheduleMarket;
  date: string;
  /** その日の開催状況（open / special） */
  marketStatus: string;
  schedule: ScheduleAdminData;
  /** 予定を公開地図に使っているか。false の日曜市は、旧配置だけで地図を出している */
  scheduleEnabled: boolean;
  /** 来訪者に見える店だけ */
  vendors: readonly SnapshotVendor[];
  places: readonly SnapshotPlace[];
  products: readonly (ListedProductRow & { vendor_id: string | null })[];
  measurements: Measurements;
  /** 出店者の回答（出店する=true / 休む=false） */
  responses: ReadonlyMap<string, boolean>;
};

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** その日に市が開かれたか。開催曜日のほかは、特別開催にした日だけ */
export function isHeld(market: Pick<ScheduleMarket, "weekday">, date: string, status: string): boolean {
  return isOpenAttendanceMarket(status) && (status === "special" || weekdayOf(date) === market.weekday);
}

/** 店 → 場所と、その根拠 */
function resolvePlacements({ market, date, schedule, scheduleEnabled, vendors }: SnapshotInput) {
  const visible = new Set(vendors.map((vendor) => vendor.id));
  // 公開地図は店ごとに最新の旧配置を見るので、あとの日付が残っていると、その日の配置が隠れてしまう
  const legacy = (schedule.legacyAssignments ?? []).filter((row) => row.market_date <= date);
  const placements = new Map<string, { locationId: string; placement: SnapshotPlacement }>();

  if (scheduleEnabled || market.slug !== "nichiyo") {
    const { statuses, assignments } = publicDay(schedule, date, legacy, visible, market.weekday);
    const managed = managedVendorIdsForDate(schedule, date);
    for (const { vendor_id: vendorId, location_id: locationId } of assignments) {
      if (!vendorId || !locationId) continue;
      const scheduled = statuses.get(vendorId) === "scheduled";
      if (scheduled || !managed.has(vendorId)) placements.set(vendorId, { locationId, placement: scheduled ? "schedule" : "dated" });
    }
    return placements;
  }

  // 公開切替の前の日曜市: 店ごとに最新の旧配置を地図に出している。曜日外の特別開催では、その日の配置だけ
  const offWeekday = weekdayOf(date) !== market.weekday;
  const latest = new Map<string, (typeof legacy)[number]>();
  for (const row of legacy) {
    if (!visible.has(row.vendor_id) || (offWeekday && row.market_date !== date)) continue;
    const previous = latest.get(row.vendor_id);
    if (!previous || row.market_date > previous.market_date) latest.set(row.vendor_id, row);
  }
  // 公開地図と同じく、1つの区画には日付のいちばん新しい店だけを置く
  const newestByPlace = new Map<string, (typeof legacy)[number]>();
  for (const row of latest.values()) {
    const previous = newestByPlace.get(row.location_id);
    if (!previous || row.market_date > previous.market_date) newestByPlace.set(row.location_id, row);
  }
  for (const row of newestByPlace.values()) {
    placements.set(row.vendor_id, { locationId: row.location_id, placement: row.market_date === date ? "dated" : "map" });
  }
  return placements;
}

/** 場所のある店と、場所は無いが出店すると答えた店を返す。どちらでもない店は、その日いたとは言えないので入れない */
export function buildDaySnapshot(input: SnapshotInput): SnapshotShop[] {
  const { market, date, marketStatus, schedule, vendors, places, products, measurements, responses } = input;
  const placements = resolvePlacements(input);
  // 座標の入っていない区画（0,0）は、公開地図と同じく場所が無いものとして扱う
  const placeById = new Map(schedule.places.filter((place) => place.latitude && place.longitude).map((place) => [place.id, place]));
  const detailById = new Map(places.map((place) => [place.id, place]));
  const { allocations } = stallPlan(schedule, date, measurements);
  const productsByVendor = new Map<string, ListedProductRow[]>();
  for (const product of products) {
    if (!product.vendor_id) continue;
    const list = productsByVendor.get(product.vendor_id);
    if (list) list.push(product);
    else productsByVendor.set(product.vendor_id, [product]);
  }
  const occurrence = { marketId: market.id, marketName: market.name, marketSlug: market.slug, date, marketStatus };

  return vendors.flatMap((vendor) => {
    const { status: attendance } = resolveAttendance(occurrence, vendor.closed_dates ?? [], responses.get(vendor.id) ?? null);
    const found = placements.get(vendor.id);
    const place = found && placeById.get(found.locationId);
    if (!place && attendance !== "confirmed") return [];
    const detail = place && detailById.get(place.id);
    const allocation = place && allocations.get(place.id);
    const size = allocation?.vendor_id === vendor.id ? allocation : undefined;
    const { names, prices } = listedProducts(productsByVendor.get(vendor.id) ?? []);
    return [{
      vendor_id: vendor.id,
      shop_name: vendor.shop_name,
      category_id: vendor.category_id,
      location_id: place?.id ?? null,
      marker_code: place?.marker_code ?? null,
      area_id: detail?.area_id ?? null,
      latitude: place?.latitude ?? null,
      longitude: place?.longitude ?? null,
      road_side: detail?.road_side ?? null,
      placement: place && found ? found.placement : null,
      attendance,
      width_mm: size?.width_mm ?? null,
      depth_mm: size?.depth_mm ?? null,
      bearing: size?.bearing ?? null,
      products: names.map((name) => ({ name, price: prices[name] ?? null })),
    }];
  });
}
