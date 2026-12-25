import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { privateMediaKeys } from "@/lib/objectStorage/keys";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { isStoryId } from "@/lib/story/occurrences";
import { STORY_ARCHIVE_BUCKET, storyMediaPath } from "@/lib/story/privateMedia";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { requireVendorContext } from "@/lib/vendor/shopContext.server";

const IMAGE_TYPES = new Set(["image/webp", "image/jpeg", "image/png"]);

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = privateNoStoreHeaders();
  const missing = () => new Response(null, { status: 404, headers });
  if (!isStoryId(id)) return missing();

  const anon = createAnonClient();
  if (!anon) return new Response(null, { status: 503, headers });
  // Cookie を使わず、アーカイブの期間・非公開・店舗の掲載許可・市の公開状態をRLSで確認する。
  const { data, error } = await anon.from("vendor_contents").select("vendor_id")
    .eq("id", id).eq("archive_opted_in", true).eq("image_url", storyMediaPath(id)).maybeSingle();
  if (error) return new Response(null, { status: 503, headers });
  let vendorId: string | undefined = data?.vendor_id;

  if (!vendorId) {
    // 終了後や非公開でも、投稿権限のある所属店舗は自分の履歴の写真だけを見られる。
    const auth = await requireVendorContext({ permission: "post" });
    if (!auth.ok) return missing();
    const owned = await auth.supabase.from("vendor_contents").select("id")
      .eq("vendor_id", auth.vendorId).eq("id", id).eq("archive_opted_in", true)
      .eq("image_url", storyMediaPath(id)).maybeSingle();
    if (!owned.data || owned.error) return missing();
    vendorId = auth.vendorId;
  }

  const file = await readArchivePhoto(vendorId, id);
  if (file === "unavailable") return new Response(null, { status: 503, headers });
  if (!file || !IMAGE_TYPES.has(file.type)) return missing();
  return new Response(file.body, {
    headers: { ...headers, "Content-Type": file.type, "X-Content-Type-Options": "nosniff" },
  });
}

/**
 * 写真の中身を読む。R2 が使えるときは R2 の非公開バケット（stories/{店舗}/{投稿}）を先に見て、
 * 無ければ Supabase の story-archive-images を見る（R2 へ移す前に置いた写真）
 */
async function readArchivePhoto(
  vendorId: string,
  id: string,
): Promise<{ body: Blob; type: string } | null | "unavailable"> {
  const r2 = getR2();
  if (r2) {
    let key: string;
    try {
      key = privateMediaKeys.storyImage(vendorId, id);
    } catch {
      return null;
    }
    try {
      const object = await r2.get("private", key);
      if (object) return { body: object.body, type: object.contentType };
    } catch {
      return "unavailable";
    }
  }
  const admin = createTypedAdminClient();
  if (!admin) return "unavailable";
  const file = await admin.storage.from(STORY_ARCHIVE_BUCKET).download(`${vendorId}/${id}`);
  return file.error || !file.data ? null : { body: file.data, type: file.data.type };
}
