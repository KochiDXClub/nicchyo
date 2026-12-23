import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Measurements } from "./stalls";

export async function readMeasurements(db: SupabaseClient) {
  const market = await db.from("markets").select("id").eq("slug","nichiyo").single();
  if (market.error || !market.data) throw new Error("市を確認できません");
  const id = market.data.id as string;
  const {data,error} = await db.rpc("stall_measurement_state",{p_market:id});
  if (error || !data) throw new Error("寸法を取得できません");
  return { id, state: data as Measurements };
}

export async function record(db: SupabaseClient, market: string, actor: string, version: number, body: object) {
  const {data,error} = await db.rpc("record_stall_measurement",{p_market:market,p_actor:actor,p_version:version,p_body:body});
  if (error || !data) throw new Error("保存できません");
  return data.status === "ok";
}
