import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RecordStatus, StallPosition, StallPositionInput } from "./stallPosition";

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
