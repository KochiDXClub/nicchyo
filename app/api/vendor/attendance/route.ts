import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchPublicShopData } from "@/app/(public)/map/services/shopCache";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { isAttendanceWindow, isOpenAttendanceMarket, resolveAttendance } from "@/lib/market/attendance";
import { nextAttendanceOccurrences } from "@/lib/market/attendance.server";
import { isMarketDate } from "@/lib/market-schedule/calendar";
import { readPublicMarkets } from "@/lib/market/publicMarkets.server";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { requireVendorContext } from "@/lib/vendor/shopContext.server";
import { todayJstString } from "@/lib/time/jstDate";

const headers = privateNoStoreHeaders();
const permission = { permission: "store_edit" } as const;
const payload = z.object({ marketId: z.string().uuid(), date: z.string().refine(isMarketDate), willAttend: z.boolean() });
type Db = NonNullable<ReturnType<typeof createTypedAdminClient>>;

function unavailable() {
  return NextResponse.json({ error: "出店確認を処理できませんでした。もう一度お試しください。" }, { status: 503, headers });
}

async function readOptions(db: Db, vendorId: string, now: Date) {
  const occurrences = [...(await nextAttendanceOccurrences(db, now, 1)).values()];
  if (occurrences.length === 0) return [];
  const occurrenceDates = new Map(occurrences.map(({ marketId, date }) => [marketId, date]));
  const [markets, vendor, confirmations] = await Promise.all([
    readPublicMarkets(db),
    db.from("vendors").select("closed_dates").eq("id", vendorId).single(),
    db.from("vendor_market_attendance").select("market_id,market_date,will_attend").eq("vendor_id", vendorId)
      .in("market_id", [...occurrenceDates.keys()]).gte("market_date", todayJstString(now)).lte("market_date", occurrences.map((row) => row.date).sort().at(-1)!),
  ]);
  if (vendor.error || confirmations.error) throw new Error("Could not read vendor attendance");
  const selection = markets.filter(({ id }) => occurrenceDates.has(id));
  // 現在の公開配置で市と店舗が結びついている場合だけ案内する。旧配置は日曜市のみ。
  const { shops } = await fetchPublicShopData("ja", Promise.resolve({ markets: selection, occurrenceDates }));
  const own = shops.find((shop) => shop.vendorId === vendorId);
  const placementDates = new Map(own?.otherMarketLocations?.map((place) => [place.marketId, place.assignmentMarketDate]));
  if (own?.marketId) placementDates.set(own.marketId, own.assignmentMarketDate);

  return occurrences.flatMap((occurrence) => {
    if (!placementDates.has(occurrence.marketId)) return [];
    // 日曜市の従来配置は常設ピン。曜日外の特別開催は当日の配置がある場合に限定。
    const market = selection.find(({ id }) => id === occurrence.marketId);
    const placedOnDate = placementDates.get(occurrence.marketId) === occurrence.date;
    const weeklySunday = market?.slug === "nichiyo" && new Date(occurrence.date + "T00:00:00Z").getUTCDay() === market.weekday;
    if (!placedOnDate && !weeklySunday) return [];
    const row = confirmations.data.find((item) => item.market_id === occurrence.marketId && item.market_date === occurrence.date);
    const response = row?.will_attend ?? null;
    const { status: independentStatus, marketClosed } = resolveAttendance(occurrence, vendor.data.closed_dates ?? [], null);
    return [{ ...occurrence, response, canAttend: independentStatus !== "closed", marketClosed }];
  });
}

export async function GET() {
  const auth = await requireVendorContext(permission);
  if (!auth.ok) return auth.response;
  const db = createTypedAdminClient();
  if (!db) return unavailable();
  try {
    return NextResponse.json({ options: await readOptions(db, auth.vendorId, new Date()) }, { headers });
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request) {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return origin.response;
  const auth = await requireVendorContext(permission);
  if (!auth.ok) return auth.response;
  const limited = await enforceRateLimit(request, {
    bucket: "vendor-attendance", limit: 20, windowMs: 10 * 60_000, identity: auth.user.id,
  });
  if (limited) return limited;
  const parsed = payload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "開催回を確認してください。" }, { status: 400, headers });
  const { marketId, date, willAttend } = parsed.data;
  const now = new Date();
  const invalid = () => NextResponse.json({ error: "この開催回は確認できません。休み登録と開催状況を確認してください。" }, { status: 409, headers });
  if (!isAttendanceWindow(date, now)) return invalid();
  const db = createTypedAdminClient();
  if (!db) return unavailable();

  try {
    const option = (await readOptions(db, auth.vendorId, now)).find((item) => item.marketId === marketId && item.date === date);
    if (!option || !isOpenAttendanceMarket(option.marketStatus) || (willAttend && !option.canAttend)) return invalid();

    // 代表者の回答は同じ開催回の一行に保持し、既存の休みや配置を書き換えない。
    const confirmedAt = new Date();
    if (!isAttendanceWindow(date, confirmedAt)) return invalid();
    const { error } = await db.from("vendor_market_attendance").upsert(
      { vendor_id: auth.vendorId, market_id: marketId, market_date: date, will_attend: willAttend, confirmed_at: confirmedAt.toISOString() },
      { onConflict: "vendor_id,market_id,market_date" },
    );
    if (error) return unavailable();
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return unavailable();
  }
}
