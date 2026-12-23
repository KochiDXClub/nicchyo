import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduleAdminData, ScheduleMarket } from "./adminTypes";
import { formatMarkerCode } from "@/lib/market/markerCode";

/** 管理者用データ。PostgRESTの上限を超えても後半を黙って欠落させない。 */
export async function readScheduleRows(client: SupabaseClient, table: string, fields: string, order: string[], vendorId?: string) {
  const result: Record<string, unknown>[] = [];
  for (let start = 0; ; start += 500) {
    let query = client.from(table).select(fields);
    if (vendorId) query = query.eq("vendor_id", vendorId);
    for (const key of order) query = query.order(key);
    const { data, error } = await query.range(start, start + 499);
    if (error) throw new Error(`Failed to load ${table}`);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    result.push(...page);
    if (page.length < 500) return result;
  }
}
/**
 * 場所と所属を市で分け、別の開催曜日のルールが混ざらないようにする。
 */
function scopeSchedule(
  marketId: string | undefined,
  places: ScheduleAdminData["places"],
  memberships: ScheduleAdminData["memberships"],
  periods: ScheduleAdminData["periods"],
  rules: ScheduleAdminData["rules"],
  overrides: ScheduleAdminData["overrides"],
) {
  const keptPlaces = places.filter((place) => "market_id" in place && place.market_id === marketId);
  const placeIds = new Set(keptPlaces.map((place) => place.id));
  const keptMemberships = memberships.filter((membership) => placeIds.has(membership.location_id));
  const membershipIds = new Set(keptMemberships.map((membership) => membership.id));
  return {
    places: keptPlaces,
    memberships: keptMemberships,
    periods: periods.filter((period) => membershipIds.has(period.membership_id)),
    rules: rules.filter((rule) => membershipIds.has(rule.membership_id)),
    overrides: overrides.filter((override) => placeIds.has(override.location_id)),
  };
}

const DEFAULT_MARKET_SLUG = "nichiyo";

/**
 * 1つの市の予定。marketId を省いたときは日曜市（市を選ぶ前の既存の呼び出し）。
 * 市が見つからなければ market を付けずに返すので、呼び出し側で 404 にする。
 */
export async function readScheduleData(db: SupabaseClient, { marketId }: { marketId?: string } = {}): Promise<ScheduleAdminData> {
  const [markets, places0, vendors, memberships0, periods0, rules0, overrides0, marketDays, legacyAssignments] = await Promise.all([
    readScheduleRows(db, "markets", "id,slug,name,weekday,is_public,marker_prefix", ["weekday", "id"]),
    readScheduleRows(db, "market_locations", "id,market_id,store_number,marker_no,official_number,branch_number,district,place_name,latitude,longitude", ["id"]),
    readScheduleRows(db, "vendors", "id,shop_name,market_place_id", ["id"]),
    readScheduleRows(db, "market_place_memberships", "id,location_id,vendor_id,vendor_number", ["id"]),
    readScheduleRows(db, "market_place_membership_periods", "id,membership_id,starts_on,ends_on", ["id"]),
    readScheduleRows(db, "market_place_schedule_rules", "id,membership_id,period_id,cadence,starts_on,ends_on,anchor_on,month_weeks,voided_at", ["id"]),
    readScheduleRows(db, "market_place_schedule_overrides", "location_id,market_date,membership_id,updated_at,revision,is_cleared", ["location_id", "market_date"]),
    readScheduleRows(db, "market_days", "market_id,market_date,status", ["market_date", "market_id"]),
    readScheduleRows(db, "location_assignments", "id,vendor_id,location_id,market_date", ["id"]),
  ]);
  const list: ScheduleMarket[] = (markets as (ScheduleMarket & { marker_prefix?: string | null })[]).map(({ id, slug, name, weekday, is_public }) => ({ id, slug, name, weekday, is_public }));
  const market = list.find((item) => marketId ? item.id === marketId : item.slug === DEFAULT_MARKET_SLUG);
  const prefix = (markets.find((item) => item.id === market?.id)?.marker_prefix as string | null | undefined) ?? null;
  const scoped = scopeSchedule(market?.id, places0 as never[], memberships0 as never[], periods0 as never[], rules0 as never[], overrides0 as never[]);
  // 表示用の番号（su005）を、市の接頭語と marker_no から組み立てる
  const places = scoped.places.map((place) => ({ ...place, marker_code: formatMarkerCode(prefix, (place as { marker_no?: number | null }).marker_no) }));
  // 旧配置も市で分ける。混ぜると、別の市の場所が「場所不明」として並ぶ
  const placeIds = new Set(scoped.places.map((place) => place.id));
  return {
    ...scoped, places, vendors, market, markets: list,
    marketDays: marketDays.filter((day) => day.market_id === market?.id),
    legacyAssignments: legacyAssignments.filter((item) => placeIds.has(item.location_id as string)),
  } as unknown as ScheduleAdminData;
}

