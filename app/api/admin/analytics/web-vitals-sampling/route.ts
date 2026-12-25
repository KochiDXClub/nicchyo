import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { rateFromPercent, WEB_VITALS_SAMPLING_SETTINGS_KEY } from "@/lib/observability/webVitalsSampling";
import {
  readStoredWebVitalsSampleRate,
  revalidateWebVitalsSampling,
} from "@/lib/observability/webVitalsSampling.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: 保存されている割合（パーセント）。PUT: { percent: 0〜100 } を保存する */
export async function GET() {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  try {
    const percent = Math.round((await readStoredWebVitalsSampleRate()) * 100);
    return NextResponse.json({ percent }, { headers: privateNoStoreHeaders() });
  } catch {
    return NextResponse.json({ error: "設定を読み込めませんでした" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return origin.response;
  const rateLimited = await enforceRateLimit(request, {
    bucket: "web-vitals-sampling-settings",
    limit: 20,
    windowMs: 600000,
  });
  if (rateLimited) return rateLimited;
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;

  const body = await request.json().catch(() => null);
  const rate = body && typeof body === "object" ? rateFromPercent((body as { percent?: unknown }).percent) : null;
  if (rate === null) return NextResponse.json({ error: "割合が不正です（0〜100）" }, { status: 400 });

  const value = { rate };
  const { error } = await auth.adminClient
    .from("system_settings")
    .upsert(
      { key: WEB_VITALS_SAMPLING_SETTINGS_KEY, value, updated_by: auth.user.id, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) return NextResponse.json({ error: "設定を保存できませんでした" }, { status: 500 });
  revalidateWebVitalsSampling();
  await logAdminAudit(
    auth.adminClient,
    { id: auth.user.id, email: auth.user.email, role: auth.role },
    { action: "analytics_collection_updated", targetType: "analytics_settings", details: JSON.stringify({ webVitalsSampling: value }) },
  );
  return NextResponse.json({ percent: Math.round(rate * 100) }, { headers: privateNoStoreHeaders() });
}
