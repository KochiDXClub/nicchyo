import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardAdminWrite, UUID_RE } from "@/lib/admin/shopApiGuard";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { stallPositionInput, type RecordStatus } from "@/lib/market/stallPosition";
import { readStallPositionSheet, recordStallPosition } from "@/lib/market/stallPosition.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = privateNoStoreHeaders();
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

const REFUSED: Record<Exclude<RecordStatus, "ok">, [message: string, status: number]> = {
  stale: ["ほかの人が先に直しています。読み直してから、もう一度保存してください", 409],
  missing: ["区画が見つかりません", 404],
  far: ["地図上の区画から 60m 以上離れています。区画を選び間違えていないか確かめてください", 422],
};

/** 市の区画と、実際の位置の記録（記録がある区画だけ）。市を省くと日曜市 */
export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const market = new URL(request.url).searchParams.get("market");
  if (market && !UUID_RE.test(market)) return fail("市の指定が正しくありません", 400);
  try {
    const sheet = await readStallPositionSheet(auth.adminClient as unknown as SupabaseClient, market);
    return sheet ? NextResponse.json(sheet, { headers }) : fail("市が見つかりません", 404);
  } catch {
    return fail("実際の位置を取得できませんでした", 503);
  }
}

/** 1 区画の実際の位置を、履歴に足す。2D の地図の位置（market_locations）は変えない */
export async function POST(request: Request) {
  const guard = await guardAdminWrite(request, { bucket: "admin-stall-positions", limit: 400, json: true });
  if ("error" in guard) return guard.error;
  const { ctx } = guard;
  const input = stallPositionInput.safeParse(guard.body);
  if (!input.success) return fail("位置の入力が正しくありません", 400);
  const { locationId, latitude, longitude, method, accuracyM } = input.data;
  const db = ctx.adminClient as unknown as SupabaseClient;

  try {
    const result = await recordStallPosition(db, ctx.user.id, input.data);
    if (result.status !== "ok") return fail(...REFUSED[result.status]);
    const { data: place } = await db.from("market_locations").select("store_number").eq("id", locationId).maybeSingle();
    await logAdminAudit(ctx.adminClient, { id: ctx.user.id, email: ctx.user.email, role: ctx.role }, {
      action: "stall_position_record",
      targetType: "market_location",
      targetId: locationId,
      targetName: place?.store_number ? String(place.store_number) : undefined,
      details: `${method === "pin" ? "地図の上で指した" : "現地で測った"}位置（誤差約${accuracyM}m: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}）`,
      ipAddress: ctx.ip,
    });
    return NextResponse.json({ ok: true, version: result.version }, { headers });
  } catch {
    return fail("実際の位置を保存できませんでした", 503);
  }
}
