import type { ListingStatus } from "@/lib/admin/shopEdit";
import type { Shop, ShopProfile } from "@/app/(public)/map/types/shopData";

/** 公開マップに出ているか。出ていないときは運営向けの理由を添える。null は確認できなかったとき */
export type ShopMapStatus = { shown: true } | { shown: false; reason: string } | null;

type MapPlace = { marketId?: string; position: number };

/** 公開マップと同じ組み立て（fetchPublicShopData）の結果。"hidden" は地図ページ自体を一般公開していないとき */
export type PublicMapSnapshot =
  | "hidden"
  | {
      shops: (Pick<Shop, "vendorId" | "name"> & MapPlace & { otherMarketLocations?: MapPlace[] })[];
      profiles: Pick<ShopProfile, "vendorId" | "nextMarketStatus">[];
      publicMarketIds: string[];
    };

type AssignmentRow = { vendor_id: string | null; location_id: string | null; market_date: string | null };
type LocationRow = { id: string; market_id?: string | null; store_number: number | null };

const LISTING_REASONS: Record<Exclude<ListingStatus, "allowed">, string> = {
  pending: "掲載許可が未取得",
  declined: "掲載を断られた",
};

/** 出店予定の公開後に、予定のせいで地図に出ない理由 */
const SCHEDULE_REASONS: Partial<Record<NonNullable<ShopProfile["nextMarketStatus"]>, string>> = {
  not_scheduled: "次の開催日は出店予定なし",
  market_closed: "次の市は休み",
  unknown: "次の出店予定が未確認",
};

const placeKey = (marketId: string | null | undefined, position: number | null) => `${marketId ?? ""}:${position ?? ""}`;

/** 店舗ごとの「地図に表示中か」を返す関数を作る。表示中かどうかは公開マップの結果だけで決め、配置の記録は理由の説明にだけ使う。 */
export function createShopMapStatusResolver(
  map: PublicMapSnapshot,
  assignments: readonly AssignmentRow[],
  locations: readonly LocationRow[],
): (vendor: { id: string; listingStatus: ListingStatus; hasFieldRecord: boolean }) => ShopMapStatus {
  const opened = map === "hidden" ? { shops: [], profiles: [], publicMarketIds: [] } : map;
  const publicMarkets = new Set(opened.publicMarketIds);
  const shownVendors = new Set<string>();
  const shopNameByPlace = new Map<string, string>();
  for (const shop of opened.shops) {
    if (shop.vendorId) shownVendors.add(shop.vendorId);
    for (const place of [shop, ...(shop.otherMarketLocations ?? [])]) shopNameByPlace.set(placeKey(place.marketId, place.position), shop.name);
  }
  const statusByVendor = new Map(opened.profiles.map((profile) => [profile.vendorId, profile.nextMarketStatus]));

  const locationById = new Map(locations.map((location) => [location.id, location]));
  const placedAnywhere = new Set<string>();
  // 地図は、公開中の市の区画のうち最新日の配置を使う
  const latestPublic = new Map<string, { date: string; location: LocationRow }>();
  for (const row of assignments) {
    const location = row.location_id ? locationById.get(row.location_id) : undefined;
    if (!row.vendor_id || !location) continue;
    placedAnywhere.add(row.vendor_id);
    if (!location.market_id || !publicMarkets.has(location.market_id)) continue;
    const date = row.market_date ?? "";
    const previous = latestPublic.get(row.vendor_id);
    if (!previous || date > previous.date) latestPublic.set(row.vendor_id, { date, location });
  }

  const hiddenReason = (id: string, hasFieldRecord: boolean): string => {
    const status = statusByVendor.get(id);
    const scheduleReason = status && SCHEDULE_REASONS[status];
    if (scheduleReason) return scheduleReason;
    const latest = latestPublic.get(id);
    if (!latest) {
      if (placedAnywhere.has(id)) return "非公開の市の区画にだけ配置";
      return hasFieldRecord ? "現場記録だけで、区画に未配置" : "区画に未配置";
    }
    const occupant = shopNameByPlace.get(placeKey(latest.location.market_id, latest.location.store_number));
    return occupant ? `同じ区画に「${occupant}」を表示中` : "理由を確認できません";
  };

  return ({ id, listingStatus, hasFieldRecord }) => {
    if (listingStatus !== "allowed") return { shown: false, reason: LISTING_REASONS[listingStatus] };
    if (map === "hidden") return { shown: false, reason: "地図ページが一般公開停止中" };
    if (shownVendors.has(id)) return { shown: true };
    return { shown: false, reason: hiddenReason(id, hasFieldRecord) };
  };
}
