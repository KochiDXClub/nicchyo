import { isAnalyticsCollectionEnabled } from "@/lib/analytics/collectionSettings.server";
import crypto from "crypto";
import { isSecretTokenPath, toTrackedPath } from "@/lib/analytics/secretPaths";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { todayJstString } from "@/lib/time/jstDate";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { getRole } from "@/lib/auth/permissions";

const VISITOR_COOKIE_NAME = "nicchyo_visitor_id";
// 通常のパス＋クエリは収まる長さ。超えるものは記録せず捨てる（DB 肥大の防止）
const MAX_PATH_LENGTH = 512;

function isValidVisitorKey(value: string) {
  return value.length >= 16 && value.length <= 128;
}

const ADMIN_ROLES = new Set(["admin", "super_admin"]);

async function countDailyVisitor(admin: NonNullable<ReturnType<typeof createAdminClient>>, visitDate: string, visitorKey: string) {
  const { error } = await admin.rpc("track_home_visit", {
    p_visit_date: visitDate,
    p_visitor_key: visitorKey,
  });
  if (error) console.warn("[page-visit] 日次訪問者数の記録に失敗しました:", error.message);
}

export async function POST(request: NextRequest) {
  const originCheck = requireSameOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  // 認証不要でだれでも叩ける書き込みAPI。同一オリジン要求でもボットや壊れた
  // クライアントの連打はありえるため、IPあたりで上限を設ける（Issue #352）
  const rateLimited = await enforceRateLimit(request, {
    bucket: "analytics-page-visit-post",
    limit: 30,
    windowMs: 5 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  if (!(await isAnalyticsCollectionEnabled("pageVisits"))) return NextResponse.json({ ok: true, skipped: true });

  const cookieStore = await cookies();
  const hasSessionCookie = cookieStore.getAll().some(({ name }) => name.startsWith("sb-"));

  let visitorKey = cookieStore.get(VISITOR_COOKIE_NAME)?.value ?? "";
  let shouldSetVisitorCookie = false;

  if (!isValidVisitorKey(visitorKey)) {
    visitorKey = crypto.randomUUID();
    shouldSetVisitorCookie = true;
  }

  const body = (await request.json().catch(() => null)) as {
    path?: string;
    durationSeconds?: number;
  } | null;

  // 自由入力のクエリ（?q=）は、古いクライアントから届いてもここで外す
  const path = typeof body?.path === "string" ? toTrackedPath(body.path.trim()) : "";
  const durationSeconds = Math.max(
    0,
    Math.min(86400, Math.round(typeof body?.durationSeconds === "number" ? body.durationSeconds : 0))
  );

  if (path.length > MAX_PATH_LENGTH || !path.startsWith("/") || path.startsWith("/api") || isSecretTokenPath(path) || durationSeconds <= 0) {
    const skippedResponse = NextResponse.json({ ok: true, skipped: true });
    if (shouldSetVisitorCookie) {
      skippedResponse.cookies.set(VISITOR_COOKIE_NAME, visitorKey, {
        httpOnly: false,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    return skippedResponse;
  }

  // proxy と同じく、セッション Cookie がない場合だけ認証クライアントの初期化を省く。
  const user = hasSessionCookie
    ? (await createClient(cookieStore).auth.getUser()).data.user
    : null;

  const visitDate = todayJstString();
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { error } = await admin.from("web_page_analytics").insert({
    visit_date: visitDate,
    visitor_key: visitorKey,
    path,
    duration_seconds: durationSeconds,
    // user_metadata は本人が書き換えられるので見ない（app_metadata だけを見る getRole）
    user_role: getRole(user),
  });

  // 「今週の訪問者」（web_visitor_stats）は来訪者全体のページ訪問から数える。
  // 管理者の閲覧は web_page_daily_summaries と同じく数えない。
  // track_home_visit は同じ日・同じ visitor を1回しか数えない（失敗しても記録は妨げない）
  if (!error && !ADMIN_ROLES.has(getRole(user) ?? "")) {
    await countDailyVisitor(admin, visitDate, visitorKey);
  }

  const response = NextResponse.json({ ok: !error }, { status: error ? 500 : 200 });
  if (shouldSetVisitorCookie) {
    response.cookies.set(VISITOR_COOKIE_NAME, visitorKey, {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}
