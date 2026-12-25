import { withCategory } from "@/lib/categories/catalog";
import { fetchCategories } from "@/lib/categories/server";
import { applyShopTranslations } from "@/lib/i18n/shopTranslation.server";
import type { Locale } from "@/lib/i18n/config";
import type { PublicMarket } from "@/lib/market/publicMarkets.server";
import type { ScheduleAdminData } from "@/lib/market-schedule/adminTypes";
import { managedVendorIdsForDate, publicDay } from "@/lib/market-schedule/publicAssignments";
import type { Shop, ShopProfile } from "@/app/(public)/map/types/shopData";
import { buildVendorProfiles, buildVendorShops, type ActiveContentRow, type VendorShopBaseRows } from "@/app/(public)/map/services/shopDb";
import { withVendorClosedDay } from "@/lib/shops/marketStatus";
import { nextWeekdayJstString } from "@/lib/time/jstDate";

export type MapMarketSelection = {
  markets: PublicMarket[];
  initial?: PublicMarket;
  /** 開催回を指定する出店確認用。通常の地図は従来どおり次の曜日を使う。 */
  occurrenceDates?: ReadonlyMap<string, string>;
};

export function scopeShopLocations(base: VendorShopBaseRows, market: PublicMarket): VendorShopBaseRows {
  const locations = base.locations.filter((location) => location.market_id === market.id);
  const ids = new Set(locations.map((location) => location.id));
  return { ...base, locations, assignments: base.assignments.filter((row) => row.location_id && ids.has(row.location_id)) };
}

/**
 * 非公開の市にだけ登録され、公開中の市には予定も旧配置も無い店。地図・店舗ページ・一覧から外す。
 * 公開中の市に旧配置が1件でもあれば外さない（今週の配置が無い週・休市の日もプロフィールを残す）。
 */
export function hiddenOnlyVendorIds(
  schedules: readonly { id: string; schedule: Pick<ScheduleAdminData, "memberships"> }[],
  publicMarketIds: ReadonlySet<string>,
  base: Pick<VendorShopBaseRows, "locations" | "assignments">,
): Set<string> {
  const hidden = new Set<string>();
  const shown = new Set<string>();
  for (const { id, schedule } of schedules) {
    const vendorIds = publicMarketIds.has(id) ? shown : hidden;
    for (const member of schedule.memberships) vendorIds.add(member.vendor_id);
  }
  const publicLocationIds = new Set(base.locations.filter((location) => location.market_id && publicMarketIds.has(location.market_id)).map((location) => location.id));
  for (const row of base.assignments) {
    if (row.vendor_id && row.location_id && publicLocationIds.has(row.location_id)) shown.add(row.vendor_id);
  }
  for (const vendorId of shown) hidden.delete(vendorId);
  return hidden;
}

type MarketSchedule = { date: string; data: ScheduleAdminData };

