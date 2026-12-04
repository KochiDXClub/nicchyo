/**
 * 操作ログの「もっと見る」で、前のページの最後の行から続きを読むためのクエリ文字列（before と beforeId）。
 * 出店者側（/api/vendor/activity-logs）と運営側（/api/admin/vendor-activity-logs）で同じ形。
 * サーバー側の確かめ方は lib/vendor/activityLogQuery.server.ts の ActivityLogCursorSchema。
 */
/** 前のページの最後の行 */
export type ActivityLogPageCursor = { createdAt: string; id: number };

export function activityLogCursorQuery(last: ActivityLogPageCursor): string {
  return new URLSearchParams({ before: last.createdAt, beforeId: String(last.id) }).toString();
}
