import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { publicAssignmentsForDate } from "@/lib/market-schedule/publicAssignments";
import { readPublicSchedulesByMarket } from "@/lib/market-schedule/read.server";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { storyOccurrenceKey } from "@/lib/story/occurrences";
import { requireVendorContext } from "@/lib/vendor/shopContext.server";

export async function GET() {
  const auth = await requireVendorContext({ permission: "post" });
  if (!auth.ok) return auth.response;
  const headers = privateNoStoreHeaders();
  const unavailable = () => NextResponse.json({ error: "開催回を取得できませんでした" }, { status: 503, headers });
  const db = createTypedAdminClient();
  if (!db) return unavailable();

  try {
    const { occurrences } = await loadStoryOccurrences({ futureOnly: true });
    const options = occurrences.filter(({ status }) => status === "open" || status === "special");
    const first = options[0];
    const last = options.at(-1);
    if (!first || !last) return NextResponse.json({ occurrences: [], defaultKey: null }, { headers });
    const [schedules, marketResult, vendorResult, assignments] = await Promise.all([
      readPublicSchedulesByMarket(db),
      db.from("markets").select("id,weekday").eq("is_public", true),
      db.from("vendors").select("closed_dates").eq("id", auth.vendorId).single(),
      db.from("location_assignments").select("vendor_id,location_id,market_date").eq("vendor_id", auth.vendorId)
        .gte("market_date", first.date).lte("market_date", last.date),
    ]);
    if (marketResult.error || vendorResult.error || assignments.error) return unavailable();
    const byMarket = new Map(schedules.map((market) => [market.id, market.schedule]));
    const weekdays = new Map(marketResult.data.map(({ id, weekday }) => [id, weekday]));
    const daysOff = new Set(vendorResult.data.closed_dates ?? []);
    const own = new Set([auth.vendorId]);

    const preferred = options.find((option) => {
      if (option.marketSlug === "nichiyo" && daysOff.has(option.date)) return false;
      const schedule = byMarket.get(option.marketId);
      const weekday = weekdays.get(option.marketId);
      if (!schedule || weekday == null) return false;
      const places = new Set(schedule.places.map(({ id }) => id));
      const legacy = assignments.data.filter(({ location_id, market_date }) =>
        market_date === option.date && location_id && places.has(location_id));
      // 曜日外の特別開催だと分かるように、その日の開催状況を添える（無いと曜日の検査で例外になる）
      const daySchedule = { ...schedule, marketDays: [{ market_date: option.date, status: option.status }] };
      return publicAssignmentsForDate(daySchedule, option.date, legacy.length === 1 ? legacy : [], own, weekday).length === 1;
    });

    return NextResponse.json({
      occurrences: options,
      defaultKey: preferred ? storyOccurrenceKey(preferred.marketId, preferred.date) : null,
    }, { headers });
  } catch {
    return unavailable();
  }
}
