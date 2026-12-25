// 出店者の「自分の投稿がもらったハート（合計・この 1 週間）」を読む。
// 出店者の分析画面（app/vendor/_services/analyticsService.ts）と、にちよさんへの相談（helpChatStats.server.ts）で共用する。
//
// content_reaction_summary は ID なしの日ごとの件数（content_reaction_daily）を DB で足した 1 行の view（#1069 判断 G）。
// security_invoker なので、出店者自身のクライアントで読めば、お店の分析の権限がある店舗の投稿の分だけが足される。
// 「この 1 週間」は日本時間の今日を含む 7 日。view は生成済み Database 型に未登録のため、クライアントは型を付けずに渡す。

import type { SupabaseClient } from "@supabase/supabase-js";

export type HeartTotals = { total: number; thisWeek: number };

/** 読めなければ null（0 件と取り違えない） */
export async function loadHeartSummary(supabase: SupabaseClient): Promise<HeartTotals | null> {
  const { data, error } = await supabase.from("content_reaction_summary").select("total, this_week");
  if (error) return null;
  const row = (data ?? [])[0] as { total?: number | null; this_week?: number | null } | undefined;
  return { total: row?.total ?? 0, thisWeek: row?.this_week ?? 0 };
}
