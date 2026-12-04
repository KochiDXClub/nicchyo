import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { VENDOR_ACTIVITY_LABELS } from "./activityLog";

/** 1 回に返す件数 */
export const ACTIVITY_LOG_PAGE_SIZE = 30;

export type ActivityLogItem = {
  id: number;
  actorName: string;
  action: string;
  label: string;
  summary: string;
  createdAt: string;
};

/**
 * 続きを読むときの位置（前のページの最後の行の created_at と id）。クエリ文字列の ?before=&beforeId= を確かめる。
 * created_at は PostgREST が返したまま（例 2026-10-08T01:23:45.123456+00:00）渡されるので、オフセット付きを通す。
 */
export const ActivityLogCursorSchema = z.object({
  before: z.string().datetime({ offset: true }).optional(),
  beforeId: z.coerce.number().int().positive().optional(),
});
export type ActivityLogCursor = z.infer<typeof ActivityLogCursorSchema>;

/**
 * 店舗の操作ログを新しい順（created_at、同じ時刻なら id の大きい順）に 1 ページ読む。
 * before / beforeId を渡すと、その行より古い分を返す（同じ時刻の行がページの境目で抜けない）。
 * 出店者側（audit_view の権限があるメンバー）と、運営の管理画面の両方が使う。呼ぶ側が、見てよい人かを先に確かめること。
 */
export async function fetchActivityLogPage(
  db: SupabaseClient,
  vendorId: string,
  cursor: ActivityLogCursor = {},
): Promise<{ logs: ActivityLogItem[]; hasMore: boolean } | null> {
  const { before, beforeId } = cursor;
  let query = db
    .from("vendor_activity_logs")
    .select("id, actor_name, action, summary, created_at")
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(ACTIVITY_LOG_PAGE_SIZE + 1);
  if (before && beforeId) {
    // before は ActivityLogCursorSchema で日時の形を確かめた値なので、そのまま式に入れてよい
    query = query.or(`created_at.lt."${before}",and(created_at.eq."${before}",id.lt.${beforeId})`);
  } else if (before) {
    query = query.lt("created_at", before);
  }

  const { data, error } = await query;
  if (error) return null;

  const rows = data ?? [];
  return {
    logs: rows.slice(0, ACTIVITY_LOG_PAGE_SIZE).map((row) => ({
      id: row.id as number,
      // 名前が空なのは、退会したメンバー・運営の操作など
      actorName: (row.actor_name as string | null) ?? "（退会したメンバーなど）",
      action: row.action as string,
      label: (VENDOR_ACTIVITY_LABELS as Record<string, string>)[row.action as string] ?? (row.action as string),
      summary: row.summary as string,
      createdAt: row.created_at as string,
    })),
    hasMore: rows.length > ACTIVITY_LOG_PAGE_SIZE,
  };
}
