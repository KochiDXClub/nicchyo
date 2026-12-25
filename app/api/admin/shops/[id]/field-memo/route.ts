import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { guardAdminShopWrite, UUID_RE } from "@/lib/admin/shopApiGuard";
import { isMissingTableError } from "@/lib/admin/fieldShopLocation";
import { FIELD_MEMO_MAX_LENGTH, parseFieldMemo } from "@/lib/admin/fieldMemo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 現場登録のメモを読む。記録が無い店舗は空文字。 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const { adminClient } = auth;

  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const { data, error } = await adminClient
    .from("field_shop_locations")
    .select("memo")
    .eq("vendor_id", id)
    .maybeSingle();
  if (error && !isMissingTableError(error)) {
    return NextResponse.json({ error: "メモを取得できませんでした" }, { status: 500 });
  }
  return NextResponse.json({ memo: (data?.memo as string | null | undefined) ?? "", maxLength: FIELD_MEMO_MAX_LENGTH });
}

/** 現場登録のメモを保存する。位置の記録（地図のデータ）は書き換えない。 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await guardAdminShopWrite(request, params, { bucket: "admin-shop-field-memo", limit: 120, json: true });
    if ("error" in guard) return guard.error;
    const { user, adminClient, id } = guard.ctx;

    const parsed = parseFieldMemo(guard.body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const { data: vendor } = await adminClient.from("vendors").select("id").eq("id", id).maybeSingle();
    if (!vendor) return NextResponse.json({ error: "店舗が見つかりません" }, { status: 404 });

    // メモだけを書く。位置・店番の列は触らないので、位置の記録が無い店舗でも行を作れる
    const { error } = await adminClient
      .from("field_shop_locations")
      .upsert(
        { vendor_id: id, memo: parsed.value, updated_by: user.id, updated_at: new Date().toISOString() },
        { onConflict: "vendor_id" },
      );
    if (error) return NextResponse.json({ error: "メモを保存できませんでした" }, { status: 500 });

    return NextResponse.json({ ok: true, memo: parsed.value ?? "" });
  } catch {
    return NextResponse.json({ error: "メモを保存できませんでした" }, { status: 500 });
  }
}
