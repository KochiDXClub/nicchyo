import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { privateMediaKeys } from "@/lib/objectStorage/keys";
import {
  PRODUCT_IMAGE_MAX_REQUEST_BYTES,
  ProductImageInputError,
  prepareProductImage,
} from "@/lib/objectStorage/productImageWrite.server";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { guardVendorImageWrite, otherVendorShop, readVendorImageForm } from "@/lib/vendor/imageWriteGuard.server";
import type { VendorContext } from "@/lib/vendor/shopContext.server";
import {
  INQUIRY_IMAGE_BUCKET,
  inquiryImageLocation,
  inquiryImageReference,
  inquiryR2ImageReference,
} from "@/lib/vendorInquiries/imageStorage";
import { createClientWithExtensions } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = privateNoStoreHeaders();

/**
 * 出店者の連絡（vendor_inquiries）に添える画像の保存と、使わなくなった画像の片付け。
 *
 * 画像はサーバーで確かめて WebP にし（向きを直し、撮影場所などの付随情報は残さない）、
 * R2 が使えるときは R2 の非公開バケット（private-media の inquiries/{店舗}/{uuid}.webp）、
 * 使えなければ Supabase Storage の非公開バケット vendor-inquiry-images（{店舗}/inquiries/{uuid}.webp）に置く。
 * Supabase へは本人の権限（RLS）で置く。R2 にはブラウザから書けないので、サーバーが置く。
 * 返すのは DB に保存する参照（公開 URL ではない）。見るときは、閲覧を認めた API が短い署名 URL に変える。
 *
 *   POST vendorId + photo        … 画像を置き、参照を返す
 *   DELETE { vendorId, reference } … 連絡に使わなかった画像を消す（送信前の差し替え・取り消し）
 *
 * どちらも、本文の vendorId がログイン中の店舗と同じときだけ受け付ける。
 */
const authorize = (request: Request) =>
  guardVendorImageWrite(request, { bucket: "vendor-inquiry-image", limit: 30, windowMs: 10 * 60_000 }, "inquiries");


async function store(auth: VendorContext, webp: Uint8Array): Promise<string> {
  const r2 = getR2();
  if (r2) {
    const key = privateMediaKeys.inquiryImage(auth.vendorId, crypto.randomUUID(), "webp");
    await r2.put("private", key, webp, { contentType: "image/webp" });
    return inquiryR2ImageReference(key);
  }
  const path = `${auth.vendorId}/inquiries/${crypto.randomUUID()}.webp`;
  const { error } = await auth.supabase.storage
    .from(INQUIRY_IMAGE_BUCKET)
    .upload(path, webp, { contentType: "image/webp", upsert: false, cacheControl: "0" });
  if (error) throw new Error("upload failed");
  return inquiryImageReference(path);
}

export async function POST(request: Request) {
  try {
    const read = await readVendorImageForm(request, authorize, PRODUCT_IMAGE_MAX_REQUEST_BYTES);
    if (!read.ok) return read.response;
    const { auth, form } = read;
    const photo = form.get("photo");
    if (!(photo instanceof Blob)) return NextResponse.json({ error: "画像が送られていません" }, { status: 400, headers });

    let webp: Uint8Array;
    try {
      // 商品写真と同じ決まり（4MB まで・長辺 1200px の WebP）。画面も同じ大きさに縮めてから送る
      webp = await prepareProductImage(photo);
    } catch (error) {
      if (error instanceof ProductImageInputError) {
        return NextResponse.json({ error: error.message }, { status: error.status, headers });
      }
      throw error;
    }
    const reference = await store(auth, webp);
    return NextResponse.json({ reference }, { headers });
  } catch {
    return NextResponse.json({ error: "画像をアップロードできませんでした" }, { status: 500, headers });
  }
}

/**
 * 連絡に使わなかった画像を消す。ログイン中の店舗の画像で、どの連絡からも使われていないものだけを消す
 * （送信済みの連絡の画像は、画面を開いたままの古い操作で呼ばれても消さない）
 */
export async function DELETE(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { auth } = guarded;
    const body = (await request.json().catch(() => null)) as { vendorId?: unknown; reference?: unknown } | null;
    if (body?.vendorId !== auth.vendorId) return otherVendorShop();
    const reference = typeof body.reference === "string" ? body.reference : null;
    const location = inquiryImageLocation(reference, auth.vendorId);
    if (!reference || !location) return NextResponse.json({ error: "画像が正しくありません" }, { status: 400, headers });

    // vendor_inquiries は生成済み型に無いので、拡張型のクライアントで読む（本人の権限。RLS で自分の店舗の連絡だけ見える）
    const db = createClientWithExtensions(await cookies());
    const { data, error } = await db
      .from("vendor_inquiries")
      .select("id")
      .eq("vendor_id", auth.vendorId)
      .eq("image_url", reference)
      .limit(1);
    if (error) return NextResponse.json({ error: "画像を削除できませんでした" }, { status: 500, headers });
    if (data && data.length > 0) return NextResponse.json({ ok: true, cleanup: "in-use" }, { headers });

    if (location.store === "r2") {
      const r2 = getR2();
      if (!r2) return NextResponse.json({ error: "画像を削除できませんでした" }, { status: 503, headers });
      await r2.delete("private", location.key);
    } else {
      const { error: removeError } = await auth.supabase.storage.from(INQUIRY_IMAGE_BUCKET).remove([location.path]);
      if (removeError) return NextResponse.json({ error: "画像を削除できませんでした" }, { status: 500, headers });
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return NextResponse.json({ error: "画像を削除できませんでした" }, { status: 500, headers });
  }
}