export async function buildMarketShopData(
  base: VendorShopBaseRows,
  posts: ActiveContentRow[],
  selection: MapMarketSelection,
  schedules: ReadonlyMap<string, MarketSchedule>,
  visibleIds: ReadonlyMap<string, number>,
  hiddenOnlyVendors: ReadonlySet<string>,
  scheduleEnabled: boolean,
  locale: Locale,
): Promise<{ shops: Shop[]; profiles: ShopProfile[] }> {
  const categoriesPromise = fetchCategories().catch(() => []);
  const placements = new Map<string, Shop>();
  const statuses = new Map<string, ShopProfile["nextMarketStatus"]>();
  // 出店状況・配置を出した市（ラベルに市名を出すため）
  const statusMarkets = new Map<string, PublicMarket>();
  const placementMarkets = new Map<string, PublicMarket>();
  const markets = [...selection.markets].sort((a, b) => Number(b.id === selection.initial?.id) - Number(a.id === selection.initial?.id));
  const visible = new Set(visibleIds.keys());
  // 店の ID は、予定の公開切替の前でも店舗 ID（1000以上）を使う。場所の番号を ID にすると、
  // お気に入りページ・店舗ページ（どちらも店舗 ID）で同じ店を見つけられない
  const identified: VendorShopBaseRows = {
    ...base,
    vendors: base.vendors.flatMap((vendor) => {
      const publicId = visibleIds.get(vendor.id);
      return publicId === undefined ? [] : [{ ...vendor, public_shop_id: publicId }];
    }),
  };
  for (const market of markets) {
    const scoped = scopeShopLocations(identified, market);
    const plan = schedules.get(market.id);
    const legacy = market.slug === "nichiyo" && !scheduleEnabled;
    if (!legacy && !plan) continue;

    const occurrenceDate = selection.occurrenceDates?.get(market.id);
    if (legacy && occurrenceDate && new Date(occurrenceDate + "T00:00:00Z").getUTCDay() !== market.weekday) {
      // 曜日外の特別開催には常設ピンを流用せず、当日の旧配置だけを対象にする。
      scoped.assignments = scoped.assignments.filter((row) => row.market_date === occurrenceDate);
    }

    if (plan) {
      const { data, date } = plan;
      const { statuses: vendorStatuses, assignments } = publicDay(data, date, scoped.assignments, visible, market.weekday);
      const managed = managedVendorIdsForDate(data, date);
      scoped.assignments = assignments.filter(
        (row) => row.vendor_id && (vendorStatuses.get(row.vendor_id) === "scheduled" || !managed.has(row.vendor_id))
      );
      for (const [id, status] of vendorStatuses) {
        if (!statuses.has(id) || statuses.get(id) === "unknown") {
          statuses.set(id, status);
          statusMarkets.set(id, market);
        }
      }
    }
    const shops = buildVendorShops(scoped, posts, {
      stableIds: true,
      useStoredRoadSide: market.slug !== "nichiyo",
    });
    for (const shop of shops) {
      if (!shop.vendorId) continue;
      const primary = placements.get(shop.vendorId);
      if (!primary) {
        placements.set(shop.vendorId, { ...shop, marketId: market.id });
        placementMarkets.set(shop.vendorId, market);
        continue;
      }
      const { lat, lng, position, chome, roadSide, assignmentMarketDate } = shop;
      (primary.otherMarketLocations ??= []).push({ marketId: market.id, lat, lng, position, chome, roadSide, assignmentMarketDate });
    }
  }

  const categories = await categoriesPromise;
  const positioned = [...placements.values()].sort((a, b) => a.id - b.id);
  // 「出店しない日」は、状況を出した市の次の開催日と照らし合わせる。市が決まらない店は日曜市（従来の文言）
  const nextDateOf = (market: PublicMarket | undefined) => (market && schedules.get(market.id)?.date) ?? nextWeekdayJstString(market?.weekday ?? 0);
  if (!scheduleEnabled) {
    const shops = await applyShopTranslations(positioned.map((shop) => withCategory(withVendorClosedDay(shop, nextDateOf(placementMarkets.get(shop.vendorId ?? ""))), categories)), locale);
    return { shops, profiles: shops };
  }

  const publicBase = { ...base, vendors: base.vendors.filter((vendor) => !hiddenOnlyVendors.has(vendor.id)) };
  const profiles = buildVendorProfiles(publicBase, posts, visibleIds).map((profile) => {
    const location = placements.get(profile.vendorId ?? "");
    const vendorId = profile.vendorId ?? "";
    const labelMarket = location ? placementMarkets.get(vendorId) : statusMarkets.get(vendorId);
    return withCategory(withVendorClosedDay({
      ...profile,
      nextMarketStatus: location ? "scheduled" as const : statuses.get(vendorId) ?? "unknown" as const,
      nextMarketLabel: labelMarket ? { name: labelMarket.name, weekday: labelMarket.weekday } : null,
      hasMapLocation: !!location,
      assignmentMarketDate: location?.assignmentMarketDate ?? null,
    }, nextDateOf(labelMarket)), categories);
  });
  const translated = await applyShopTranslations(profiles, locale);
  const byId = new Map(translated.map((profile) => [profile.id, profile]));
  const shops = positioned.flatMap((shop) => {
    const profile = byId.get(shop.id);
    return profile ? [{ ...shop, ...profile }] : [];
  });
  return { shops, profiles: translated };
}
