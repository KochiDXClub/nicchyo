import { NextResponse } from "next/server";
import { removeProductImageFiles } from "@/lib/admin/productImages";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { readImageForm } from "@/lib/http/imageForm";
import {
  PRODUCT_IMAGE_MAX_REQUEST_BYTES,
  ProductImageInputError,
  pointsToProductFile,
  prepareProductImage,
  sharedWithOtherProduct,
  writeProductImage,
  type WrittenProductImage,
} from "@/lib/objectStorage/productImageWrite.server";
import { PRUNE_GRACE_MS } from "@/lib/objectStorage/prune";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { guardVendorImageWrite } from "@/lib/vendor/imageWriteGuard.server";
import type { VendorContext } from "@/lib/vendor/shopContext.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = privateNoStoreHeaders();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 出店者本人の商品写真の保存と、外した写真の片付け。
 *
 * 写真はサーバーで確かめて WebP にし、R2 が使えるときは R2、使えなければ Supabase Storage に置く
 * （置き方は運営の代理アップロードと同じ。lib/objectStorage/productImageWrite.server.ts）。
 * 置くのは service_role（R2 にはブラウザから書けないため）。商品の行の URL は本人の権限（RLS）で保存する。
 * 商品の行を作る・消す・URL を空にするのは、これまでどおり画面側（askService.ts）が本人の権限で行う。
 *
 *   POST vendorId + productId + photo … 商品の行に写真を置く
 *   DELETE { vendorId, productId }    … 外した（行を消した・URL を空にした）商品の写真ファイルを消す
 *
 * どれも、本文の vendorId がログイン中の店舗と同じときだけ受け付ける（別の店舗の画面を開いたままの保存を断る）。
 */

/** 主な商品をまとめて保存すると、商品の数だけ呼ばれる */
const authorize = (request: Request) =>
  guardVendorImageWrite(request, { bucket: "vendor-product-image", limit: 120, windowMs: 10 * 60_000 });

function otherShop() {
  return NextResponse.json({ error: "この店舗の写真は変更できません" }, { status: 403, headers });
}

type ProductRow = { id: string; image_url: string | null };

/** 本人の権限で、店舗の商品の行（id と写真の URL）を読む */
async function readProducts(auth: VendorContext): Promise<ProductRow[] | null> {
  const { data, error } = await auth.supabase.from("products").select("id, image_url").eq("vendor_id", auth.vendorId);
  return error ? null : ((data ?? []) as ProductRow[]);
}

export async function POST(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { auth } = guarded;
    const read = await readImageForm(request, PRODUCT_IMAGE_MAX_REQUEST_BYTES);
    if (!read.ok) return read.response;
    const { form } = read;
    if (form.get("vendorId") !== auth.vendorId) return otherShop();
    const productId = form.get("productId");
    const photo = form.get("photo");
    if (typeof productId !== "string" || !UUID.test(productId)) {
      return NextResponse.json({ error: "商品が正しくありません" }, { status: 400, headers });
    }
    if (!(photo instanceof Blob)) return NextResponse.json({ error: "写真が送られていません" }, { status: 400, headers });

    const rows = await readProducts(auth);
    if (!rows) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
    const product = rows.find((row) => row.id === productId);
    if (!product) return NextResponse.json({ error: "商品が見つかりません" }, { status: 404, headers });

    let webp: Uint8Array;
    try {
      webp = await prepareProductImage(photo);
    } catch (error) {
      if (error instanceof ProductImageInputError) {
        return NextResponse.json({ error: error.message }, { status: error.status, headers });
      }
      throw error;
    }
    const db = createAdminClient();
    if (!db) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 503, headers });

    // ほかの行が使っている写真は片付けない（看板商品の名前を変えて引き継いだとき）
    const shared = sharedWithOtherProduct(rows, auth.vendorId, productId, product.image_url);
    let written: WrittenProductImage;
    try {
      written = await writeProductImage(
        db,
        getR2(),
        auth.vendorId,
        productId,
        webp,
        product.image_url,
      );
    } catch {
      return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
    }

    // 本人の権限で URL を保存する。RLS で弾かれたときは 0 件になるので、成功と取り違えない
    const { data: updated, error: updateError } = await auth.supabase
      .from("products")
      .update({ image_url: written.url, updated_at: new Date().toISOString() })
      .eq("id", productId)
      .eq("vendor_id", auth.vendorId)
      .select("id");
    if (updateError || !updated || updated.length === 0) {
      await written.rollback();
      return NextResponse.json({ error: "写真の URL を保存できませんでした" }, { status: 500, headers });
    }
    if (!shared) await written.finalize();
    return NextResponse.json({ ok: true, url: written.url }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
  }
}

/**
 * 外した商品の写真ファイルを消す。画面側が商品の行を消すか URL を空にしたあとに呼ぶ。
 * どの商品の行からも指されていない、その商品の写真だけを消す（まだ使っている写真は消さない）。
 * 行を消したあとは持ち主を行で確かめられないが、消すのはログイン中の店舗のフォルダの下だけなので、ほかの店舗には届かない
 */
export async function DELETE(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { auth } = guarded;
    const body = (await request.json().catch(() => null)) as { vendorId?: unknown; productId?: unknown } | null;
    if (body?.vendorId !== auth.vendorId) return otherShop();
    const productId = body.productId;
    if (typeof productId !== "string" || !UUID.test(productId)) {
      return NextResponse.json({ error: "商品が正しくありません" }, { status: 400, headers });
    }

    const rows = await readProducts(auth);
    if (!rows) return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500, headers });
    if (rows.some((row) => pointsToProductFile(row.image_url, auth.vendorId, productId))) {
      // まだどこかの商品の行が使っている
      return NextResponse.json({ ok: true, cleanup: "in-use" }, { headers });
    }
    const db = createAdminClient();
    if (!db) return NextResponse.json({ error: "写真を外せませんでした" }, { status: 503, headers });
    // 同じ商品へ同時に上げている保存（R2 に置いて、まだ行に書いていないもの）を消さないよう、新しい版は残す
    const cleaned = await removeProductImageFiles(db, auth.vendorId, productId, { r2: getR2(), r2GraceMs: PRUNE_GRACE_MS });
    return NextResponse.json({ ok: true, ...(cleaned ? {} : { cleanup: "partial" }) }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500, headers });
  }
}
