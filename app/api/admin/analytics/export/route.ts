import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { addDaysToDateString, todayJstString } from "@/lib/time/jstDate";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { toCsv } from "@/lib/utils/csv";
import { aggregateExportRows, readAllExportRows } from "@/lib/analytics/exportRows";
import { enforceRateLimit } from "@/lib/security/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = {
  page_analytics: { table: "web_page_analytics", date: "visit_date", columns: ["visit_date", "visitor_key", "path", "duration_seconds", "user_role"], dimension: "path", dateOnly: true },
  shop_views: { table: "shop_page_views", date: "viewed_at", columns: ["viewed_at", "vendor_id", "source"], dimension: "source", dateOnly: false },
  search_logs: { table: "product_search_logs", date: "searched_at", columns: ["searched_at", "keyword", "result_count"], dimension: undefined, dateOnly: false },
  consult_logs: { table: "ai_consult_logs", date: "consulted_at", columns: ["consulted_at", "intent_category", "location_type", "is_recommendation", "store_id"], dimension: "intent_category", dateOnly: false },
  guide_events: { table: "guide_events", date: "created_at", columns: ["created_at", "event_type", "kinds", "spot_key", "origin_type", "walk_minutes", "distance_meters"], dimension: "event_type", dateOnly: false },
} as const;
type ExportType = keyof typeof TYPES;

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const rateLimited = await enforceRateLimit(req, { bucket: "analytics-export", limit: 10, windowMs: 600000 });
  if (rateLimited) return rateLimited;
  const params = req.nextUrl.searchParams;
  const type = params.get("type") ?? "page_analytics";
  const mode = params.get("mode") ?? "summary";
  const days = Number(params.get("days") ?? "30");
  if (!Object.hasOwn(TYPES, type) || !["summary", "raw"].includes(mode) || !Number.isInteger(days) || days < 1 || days > 365) {
    return NextResponse.json({ error: "出力条件が不正です" }, { status: 400 });
  }
  const spec = TYPES[type as ExportType];
  const today = todayJstString();
  const since = addDaysToDateString(today, 1 - days);
  const until = addDaysToDateString(today, 1);
  const lower = spec.dateOnly ? since : new Date(`${since}T00:00:00+09:00`).toISOString();
  // 出力の途中で追加された行がページの境界をずらさないよう、開始時点で打ち切る。
  // 日時の列は開始時刻で打ち切る（id が uuid の表は、id の大小が追加の順にならない）。
  // 日付だけの列（web_page_analytics.visit_date、id は bigserial）は時刻で切れないので、開始時点の最大 id で打ち切る。
  const upper = spec.dateOnly ? until : new Date().toISOString();
  try {
    let snapshotMaxId: number | null = null;
    if (spec.dateOnly) {
      const latest = await auth.adminClient.from(spec.table).select("id").order("id", { ascending: false }).limit(1).maybeSingle();
      if (latest.error) throw new Error("データ取得に失敗しました");
      snapshotMaxId = Number((latest.data as { id?: number } | null)?.id ?? 0);
    }
    const rows = await readAllExportRows<Record<string, unknown>>(async (from, to) => {
      let query = auth.adminClient.from(spec.table).select([...spec.columns, "id"].join(","))
        .gte(spec.date, lower).lt(spec.date, upper);
      if (snapshotMaxId !== null) query = query.lte("id", snapshotMaxId);
      const result = await query.order(spec.date, { ascending: false }).order("id", { ascending: false }).range(from, to);
      return { data: result.data as unknown as Record<string, unknown>[] | null, error: result.error };
    });
    // 生データからは閲覧者識別子を外す（CSV は共有されやすく、日別の分析には不要）
    const rawColumns = spec.columns.filter((column) => column !== "visitor_key");
    const output = mode === "raw"
      ? rows.map((row) => Object.fromEntries(rawColumns.map((column) => [column, row[column]])))
      : aggregateExportRows(rows, spec.date, spec.dimension);
    const columns = mode === "raw" ? rawColumns : ["date", "category", "count"];
    await logAdminAudit(auth.adminClient, { id: auth.user.id, email: auth.user.email, role: auth.role }, { action: "analytics_export", targetType: "analytics", details: JSON.stringify({ type, mode, since, until: today, rows: output.length }) });
    return new NextResponse(toCsv(output, columns), { headers: { ...privateNoStoreHeaders(), "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${type}_${mode}_${since}_to_${today}.csv"` } });
  } catch (error) {
    const overLimit = error instanceof Error && error.message.includes("上限");
    const message = overLimit ? (error as Error).message : "データ取得に失敗しました";
    return NextResponse.json({ error: message }, { status: overLimit ? 413 : 500, headers: privateNoStoreHeaders() });
  }
}
