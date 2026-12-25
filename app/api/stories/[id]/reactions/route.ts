import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { isValidContentId } from "./_helpers";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// どの投稿にハートしたかは端末だけが覚え、サーバーは投稿ごと・日ごとの件数だけを持つ（#1069 判断 G）。
// 来訪者の ID は受け取らない。二重のハート・他人の投稿のハートを減らすことは、回数制限で抑える。
// content_reaction_daily と関数は生成済み Database 型に未登録のため型は付けない。

/** ハートの数。読めなければ null（0 件と取り違えて返さない） */
async function readReactionCount(supabase: SupabaseClient, contentId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc("get_reaction_counts", { content_ids: [contentId] });
  if (error) {
    console.error("[stories/reactions] read failed:", error.message);
    return null;
  }
  const row = ((data ?? []) as Array<{ cnt: number | string }>)[0];
  return row ? Number(row.cnt) : 0;
}

export async function GET(req: Request, { params }: Params) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(req, {
    bucket: "story-reactions-read",
    limit: 120,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const { id } = await params;
  if (!isValidContentId(id)) {
    return NextResponse.json({ error: "不正な id です" }, { status: 400 });
  }

  const supabase = createAdminClient() as unknown as SupabaseClient | null;
  if (!supabase) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  const count = await readReactionCount(supabase, id);
  if (count === null) return NextResponse.json({ error: "リアクションを読み込めませんでした" }, { status: 500 });
  return NextResponse.json({ count });
}

export async function POST(req: Request, { params }: Params) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(req, {
    bucket: "story-reactions",
    limit: 60,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const { id } = await params;
  if (!isValidContentId(id)) {
    return NextResponse.json({ error: "不正な id です" }, { status: 400 });
  }
  const body = (await req.json().catch(() => ({}))) as { reacted?: unknown };
  if (typeof body.reacted !== "boolean") {
    return NextResponse.json({ error: "reacted が必要です" }, { status: 400 });
  }

  // ID が無いので、外す操作は誰の投稿のハートでも減らせる。押すより厳しく回数を絞る
  if (!body.reacted) {
    const unlikeLimited = await enforceRateLimit(req, {
      bucket: "story-reactions-unlike",
      limit: 10,
      windowMs: 10 * 60 * 1000,
    });
    if (unlikeLimited) return unlikeLimited;
  }

  const supabase = createAdminClient() as unknown as SupabaseClient | null;
  if (!supabase) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  // 戻り値は投稿の新しい合計（0 未満にはならない）。公開中でない投稿に足そうとすると P0002
  const { data, error } = await supabase.rpc("adjust_content_reaction", {
    p_content_id: id,
    p_delta: body.reacted ? 1 : -1,
  });
  if (error?.code === "P0002") {
    return NextResponse.json({ error: "投稿が見つかりません" }, { status: 404 });
  }
  if (error) {
    console.error("[stories/reactions] update failed:", error.message);
    return NextResponse.json({ error: "リアクションの更新に失敗しました" }, { status: 500 });
  }
  return NextResponse.json({ count: Number(data) });
}
