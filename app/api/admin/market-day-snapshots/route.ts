import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { runSyncJob } from "@/lib/admin/runSyncJob";
import { createAdminServiceClient } from "@/lib/auth/requireAdminApi";
import { saveDaySnapshots } from "@/lib/market/daySnapshot.server";
import { isDateString } from "@/lib/market/weather";
import { hasCronSecret } from "@/lib/security/cronAuth";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { addDaysToDateString, jstMinutesOfDay, todayJstString } from "@/lib/time/jstDate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** 取りこぼした開催日を拾い直す日数。古い日ほど今の値とずれるので、これより前は写さない */
const LOOKBACK_DAYS = 7;
/** 市が終わったとみなす時刻（JST）。これより前は、当日の写しを取らない */
const CLOSED_AFTER_MINUTES = 18 * 60;

/**
 * 開催日の出店（店・位置・商品）の写しを保存する。CRON_SECRET が合うときだけ動く（Vercel Cron は GET を送る）。
 * - 引数なし: 7日前から今日（18時より前は昨日）までの開催日で、まだ写しの無い日を保存する（毎日19時台の定期実行）
 * - ?recapture=YYYY-MM-DD: 同じ範囲の1日を取り直し、新しい版として足す（前の版は残る）
 */
export async function GET(req: NextRequest) {
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayJstString();
  const first = addDaysToDateString(today, -LOOKBACK_DAYS);
  const last = jstMinutesOfDay() >= CLOSED_AFTER_MINUTES ? today : addDaysToDateString(today, -1);
  const recapture = req.nextUrl.searchParams.get("recapture");
  if (recapture !== null && (!isDateString(recapture) || recapture < first || recapture > last)) {
    return NextResponse.json({ error: `recapture は ${first} から ${last} までの日付にしてください` }, { status: 400 });
  }
  const from = recapture ?? first;
  const to = recapture ?? last;

  return runSyncJob("market-day-snapshots", recapture === null ? "scheduled" : "manual", maxDuration, async (context) => {
    context.phase = "work";
    const anon = createAnonClient();
    if (!anon) throw new Error("Supabase anon env vars are missing.");
    const result = await saveDaySnapshots({
      db: createAdminServiceClient() as unknown as SupabaseClient,
      anon: anon as unknown as SupabaseClient,
      from, to, recapture: recapture !== null, signal: context.signal,
    });
    context.processed = result.saved;
    context.failed = result.failed;
    context.phase = "finish";
    return NextResponse.json({ ok: result.failed === 0, from, to, ...result }, { status: result.failed > 0 && result.saved === 0 ? 502 : 200 });
  });
}
