import { NextRequest, NextResponse } from "next/server";
import { runSyncJob } from "@/lib/admin/runSyncJob";
import { createAdminServiceClient } from "@/lib/auth/requireAdminApi";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { sweepOrphanMedia } from "@/lib/objectStorage/sweep.server";
import { hasCronSecret } from "@/lib/security/cronAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// 週1の定期実行用（Vercel Cron は GET を送る）。CRON_SECRET が合うときだけ動く。同時に2つ動いても、同じファイルを2回消すだけで害はない
export async function GET(req: NextRequest) {
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return runSyncJob("media-sweep", "scheduled", maxDuration, async (context) => {
    const r2 = getR2();
    if (!r2) {
      context.phase = "skipped";
      return NextResponse.json({ ok: true, skipped: "r2_not_configured" });
    }
    context.phase = "work";
    const result = await sweepOrphanMedia(createAdminServiceClient(), r2, { signal: context.signal });
    context.processed = result.deleted;
    context.failed = result.failed;
    context.phase = "finish";
    return NextResponse.json({ ok: true, ...result });
  });
}
