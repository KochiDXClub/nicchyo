import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { getRole, isModerator } from "@/lib/auth/permissions";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorizeRequest() {
  const cookieStore = await cookies();
  const supabase = createServerClient(cookieStore);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !isModerator(getRole(user))) return { user: null, error: "Forbidden" };
  return { user, error: null };
}

export type ReportStatus = "open" | "in_review" | "resolved" | "dismissed";

export interface Report {
  id: string;
  target_type: string;
  target_id: string;
  target_name: string | null;
  reason: string;
  details: string | null;
  reporter_id: string | null;
  reporter_email: string | null;
  status: ReportStatus;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(req: Request) {
  const { error } = await authorizeRequest();
  if (error) return NextResponse.json({ error }, { status: 403 });

  const dc = createAdminClient();
  if (!dc) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const targetType = searchParams.get("target_type");
  // abc・0・負数をそのまま .limit() に渡さない（1〜200 に丸める。数でなければ既定の100）
  const requestedLimit = Number(searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 200) : 100;

  let query = dc.from("reports").select("*").order("created_at", { ascending: false }).limit(limit);

  if (status && status !== "all") {
    query = query.eq("status", status);
  }
  if (targetType && targetType !== "all") {
    query = query.eq("target_type", targetType);
  }

  const { data, error: dbError } = await query;
  if (dbError) {
    console.error("[admin/reports] fetch error:", dbError.message);
    return NextResponse.json({ error: "データ取得に失敗しました" }, { status: 500 });
  }

  return NextResponse.json({ reports: data as Report[] });
}

export async function PATCH(req: Request) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const { user, error } = await authorizeRequest();
  if (error || !user) return NextResponse.json({ error }, { status: 403 });

  const dc = createAdminClient();
  if (!dc) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const body = await req.json() as {
    id?: string;
    status?: ReportStatus;
    resolution_notes?: string;
  };

  const { id, status, resolution_notes } = body;
  if (!id || !status) return NextResponse.json({ error: "id と status は必須です" }, { status: 400 });

  const validStatuses: ReportStatus[] = ["open", "in_review", "resolved", "dismissed"];
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: "無効なステータスです" }, { status: 400 });
  }

  const updates: Record<string, unknown> = { status };
  if (status === "resolved" || status === "dismissed") {
    updates.resolved_by = user.id;
    updates.resolved_at = new Date().toISOString();
    if (resolution_notes) updates.resolution_notes = resolution_notes.slice(0, 500);
  } else {
    // 対応中・未対応に戻したら、対応済みの印を外す（残すと「対応済み」と食い違う）
    updates.resolved_by = null;
    updates.resolved_at = null;
  }

  const { error: dbError } = await dc.from("reports").update(updates).eq("id", id);
  if (dbError) {
    console.error("[admin/reports] update error:", dbError.message);
    return NextResponse.json({ error: "更新に失敗しました" }, { status: 500 });
  }

  // 監査ログ
  await logAdminAudit(
    dc,
    { id: user.id, email: user.email, role: getRole(user) },
    {
      action: "report_status_changed",
      targetType: "report",
      targetId: id,
      details: JSON.stringify({ status, resolution_notes: resolution_notes ?? null }),
    }
  );

  return NextResponse.json({ ok: true });
}