/** 1店舗の出店先を、市をまたいで返す（現場登録の表示用）。予定の計算はしない。 */
export async function readVendorPlaces(db: SupabaseClient, vendorId: string): Promise<Pick<ScheduleAdminData, "markets" | "places" | "vendors" | "memberships" | "periods" | "legacyAssignments">> {
  const [markets, places, vendor, memberships, periods, legacyAssignments] = await Promise.all([
    readScheduleRows(db, "markets", "id,slug,name,weekday,is_public", ["weekday", "id"]),
    readScheduleRows(db, "market_locations", "id,market_id,store_number,official_number,branch_number,district,place_name", ["id"]),
    db.from("vendors").select("id,shop_name,market_place_id").eq("id", vendorId).maybeSingle(),
    readScheduleRows(db, "market_place_memberships", "id,location_id,vendor_id,vendor_number", ["id"], vendorId),
    readScheduleRows(db, "market_place_membership_periods", "id,membership_id,starts_on,ends_on", ["id"]),
    readScheduleRows(db, "location_assignments", "id,vendor_id,location_id,market_date", ["id"], vendorId),
  ]);
  if (vendor.error) throw new Error("Failed to load vendors");
  const owned = new Set(memberships.map((item) => item.id));
  const used = new Set([...memberships, ...legacyAssignments].map((item) => item.location_id));
  used.add(vendor.data?.market_place_id);
  return {
    markets, memberships, legacyAssignments, vendors: vendor.data ? [vendor.data] : [],
    places: places.filter((item) => used.has(item.id)),
    periods: periods.filter((item) => owned.has(item.membership_id)),
  } as unknown as Awaited<ReturnType<typeof readVendorPlaces>>;
}

/** 公開判定に必要な予定だけ。店舗名・旧配置の全履歴は取得しない。 */
async function readPublicScheduleRows(db: SupabaseClient) {
  const [markets, places, memberships, periods, rules, overrides] = await Promise.all([
    readScheduleRows(db, "markets", "id,slug", ["id"]),
    readScheduleRows(db, "market_locations", "id,market_id", ["id"]),
    readScheduleRows(db, "market_place_memberships", "id,location_id,vendor_id,vendor_number", ["id"]),
    readScheduleRows(db, "market_place_membership_periods", "id,membership_id,starts_on,ends_on", ["id"]),
    readScheduleRows(db, "market_place_schedule_rules", "id,membership_id,period_id,cadence,starts_on,ends_on,anchor_on,month_weeks,voided_at", ["id"]),
    readScheduleRows(db, "market_place_schedule_overrides", "location_id,market_date,membership_id,updated_at,revision,is_cleared", ["location_id", "market_date"]),
  ]);
  return { markets: markets as { id: string; slug: string }[], places, memberships, periods, rules, overrides };
}

export async function readPublicSchedulesByMarket(db: SupabaseClient) {
  const { markets, places, memberships, periods, rules, overrides } = await readPublicScheduleRows(db);
  return markets.map(({ id, slug }) => ({
    id,
    slug,
    schedule: {
      ...scopeSchedule(id, places as never[], memberships as never[], periods as never[], rules as never[], overrides as never[]),
      vendors: [],
      marketDays: [],
      legacyAssignments: [],
    } satisfies ScheduleAdminData,
  }));
}

export async function readPublicScheduleData(db: SupabaseClient): Promise<ScheduleAdminData> {
  const { markets, places, memberships, periods, rules, overrides } = await readPublicScheduleRows(db);
  const scoped = scopeSchedule(markets.find((market) => market.slug === "nichiyo")?.id, places as never[], memberships as never[], periods as never[], rules as never[], overrides as never[]);
  return { ...scoped, vendors: [], marketDays: [], legacyAssignments: [] };
}
