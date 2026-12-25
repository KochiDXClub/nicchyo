import { NextRequest, NextResponse } from "next/server";
import { runSyncJob } from "@/lib/admin/runSyncJob";
import { createAdminServiceClient } from "@/lib/auth/requireAdminApi";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { sweepOrphanMedia } from "@/lib/objectStorage/sweep.server";
import { hasCronSecret } from "@/lib/security/cronAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// 週1の定期実行用（Vercel Cron は GET を送る）。CRON_SECRET が合うときだけ動く。同時に2つ動いても、同じファイルを2回消すだけで害はない。
// 人が確かめるときは ?dryRun=1 を付ける（件数と、参照の無いファイルの例だけを返し、何も消さない）
export async function GET(req: NextRequest) {
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = [...req.nextUrl.searchParams];
  const dryRun = params.length === 1 && params[0][0] === "dryRun" && params[0][1] === "1";
  // 書き間違い（?dryrun=1 など）で本当に消してしまわないよう、知らない指定は断る
  if (params.length > 0 && !dryRun) {
    return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  }
  return runSyncJob("media-sweep", dryRun ? "manual" : "scheduled", maxDuration, async (context) => {
    const r2 = getR2();
    if (!r2) {
      context.phase = "skipped";
      return NextResponse.json({ ok: true, skipped: "r2_not_configured" });
    }
    context.phase = "work";
    const result = await sweepOrphanMedia(createAdminServiceClient(), r2, { signal: context.signal, dryRun });
    context.processed = result.deleted;
    context.failed = result.failed;
    context.phase = "finish";
    return NextResponse.json({ ok: true, dryRun, ...result });
  });
}
