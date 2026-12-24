import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduleMarket } from "./adminTypes";
import { readPublicScheduleRollout } from "./rollout.server";

/**
 * 保存した予定が公開マップに出るか。日曜市だけは旧配置からの切り替え設定があり、
 * ほかの市は公開中なら予定をそのまま使う（shopCache.ts の loadMarketShopData と同じ判定）。
 */
export async function readScheduleVisibility(market: Pick<ScheduleMarket, "slug" | "is_public">): Promise<boolean> {
  return market.slug === "nichiyo" ? readPublicScheduleRollout() : market.is_public;
}

async function findOne(db: SupabaseClient, table: string, id: string, field: string): Promise<string | null> {
  const { data, error } = await db.from(table).select(field).eq("id", id).maybeSingle();
  if (error) throw new Error(`Failed to load ${table}`);
  return (data as Record<string, string> | null)?.[field] ?? null;
}

/** 場所・登録・繰り返しが、どの市のものか。画面の市と違う対象への保存を止めるために使う。 */
export async function marketOfScheduleTarget(db: SupabaseClient, target: { locationId?: unknown; membershipId?: unknown; ruleId?: unknown }): Promise<string | null> {
  let membership = typeof target.membershipId === "string" ? target.membershipId : null;
  if (typeof target.ruleId === "string") membership = await findOne(db, "market_place_schedule_rules", target.ruleId, "membership_id");
  let location = typeof target.locationId === "string" ? target.locationId : null;
  if (!location && membership) location = await findOne(db, "market_place_memberships", membership, "location_id");
  return location ? findOne(db, "market_locations", location, "market_id") : null;
}
