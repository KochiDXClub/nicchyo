/**
 * ブラウザの JS エラーの保存と読み出し（client_error_groups。supabase/migrations/20261208130000_*）。
 *
 * 書き込みの負荷を抑えるため、同じエラー（fingerprint）は 1 インスタンスで THROTTLE_MS に 1 回だけ書き、
 * その間の件数はメモリに貯めて次の書き込みでまとめて足す。保存できなくても来訪者には何も起きない。
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { clientErrorFingerprint, type ClientErrorReport } from "./clientError";
import { logEvent } from "./log";
import { addDaysToDateString, todayJstString } from "@/lib/time/jstDate";

const THROTTLE_MS = 30_000;
const MAX_TRACKED = 500;

const pending = new Map<string, { count: number; lastWriteAt: number }>();

export type StoreClient = Pick<SupabaseClient, "rpc">;

export async function recordClientError(
  client: StoreClient | null,
  report: ClientErrorReport,
  now: () => number = Date.now
): Promise<"written" | "throttled" | "skipped"> {
  if (!client) return "skipped";
  const fingerprint = clientErrorFingerprint(report);
  const t = now();
  const entry = pending.get(fingerprint);
  if (entry && t - entry.lastWriteAt < THROTTLE_MS) {
    entry.count += 1;
    return "throttled";
  }
  const count = (entry?.count ?? 0) + 1;
  if (pending.size >= MAX_TRACKED) pending.clear();
  pending.set(fingerprint, { count: 0, lastWriteAt: t });

  const { error } = await client.rpc("record_client_error", {
    p_fingerprint: fingerprint,
    p_kind: report.kind,
    p_message: report.message,
    p_source: report.source,
    p_line: report.line,
    p_column: report.column,
    p_path: report.path,
    p_sample: { stack: report.stack, breadcrumbs: report.breadcrumbs, env: report.env },
    p_count: count,
  });
  if (error) {
    logEvent("warn", "client_error.store_failed", { error });
    return "skipped";
  }
  return "written";
}

export type ClientErrorGroup = {
  fingerprint: string;
  kind: string;
  message: string;
  source: string | null;
  line: number | null;
  path: string | null;
  count: number;
  days: number;
  firstSeen: string;
  lastSeen: string;
  sample: { stack?: string | null; breadcrumbs?: unknown[]; env?: Record<string, unknown> };
};

type Row = {
  day: string;
  fingerprint: string;
  kind: string;
  message: string;
  source: string | null;
  line: number | null;
  path: string | null;
  count: number;
  first_seen: string;
  last_seen: string;
  sample: ClientErrorGroup["sample"];
};

/** 直近 days 日のエラーを、同じエラーごとにまとめて、件数の多い順に返す */
export async function listClientErrorGroups(
  client: Pick<SupabaseClient, "from"> | null,
  days = 14,
  limit = 30,
  now: Date = new Date()
): Promise<{ groups: ClientErrorGroup[]; error: string | null }> {
  if (!client) return { groups: [], error: "未設定" };
  // day は日本時間の日付で記録している（record_client_error）。起点も日本時間の日付で作る
  const since = addDaysToDateString(todayJstString(now), -days);
  const { data, error } = await client
    .from("client_error_groups")
    .select("day,fingerprint,kind,message,source,line,path,count,first_seen,last_seen,sample")
    .gte("day", since)
    .order("last_seen", { ascending: false })
    .limit(1000);
  if (error) return { groups: [], error: error.message.slice(0, 200) };

  const merged = new Map<string, ClientErrorGroup>();
  for (const row of (data ?? []) as Row[]) {
    const existing = merged.get(row.fingerprint);
    if (!existing) {
      merged.set(row.fingerprint, {
        fingerprint: row.fingerprint,
        kind: row.kind,
        message: row.message,
        source: row.source,
        line: row.line,
        path: row.path,
        count: row.count,
        days: 1,
        firstSeen: row.first_seen,
        lastSeen: row.last_seen,
        sample: row.sample ?? {},
      });
    } else {
      existing.count += row.count;
      existing.days += 1;
      if (row.first_seen < existing.firstSeen) existing.firstSeen = row.first_seen;
    }
  }
  return { groups: [...merged.values()].sort((a, b) => b.count - a.count).slice(0, limit), error: null };
}

/** テスト用 */
export function resetClientErrorStoreForTest(): void {
  pending.clear();
}
