import type { ScheduleAdminData, ScheduleMarket, PlaceRow } from "@/lib/market-schedule/adminTypes";
import { resolveSchedule } from "@/lib/market-schedule/resolve";
import type { PlannedDay } from "@/lib/market-schedule/calendar";
import { comparePlaceNumbers, formatMarketAddress } from "@/lib/market-schedule/address";

/** 1つの市の予定。enabled は、保存した予定が公開地図に出るか。 */
export type Schedule = ScheduleAdminData & { enabled: boolean; market: ScheduleMarket; markets: ScheduleMarket[] };

export function placeName(place: PlaceRow) {
  const number = place.official_number == null ? place.store_number :
    formatMarketAddress({ main: place.official_number, branch: place.branch_number });
  return [`区画 ${number}`, place.marker_code, place.place_name].filter(Boolean).join(" · ");
}

export function planFor(data: ScheduleAdminData, date: string) {
  const names = new Map(data.vendors.map(v => [v.id, v.shop_name || "店名未設定"]));
  const rows = resolveSchedule(data, date);
  const byId = new Map(rows.map(row => [row.locationId, row]));
  const active = new Set(data.periods.filter(p => p.starts_on <= date && (!p.ends_on || date <= p.ends_on)).map(p => p.membership_id));
  const describe = (row: PlannedDay) => {
    const shops = row.vendorIds.map(id => names.get(id) ?? "店舗不明").join("・");
    switch (row.state) {
      case "scheduled": return shops;
      case "market_closed": return "休市・中止";
      case "closed": return "休み";
      case "unplanned": return "未設定";
      case "conflict": return "競合 " + shops;
    }
  };
  function edit(locationId: string, choice: string) {
    const before = byId.get(locationId)!;
    const previous = data.overrides.find(o => o.location_id === locationId && o.market_date === date);
    const members = data.memberships.filter(m => m.location_id === locationId && active.has(m.id));
    const options = members.map(m => ({
      id: m.id, label: `${names.get(m.vendor_id) ?? "店舗不明"}（場所内 ${m.vendor_number}）`,
    }));
    options.push({ id: "closed", label: "この回を休みにする" });
    if (previous && !previous.is_cleared) options.push({ id: "clear", label: "指定を解除し、通常の予定に戻す" });
    const member = members.find(m => m.id === choice);
    const expected = previous?.revision ?? null;
    const change = { action: "override", locationId, date, membershipId: member?.id ?? null,
      mode: choice === "clear" ? "clear" : "set", expected };
    const current = previous && !previous.is_cleared ? previous.membership_id ?? "closed" : "clear";
    const valid = current !== choice && before.state !== "market_closed" && options.some(o => o.id === choice);
    const overrides = data.overrides.filter(o => o !== previous);
    if (change.mode === "set") overrides.push({ location_id: locationId, market_date: date,
      membership_id: change.membershipId, revision: (expected ?? 0) + 1, is_cleared: false, updated_at: "" });
    const after = valid ? resolveSchedule({ ...data, overrides }, date).find(r => r.locationId === locationId)! : before;
    return { options, current, change, valid: valid && after.state !== "conflict", conflict: valid && after.state === "conflict",
      before: describe(before), after: describe(after), action: options.find(o => o.id === choice)?.label };
  }
  return { byId, describe, edit };
}

/** 市の予定を読む。市も場所も指定しなければ既定の市。指定と違う市の応答は使わない。 */
export async function readPlan({ market, location }: { market?: string | null; location?: string | null } = {}): Promise<Schedule> {
  const params = new URLSearchParams({ map: "1" });
  if (market) params.set("market", market);
  else if (location) params.set("location", location);
  const res = await fetch(`/api/admin/market-schedule?${params}`, { cache: "no-store" });
  if (!res.ok) throw new Error();
  const data = await res.json();
  if (typeof data.enabled !== "boolean" || !data.market || (market && data.market.id !== market)) throw new Error();
  return { ...data, places: [...data.places].sort(comparePlaceNumbers) };
}
