/**
 * 管理操作まわりの「拒否・失敗」の回数（監査ログ画面の上に出す）。
 * DB は読まない。このサーバーインスタンスで、起動以降に logEvent が数えた回数だけ。
 * サーバーレスではインスタンスごとに別で、再起動で消える（正本は Vercel のログ）。
 */

import { getRecentEvents } from "./log";

export type SecuritySignals = {
  /** 回数の数え始め（インスタンスの起動時刻） */
  since: string;
  /** 未ログインで管理 API を呼ばれて拒否した回数（ボットでも増える） */
  adminUnauthenticated: number;
  /** ログイン済みだが管理者ではない人が管理 API を呼んで拒否した回数 */
  adminForbidden: number;
  /** 管理操作の監査ログの記録に失敗した回数 */
  auditWriteFailed: number;
};

export function getSecuritySignals(): SecuritySignals {
  const { since, counts } = getRecentEvents();
  return {
    since,
    adminUnauthenticated: counts["security.admin_api_unauthenticated"] ?? 0,
    adminForbidden: counts["security.admin_api_forbidden"] ?? 0,
    auditWriteFailed: counts["audit.write_failed"] ?? 0,
  };
}
