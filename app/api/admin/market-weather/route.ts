import { NextRequest, NextResponse } from "next/server";
import { runSyncJob } from "@/lib/admin/runSyncJob";
import { createAdminServiceClient } from "@/lib/auth/requireAdminApi";
import { hasCronSecret } from "@/lib/security/cronAuth";
import { addDaysToDateString, todayJstString } from "@/lib/time/jstDate";
import { MAX_RANGE_DAYS, daysBetween, isDateString } from "@/lib/market/weather";
import { syncMarketWeather } from "@/lib/market/weather.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** 定期実行で見直す日数。Cron が数日止まっても、この範囲なら取りこぼした開催日を拾い直せる */
const LOOKBACK_DAYS = 7;

/**
 * 開催日の天気を保存する。CRON_SECRET が合うときだけ動く（Vercel Cron は GET を送る）。
 * - 引数なし: 昨日までの7日間の開催日で、まだ天気が無い日を埋める（毎朝の定期実行）
 * - ?from=YYYY-MM-DD&to=YYYY-MM-DD: 過去の開催日をさかのぼって埋める（手で1回ずつ。366日まで、今日より前だけ）
 * どちらも、すでに保存済みの日は取り直さない。
 */
export async function GET(req: NextRequest) {
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayJstString();
  const yesterday = addDaysToDateString(today, -1);
  const params = req.nextUrl.searchParams;
  const hasRange = params.has("from") || params.has("to");
  const from = hasRange ? params.get("from") : addDaysToDateString(today, -LOOKBACK_DAYS);
  const to = hasRange ? params.get("to") : yesterday;
  if (!isDateString(from) || !isDateString(to) || from > to || to > yesterday || daysBetween(from, to) > MAX_RANGE_DAYS) {
    return NextResponse.json(
      { error: `from・to は YYYY-MM-DD で、昨日までの ${MAX_RANGE_DAYS} 日以内にしてください` },
      { status: 400 },
    );
  }

  return runSyncJob("market-weather", hasRange ? "manual" : "scheduled", maxDuration, async (context) => {
    context.phase = "work";
    const result = await syncMarketWeather({ db: createAdminServiceClient(), from, to, today, signal: context.signal });
    context.processed = result.saved;
    context.failed = result.failed;
    context.phase = "finish";
    return NextResponse.json({ ok: true, from, to, ...result }, { status: result.failed > 0 && result.saved === 0 ? 502 : 200 });
  });
}
