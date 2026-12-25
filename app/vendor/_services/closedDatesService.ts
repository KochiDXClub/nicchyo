import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";

// 出店しない日（休業日）を vendors.closed_dates 列で読み書きする。
// 日付は "YYYY-MM-DD" 形式の文字列で扱う。
//
// NOTE: closed_dates 列はマイグレーション
// (20260718182137_add_closed_dates_to_vendors.sql) で追加する。
// 生成済みの Database 型に列が反映されるまでは、ジェネリック無しの
// SupabaseClient にキャストして参照する（型再生成後はキャストを外せる）。
function untypedClient(): SupabaseClient {
  return createClient() as unknown as SupabaseClient;
}

/**
 * 取得に失敗したら投げる。空配列を返すと、画面が「休みなし」のまま操作でき、
 * 次の保存で登録済みの休業日を全部消してしまう（saveClosedDates は配列全体で上書きする）。
 */
export async function fetchClosedDates(vendorId: string): Promise<string[]> {
  const supabase = untypedClient();
  const { data, error } = await supabase
    .from("vendors")
    .select("closed_dates")
    .eq("id", vendorId)
    .single();

  if (error) throw error;
  if (!data) throw new Error("vendor not found");
  const dates = (data.closed_dates as string[] | null) ?? [];
  return dates.map((d) => d.slice(0, 10));
}

export async function saveClosedDates(vendorId: string, dates: string[]): Promise<void> {
  const supabase = untypedClient();
  const { data, error } = await supabase
    .from("vendors")
    .update({ closed_dates: dates, updated_at: new Date().toISOString() })
    .eq("id", vendorId)
    .select("id");

  if (error) throw error;
  // RLS で弾かれた（権限が外れた等）・行が無いときはエラーにならず 0 件になるので、成功と取り違えない
  if (!data || data.length === 0) throw new Error("休業日を保存できませんでした（店舗が見つからないか、権限がありません）。");
}
