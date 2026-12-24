import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import {
  parseContentIdsParam,
  REACTION_COUNTS_MAX_IDS,
} from "@/lib/story/reactionCounts";

export const dynamic = "force-dynamic";

/**
 * GET /api/reactions/counts?ids=<uuid,uuid,...>
 *
 * 複数の投稿（vendor_contents）のハート数を一括取得する。
 * マップのショップバナー・出店者の投稿履歴・ストーリー一覧で共用する。
 * どの投稿にハートしたかは端末だけが覚えている（#1069 判断 G）ので、ここでは数だけを返す。
 * 書き込みは stories/[id]/reactions の POST のみ。
 */
export async function GET(req: Request) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(req, {
    bucket: "reaction-counts",
    limit: 120,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const url = new URL(req.url);
  const ids = parseContentIdsParam(url.searchParams.get("ids"));
  if (ids.length === 0) {
    return NextResponse.json({ error: "ids が必要です" }, { status: 400 });
  }
  if (ids.length > REACTION_COUNTS_MAX_IDS) {
    return NextResponse.json(
      { error: `ids は最大${REACTION_COUNTS_MAX_IDS}件までです` },
      { status: 400 }
    );
  }

  // 件数は DB 側で集計する（get_reaction_counts は service_role だけが呼べる）。
  // 関数は生成済み Database 型に未登録のため型は付けない。
  const supabase = createAdminClient() as unknown as SupabaseClient | null;
  if (!supabase) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  const { data: countRows, error: countError } = await supabase.rpc("get_reaction_counts", {
    content_ids: ids,
  });
  if (countError) {
    return NextResponse.json(
      { error: "リアクションの取得に失敗しました" },
      { status: 500 }
    );
  }

  const counts: Record<string, number> = {};
  for (const row of (countRows ?? []) as Array<{
    vendor_content_id: string;
    cnt: number | string;
  }>) {
    counts[row.vendor_content_id] = Number(row.cnt);
  }

  return NextResponse.json({ counts });
}
