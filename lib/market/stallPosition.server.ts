import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readScheduleRows } from "@/lib/market-schedule/read.server";
import type { RecordStatus, StallPosition, StallPositionInput, StallPositionSheet } from "./stallPosition";

/** 記録する画面で使う、市の区画と今の位置。marketId を省くと日曜市。市が無ければ null */
export async function readStallPositionSheet(db: SupabaseClient, marketId: string | null): Promise<StallPositionSheet | null> {
  const [markets, places] = await Promise.all([
    readScheduleRows(db, "markets", "id,slug,name,weekday,is_public", ["weekday", "id"]),
    readScheduleRows(db, "market_locations", "id,market_id,store_number,official_number,branch_number,district,latitude,longitude,road_id,road_side", ["id"]),
  ]);
  const list = markets as unknown as StallPositionSheet["markets"];
  const market = list.find((item) => (marketId ? item.id === marketId : item.slug === "nichiyo"));
  if (!market) return null;
  return {
    market,
    markets: list,
    places: (places as unknown as StallPositionSheet["places"]).filter((place) => place.market_id === market.id),
    positions: await readStallPositions(db, market.id),
  };
}

/** 市の、区画ごとの今の位置 */
export async function readStallPositions(db: SupabaseClient, marketId: string): Promise<StallPosition[]> {
  const { data, error } = await db.rpc("current_stall_positions", { p_market: marketId });
  if (error || !data) throw new Error("実際の位置を取得できません");
  return data as StallPosition[];
}

export async function recordStallPosition(
  db: SupabaseClient,
  actor: string,
  input: StallPositionInput,
): Promise<{ status: RecordStatus; version?: number }> {
  const { data, error } = await db.rpc("record_stall_position", {
    p_actor: actor,
    p_market: input.marketId,
    p_location: input.locationId,
    p_expected: input.expected,
    p_latitude: input.latitude,
    p_longitude: input.longitude,
    p_facing: input.facing,
    p_method: input.method,
    p_accuracy: input.accuracyM,
  });
  if (error || !data) throw new Error("実際の位置を保存できません");
  return data as { status: RecordStatus; version?: number };
}
