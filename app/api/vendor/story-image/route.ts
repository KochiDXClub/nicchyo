import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { privateMediaKeys } from "@/lib/objectStorage/keys";
import {
  PRODUCT_IMAGE_MAX_REQUEST_BYTES,
  ProductImageInputError,
  prepareProductImage,
} from "@/lib/objectStorage/productImageWrite.server";
import { getR2, R2ObjectExistsError } from "@/lib/objectStorage/r2.server";
import { isStoryId } from "@/lib/story/occurrences";
import { STORY_ARCHIVE_BUCKET } from "@/lib/story/privateMedia";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { guardVendorImageWrite, otherVendorShop, readVendorImageForm } from "@/lib/vendor/imageWriteGuard.server";
import type { VendorContext } from "@/lib/vendor/shopContext.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = privateNoStoreHeaders();

/**
 * 近況（vendor_contents）の写真の保存と、投稿に使わなかった写真の片付け。
 *
 * 写真はサーバーで確かめて WebP にし（向きを直し、撮影場所などの付随情報は残さない）、
 * R2 が使えるときは R2 の非公開バケット（private-media の stories/{店舗}/{投稿}）、
 * 使えなければ Supabase Storage の非公開バケット story-archive-images（{店舗}/{投稿}）に置く。
 * Supabase へは本人の権限（RLS。投稿の権限と、まだ行の無い投稿だけ）で置く・消す。R2 にはサーバーが置く。
 * 投稿の行（image_url は /api/stories/media/{投稿}）は、これまでどおり画面が本人の権限で作る。
 *
 *   POST vendorId + postId + photo   … まだ行の無い投稿の写真を置く
 *   DELETE { vendorId, postId }      … 行を作れなかった投稿の写真を消す
 *
 * どちらも、本文の vendorId がログイン中の店舗と同じで、その投稿の行がまだ無いときだけ受け付ける
 * （公開済みの投稿の写真は差し替えも削除もできない）。
 * DELETE は「行が無い」と確かめてから消すまでのあいだに行ができると、その写真を消せてしまう。
 * 届くのは同じ店舗の投稿の権限を持つ人だけで、画面は行を作れなかったときしか呼ばないので、そのままにしている。
 */
const authorize = (request: Request) =>
  guardVendorImageWrite(request, { bucket: "vendor-story-image", limit: 30, windowMs: 10 * 60_000 }, "post");

/** その投稿の行がすでにあるか。非公開・期限切れの行も見るため service_role で読む。読めなければ null */
async function postExists(postId: string): Promise<boolean | null> {
  const admin = createTypedAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.from("vendor_contents").select("id").eq("id", postId).maybeSingle();
  return error ? null : data !== null;
}

async function store(auth: VendorContext, postId: string, webp: Uint8Array): Promise<void> {
  const r2 = getR2();
  if (r2) {
    // 確かめてから置くまでのあいだに行ができても上書きしないよう、まだ無いときだけ置く
    await r2.put("private", privateMediaKeys.storyImage(auth.vendorId, postId), webp, {
      contentType: "image/webp",
      ifNoneMatch: true,
    });
    return;
  }
  const { error } = await auth.supabase.storage
    .from(STORY_ARCHIVE_BUCKET)
    .upload(`${auth.vendorId}/${postId}`, webp, { contentType: "image/webp", upsert: false, cacheControl: "0" });
  if (error) throw new Error("upload failed");
}

function alreadyPosted() {
  return NextResponse.json({ error: "この投稿の写真は変更できません" }, { status: 409, headers });
}

function badPost() {
  return NextResponse.json({ error: "投稿が正しくありません" }, { status: 400, headers });
}

export async function POST(request: Request) {
  try {
    const read = await readVendorImageForm(request, authorize, PRODUCT_IMAGE_MAX_REQUEST_BYTES);
    if (!read.ok) return read.response;
    const { auth, form } = read;
    const postId = form.get("postId");
    if (typeof postId !== "string" || !isStoryId(postId)) return badPost();
    const photo = form.get("photo");
    if (!(photo instanceof Blob)) return NextResponse.json({ error: "写真が送られていません" }, { status: 400, headers });

    let webp: Uint8Array;
    try {
      webp = await prepareProductImage(photo);
    } catch (error) {
      if (error instanceof ProductImageInputError) {
        return NextResponse.json({ error: error.message }, { status: error.status, headers });
      }
      throw error;
    }

    // 公開済みの投稿の写真は差し替えさせない（変換のあとに確かめ、置くときも上書きしない）
    const exists = await postExists(postId);
    if (exists === null) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 503, headers });
    if (exists) return alreadyPosted();
    try {
      await store(auth, postId, webp);
    } catch (error) {
      if (error instanceof R2ObjectExistsError) return alreadyPosted();
      throw error;
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
  }
}

export async function DELETE(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { auth } = guarded;
    const body = (await request.json().catch(() => null)) as { vendorId?: unknown; postId?: unknown } | null;
    if (body?.vendorId !== auth.vendorId) return otherVendorShop();
    const postId = body.postId;
    if (typeof postId !== "string" || !isStoryId(postId)) return badPost();

    const exists = await postExists(postId);
    if (exists === null) return NextResponse.json({ error: "写真を削除できませんでした" }, { status: 503, headers });
    if (exists) return NextResponse.json({ ok: true, cleanup: "in-use" }, { headers });

    const r2 = getR2();
    if (r2) {
      await r2.delete("private", privateMediaKeys.storyImage(auth.vendorId, postId));
    } else {
      const { error } = await auth.supabase.storage.from(STORY_ARCHIVE_BUCKET).remove([`${auth.vendorId}/${postId}`]);
      if (error) return NextResponse.json({ error: "写真を削除できませんでした" }, { status: 500, headers });
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を削除できませんでした" }, { status: 500, headers });
  }
}
