import { NextResponse } from "next/server";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { guardAdminShopWrite, type AdminShopWriteContext } from "@/lib/admin/shopApiGuard";
import { removeProductImageFiles } from "@/lib/admin/productImages";
import {
  PRODUCT_IMAGE_MAX_REQUEST_BYTES,
  ProductImageInputError,
  prepareProductImage,
  sharedWithOtherProduct,
  writeProductImage,
  type WrittenProductImage,
} from "@/lib/objectStorage/productImageWrite.server";
import { getR2 } from "@/lib/objectStorage/r2.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_NAME_LENGTH = 60;

/**
 * 運営が現地で撮った商品写真の保存。出店者本人の保存（askService.ts の saveProducts）と同じく、
 * products テーブルの「同じ名前の商品」の行に置く。出店者のアカウントと紐づく前の店舗でも、service_role で書ける。
 *
 * 店舗写真（../image）と同じ決まり:
 *   - 写真は公開バケットに置かれ、保存すると来訪者に出うる。写真の使用許可（photo_use_allowed）を記録していない店舗には保存しない
 *   - 形式は Content-Type ではなく中身から判定する
 * 加えて、ここでは受け取った写真を必ず WebP に変換して保存する（向きを直し、撮影場所などの付随情報は残さない）。
 * 保存済みの主な商品（vendors.main_products）の名前だけを受け付ける。未保存の商品名に行を作ると、掃除されない行が残る。
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await guardAdminShopWrite(request, params, { bucket: "admin-product-image", limit: 120 });
    if ("error" in guard) return guard.error;
    const { adminClient, id } = guard.ctx;

    // 本文を読む前に、大きすぎるものを断る
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > PRODUCT_IMAGE_MAX_REQUEST_BYTES) return NextResponse.json({ error: "写真が大きすぎます" }, { status: 413 });

    const { data: vendor } = await adminClient
      .from("vendors")
      .select("shop_name, photo_use_allowed, main_products")
      .eq("id", id)
      .maybeSingle();
    if (!vendor) return NextResponse.json({ error: "店舗が見つかりません" }, { status: 404 });
    if (!vendor.photo_use_allowed) {
      return NextResponse.json({ error: "写真の使用許可が記録されていません。先に許可を記録してください" }, { status: 403 });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "リクエストの形が正しくありません" }, { status: 400 });
    }
    const name = typeof form.get("name") === "string" ? (form.get("name") as string).trim() : "";
    const photo = form.get("photo");
    if (name === "" || name.length > MAX_NAME_LENGTH) {
      return NextResponse.json({ error: "商品名が正しくありません" }, { status: 400 });
    }
    if (!(photo instanceof Blob)) return NextResponse.json({ error: "写真が送られていません" }, { status: 400 });
    if (!(vendor.main_products ?? []).includes(name)) {
      return NextResponse.json({ error: "先に商品を保存してから、写真を登録してください" }, { status: 400 });
    }

    let webp: Uint8Array;
    try {
      webp = await prepareProductImage(photo);
    } catch (error) {
      if (error instanceof ProductImageInputError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }

    // 同じ名前の商品の行（看板商品など、出店者本人が作ったものを含む）に写真を置く。無ければ作る
    const { data: existing, error: findError } = await adminClient
      .from("products")
      .select("id, image_url")
      .eq("vendor_id", id)
      .eq("name", name)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (findError) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
    let productId = existing?.id;
    if (!productId) {
      const { data: created, error: insertError } = await adminClient
        .from("products")
        .insert({ vendor_id: id, name })
        .select("id")
        .single();
      if (insertError || !created) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
      productId = created.id;
    }

    // ほかの行が使っている写真は片付けない（出店者が看板商品の名前を変えて引き継いだとき）
    const { data: allRows, error: rowsError } = await adminClient
      .from("products")
      .select("id, image_url")
      .eq("vendor_id", id);
    if (rowsError) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
    const shared = sharedWithOtherProduct(allRows ?? [], id, productId, existing?.image_url);

    let written: WrittenProductImage;
    try {
      written = await writeProductImage(adminClient, getR2(), id, productId, webp, existing?.image_url);
    } catch {
      return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
    }
    const { error: updateError } = await adminClient
      .from("products")
      .update({ image_url: written.url, updated_at: new Date().toISOString() })
      .eq("id", productId)
      .eq("vendor_id", id);
    if (updateError) {
      await written.rollback();
      return NextResponse.json({ error: "写真の URL を保存できませんでした" }, { status: 500 });
    }
    if (!shared) await written.finalize();

    await logProductImageUpload(guard.ctx, vendor.shop_name, name);

    return NextResponse.json({ ok: true, name, url: written.url });
  } catch {
    return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
  }
}

function logProductImageUpload(ctx: AdminShopWriteContext, shopName: string | null, name: string) {
  return logAdminAudit(
    ctx.adminClient,
    { id: ctx.user.id, email: ctx.user.email, role: ctx.role },
    {
      action: "product_image_upload",
      targetType: "vendor",
      targetId: ctx.id,
      targetName: (shopName ?? ctx.id).slice(0, 500),
      details: `商品写真を代理でアップロード: ${name}`,
      ipAddress: ctx.ip,
    },
  );
}

/**
 * 商品の写真を外す。掲載の許可を取り下げた店舗でも外せるよう、許可の確認はしない。
 * 商品の行は残し（看板商品や、ほかの項目を持つ行を消さないため）、URL を空にして写真ファイルを消す。
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await guardAdminShopWrite(request, params, { bucket: "admin-product-image", limit: 120, json: true });
    if ("error" in guard) return guard.error;
    const { user, role, adminClient, ip, id } = guard.ctx;

    const rawName = (guard.body as { name?: unknown } | null)?.name;
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (name === "" || name.length > MAX_NAME_LENGTH) {
      return NextResponse.json({ error: "商品名が正しくありません" }, { status: 400 });
    }

    const { data: vendor } = await adminClient.from("vendors").select("shop_name").eq("id", id).maybeSingle();
    if (!vendor) return NextResponse.json({ error: "店舗が見つかりません" }, { status: 404 });

    // 同じ名前の行が複数あることがある（名前の一意制約は無い）。写真のある行を全部外す
    const { data: found, error: findError } = await adminClient
      .from("products")
      .select("id, image_url")
      .eq("vendor_id", id)
      .eq("name", name);
    if (findError) return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500 });
    const withPhoto = (found ?? []).filter((row) => row.image_url);
    // 写真が無い（行が無い）なら、すでに外れている
    if (withPhoto.length === 0) return NextResponse.json({ ok: true, name });

    const r2 = getR2();
    let cleaned = true;
    for (const product of withPhoto) {
      const { error: updateError } = await adminClient
        .from("products")
        .update({ image_url: null, updated_at: new Date().toISOString() })
        .eq("id", product.id)
        .eq("vendor_id", id);
      if (updateError) return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500 });
      if (!(await removeProductImageFiles(adminClient, id, product.id, { imageUrl: product.image_url, r2 }))) cleaned = false;
    }

    await logAdminAudit(
      adminClient,
      { id: user.id, email: user.email, role },
      {
        action: "product_image_delete",
        targetType: "vendor",
        targetId: id,
        targetName: (vendor.shop_name ?? id).slice(0, 500),
        details: `商品写真を代理で削除: ${name}`,
        ipAddress: ip,
      },
    );

    // 写真ファイルを消し切れなかったときは、画面から外れていても公開 URL が残りうるので知らせる
    return NextResponse.json({ ok: true, name, ...(cleaned ? {} : { cleanup: "partial" }) });
  } catch {
    return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500 });
  }
}
