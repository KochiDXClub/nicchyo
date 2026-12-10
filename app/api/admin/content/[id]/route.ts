import { NextResponse } from "next/server";
import { authorizeContentAdmin } from "../_auth";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { isPatchableStatus } from "../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 一時的な非表示（hidden）⇔再表示（active）の切り替え。
// 完全削除（DELETE）とは別の軽量モデレーション手段として提供する。
// deleted への遷移はここでは扱わない（誤操作防止のため DELETE 経由に限定）。
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(req, {
    bucket: "admin-content-id-patch",
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const { id } = await params;
  const authorized = await authorizeContentAdmin();
  if (!authorized.ok) return authorized.response;
  const { dc } = authorized;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const status = (body as { status?: unknown } | null)?.status;
  if (!isPatchableStatus(status)) {
    return NextResponse.json({ error: "status must be 'active' or 'hidden'" }, { status: 400 });
  }

  const { data, error } = await dc
    .from("vendor_contents")
    .update({ status })
    .eq("id", id)
    .select("id, status")
    // 存在しない id は 0 件。.single() だと 0 件がエラー（PGRST116）になり、下の 404 に届かず 500 になる
    .maybeSingle();

  if (error) {
    console.error("[admin/content] patch failed:", error.message);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true, status: data.status });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(req, {
    bucket: "admin-content-id-delete",
    limit: 20,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const { id } = await params;
  const authorized = await authorizeContentAdmin();
  if (!authorized.ok) return authorized.response;
  const { dc } = authorized;
  const { data, error } = await dc.from("vendor_contents").delete().eq("id", id).select("id");

  if (error) {
    console.error("[admin/content] delete failed:", error.message);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
  // 存在しない id は 0 件。成功と返さない（PATCH と同じ扱い）
  if (!data || data.length === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
