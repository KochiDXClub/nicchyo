import { NextResponse } from "next/server";
import { z } from "zod";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { isAttendanceWindow, resolveAttendance } from "@/lib/market/attendance";
import { nextAttendanceOccurrences } from "@/lib/market/attendance.server";
import { isPathVisibleToCurrentUser } from "@/lib/pageVisibility/server";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { createAnonClient } from "@/lib/supabase/anonClient";

const ids = z.object({ vendorId: z.string().uuid(), marketId: z.string().uuid() });
const headers = privateNoStoreHeaders();
const notFound = () => NextResponse.json({ attendance: null }, { status: 404, headers });
const unavailable = () => NextResponse.json({ attendance: null }, { status: 503, headers });

export async function GET(request: Request) {
  if (!(await isPathVisibleToCurrentUser("/map"))) return notFound();
  const query = new URL(request.url).searchParams;
  const parsed = ids.safeParse({ vendorId: query.get("vendorId"), marketId: query.get("marketId") });
  if (!parsed.success) return notFound();
  const { vendorId, marketId } = parsed.data;
  const db = createTypedAdminClient();
  const anon = createAnonClient();
  if (!db || !anon) return unavailable();
  const now = new Date();

  try {
    // 閲覧者のログイン状態によって公開範囲を広げない。
    const [vendor, markets] = await Promise.all([
      anon.from("vendors").select("closed_dates").eq("id", vendorId).maybeSingle(),
      nextAttendanceOccurrences(db, now, 7),
    ]);
    if (vendor.error) return unavailable();
    const occurrence = markets.get(marketId);
    if (!vendor.data || !occurrence) return notFound();
    const closedDates = vendor.data.closed_dates ?? [];
    const initial = resolveAttendance(occurrence, closedDates, null);
    // 確認期間前・中止・休みは、確認テーブルを読まない。
    if (initial.status === "closed" || !isAttendanceWindow(occurrence.date, now)) {
      return NextResponse.json({ attendance: initial }, { headers });
    }
    const confirmation = await db.from("vendor_market_attendance").select("will_attend")
      .eq("vendor_id", vendorId).eq("market_id", marketId).eq("market_date", occurrence.date).maybeSingle();
    if (confirmation.error) return unavailable();
    return NextResponse.json({ attendance: resolveAttendance(occurrence, closedDates, confirmation.data?.will_attend ?? null) }, { headers });
  } catch {
    return unavailable();
  }
}
