import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Measurements } from "./stalls";

/** 寸法と版は市ごと。市の指定を省けないようにし、別の市の寸法を読ませない。 */
export async function readMeasurements(db: SupabaseClient, market: string) {
  const {data,error} = await db.rpc("stall_measurement_state",{p_market:market});
  if (error || !data) throw new Error("寸法を取得できません");
  return data as Measurements;
}

export async function record(db: SupabaseClient, market: string, actor: string, version: number, body: object) {
  const {data,error} = await db.rpc("record_stall_measurement",{p_market:market,p_actor:actor,p_version:version,p_body:body});
  if (error || !data) throw new Error("保存できません");
  return data.status === "ok";
}
