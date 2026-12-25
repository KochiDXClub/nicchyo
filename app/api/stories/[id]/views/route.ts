import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { isShopMember } from "@/lib/vendor/shopMembership";
import { isValidContentId } from "../reactions/_helpers";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/stories/[id]/views
 *
 * 近況を「見た」と記録する（日ごと・投稿ごとの件数に +1）。来訪者の ID は受け取らない（#1069 判断 G）。
 * 同じ端末で 1 投稿 1 回にするのはクライアント（lib/story/views.ts）で、水増しは下の回数制限で抑える。
 * 出店者が自分の近況を開いたときは数えない（見られた数が自分で増えないように）。
 * 数を読むのは出店者本人だけ（GET /api/vendor/posts/stats）。
 */
export async function POST(req: Request, { params }: Params) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  // 近況を次々に送って見るので、ハートより広めにとる
  const rateLimited = await enforceRateLimit(req, {
    bucket: "story-views",
    limit: 300,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const { id } = await params;
  if (!isValidContentId(id)) {
    return NextResponse.json({ error: "不正な id です" }, { status: 400 });
  }
  // 同じ IP から1つの近況を何度も数えさせない（端末の覚えは消せるため）
  const perPostLimited = await enforceRateLimit(req, {
    bucket: "story-views-per-post",
    limit: 10,
    windowMs: 10 * 60 * 1000,
    keySuffix: id,
  });
  if (perPostLimited) return perPostLimited;

  // increment_content_view は生成済み Database 型に未登録のため型は付けない
  const supabase = createAdminClient() as unknown as SupabaseClient | null;
  if (!supabase) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  // 公開中の近況だけを数える（期限切れ・非表示の投稿には記録しない）
  const { data: content } = await supabase
    .from("vendor_contents")
    .select("vendor_id")
    .eq("id", id)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  // 数えたかどうかは応答から分からないようにする（いつも同じ形で返す）
  if (!content) return NextResponse.json({ ok: true });

  const cookieStore = await cookies();
  const {
    data: { user },
  } = await createServerClient(cookieStore).auth.getUser();
  // 店舗のメンバー（代表者・招待されたメンバー）が自分の店舗の近況を開いた分は数えない。user.id は店舗の ID とは別物
  if (user && (await isShopMember(supabase as unknown as SupabaseClient, user.id, content.vendor_id as string))) {
    return NextResponse.json({ ok: true });
  }

  const { error } = await supabase.rpc("increment_content_view", { p_content_id: id });
  if (error) {
    console.error("[stories/views] increment failed:", error.message);
    return NextResponse.json({ error: "記録できませんでした" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
