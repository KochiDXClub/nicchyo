import { addDaysToDateString, todayJstString } from "@/lib/time/jstDate";
import type { createTypedAdminClient } from "@/lib/supabase/adminClient";
import type { AttendanceOccurrence } from "./attendance";

type Db = NonNullable<ReturnType<typeof createTypedAdminClient>>;

/** 公開カレンダーと同じ開催回。中止を飛ばして表示対象の日付を進めない。 */
export async function nextAttendanceOccurrences(db: Db, now: Date, days: number) {
  const today = todayJstString(now);
  const { data, error } = await db.rpc("story_market_occurrences", {
    p_from: today,
    p_to: addDaysToDateString(today, days),
  });
  if (error) throw error;
  const result = new Map<string, AttendanceOccurrence>();
  for (const row of data) {
    const existing = result.get(row.market_id);
    if (existing && existing.date <= row.market_date) continue;
    result.set(row.market_id, {
      marketId: row.market_id, marketSlug: row.market_slug, marketName: row.market_name,
      date: row.market_date, marketStatus: row.status,
    });
  }
  return result;
}
