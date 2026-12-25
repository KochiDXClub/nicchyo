import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type ConsultLogInsert = Database["public"]["Tables"]["ai_consult_logs"]["Insert"];

/** Postgres の外部キー違反 */
const FOREIGN_KEY_VIOLATION = "23503";

/**
 * AI相談ログを書き込む。失敗しても来訪者への応答は止めないので、エラーはログに出すだけにする。
 *
 * store_id は vendors への外部キー（#1503）。店舗の一覧はキャッシュから取るので、消した直後の店が
 * 混ざることがある。まとめて 1 回で入れると、その 1 行のせいで同じ相談の全部の行が落ちる。
 * そのときは、もう無い店の store_id を null にして入れ直す（外部キーの on delete set null と同じ扱い）。
 */
export async function insertConsultLogs(supabase: SupabaseClient<Database>, logs: ConsultLogInsert[]): Promise<void> {
  const { error } = await supabase.from("ai_consult_logs").insert(logs);
  if (!error) return;
  if (error.code !== FOREIGN_KEY_VIOLATION) {
    console.error("[ai_consult_logs] insert failed:", error.message);
    return;
  }

  const storeIds = [...new Set(logs.map((log) => log.store_id).filter((id): id is string => !!id))];
  const existing = await supabase.from("vendors").select("id").in("id", storeIds);
  if (existing.error) {
    console.error("[ai_consult_logs] insert failed:", error.message);
    return;
  }
  const existingIds = new Set((existing.data ?? []).map((row) => row.id));
  const retry = await supabase
    .from("ai_consult_logs")
    .insert(logs.map((log) => (log.store_id && !existingIds.has(log.store_id) ? { ...log, store_id: null } : log)));
  if (retry.error) console.error("[ai_consult_logs] insert failed:", retry.error.message);
}
