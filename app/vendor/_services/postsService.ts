import { createClient } from "@/utils/supabase/client";
import { createPostImage, imageUploadInfo } from "@/lib/image/clientCompression";
import type { Post } from "../_types";
import { chunkArray } from "@/lib/story/reactionCounts";
import { STORY_OCCURRENCE_CHANGED_MESSAGE } from "@/lib/story/occurrences";
import { storyMapExpiry } from "../posts/expiration";
import { isPrivateStoryImage, STORY_ARCHIVE_BUCKET, storyMediaPath } from "@/lib/story/privateMedia";
import { POST_STATS_MAX_IDS, type PostStats } from "@/lib/story/postStats";

const POST_FIELDS = "id, vendor_id, body, image_url, expires_at, created_at, status, archive_opted_in, market_id, market_date, market:markets!vendor_contents_market_id_fkey(name)";

type DbContent = {
  id: string;
  vendor_id: string;
  body: string | null;
  image_url: string | null;
  expires_at: string;
  status: string;
  archive_opted_in: boolean;
  market_id: string | null;
  market_date: string | null;
  market?: { name: string } | null;
  created_at: string | null;
};

function contentToPost(c: DbContent): Post {
  return {
    id: c.id,
    vendor_id: c.vendor_id,
    text: c.body ?? "",
    image_url: c.image_url ?? undefined,
    created_at: c.created_at ?? new Date().toISOString(),
    expiration_time: c.expires_at,
    market_id: c.market_id,
    market_date: c.market_date,
    market_name: c.market?.name ?? null,
    status: c.status === "hidden" || c.status === "deleted" ? "hidden" : new Date(c.expires_at) > new Date() ? "active" : "expired",
    archive_opted_in: c.archive_opted_in === true,
  };
}

/** ひとこと無しの投稿の title */
export const PHOTO_ONLY_TITLE = "写真だけの投稿";

export async function fetchVendorPosts(vendorId: string): Promise<Post[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("vendor_contents")
    .select(POST_FIELDS)
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  const posts = data.map(contentToPost);

  // 見た人とハートの数をまとめて取得してマージする。
  // 取得に失敗しても投稿一覧自体は表示する
  try {
    const stats = await fetchPostStats(posts.map((post) => post.id));
    return posts.map((post) => ({
      ...post,
      viewCount: stats[post.id]?.views ?? 0,
      heartCount: stats[post.id]?.hearts ?? 0,
    }));
  } catch {
    return posts;
  }
}

/** 本人の近況ごとの「見た人」「ハート」の数（GET /api/vendor/posts/stats） */
async function fetchPostStats(ids: string[]): Promise<Record<string, PostStats>> {
  const merged: Record<string, PostStats> = {};
  for (const chunk of chunkArray(ids, POST_STATS_MAX_IDS)) {
    const res = await fetch(`/api/vendor/posts/stats?ids=${chunk.map(encodeURIComponent).join(",")}`);
    if (!res.ok) throw new Error("数を読み込めませんでした");
    const { stats } = (await res.json()) as { stats: Record<string, PostStats> };
    Object.assign(merged, stats);
  }
  return merged;
}

const STORY_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const REPOST_IMAGE_UNAVAILABLE_MESSAGE = "前の写真を読み込めませんでした。写真を選び直してください。";

async function fetchRepostPhoto(imageUrl: string): Promise<File> {
  try {
    // Private images use our own cookie-authorized proxy. Legacy images are fetched without credentials.
    const sameProxy = isPrivateStoryImage(imageUrl);
    if (!sameProxy && new URL(imageUrl).protocol !== "https:") throw new Error();
    const response = await fetch(imageUrl, {
      cache: "no-store",
      credentials: sameProxy ? "same-origin" : "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    if (!blob.size || !blob.type.startsWith("image/")) throw new Error();
    return new File([blob], "repost", { type: blob.type });
  } catch {
    throw new Error(REPOST_IMAGE_UNAVAILABLE_MESSAGE);
  }
}

export async function createPost(
  vendorId: string,
  text: string,
  occurrence: { marketId: string; date: string },
  imageFile?: File,
  existingImageUrl?: string,
  archiveOptedIn = false,
): Promise<Post> {
  if (archiveOptedIn !== true) throw new Error("公開期間を確認してください");
  if (!imageFile && !existingImageUrl) throw new Error("画像を選択してください");
  if (!occurrence?.marketId || !occurrence.date) throw new Error(STORY_OCCURRENCE_CHANGED_MESSAGE);

  const expiresAt = storyMapExpiry(occurrence.date);
  const supabase = createClient();
  const postId = crypto.randomUUID();
  const path = `${vendorId}/${postId}`;
  const bucket = supabase.storage.from(STORY_ARCHIVE_BUCKET);
  const sourceFile = imageFile ?? await fetchRepostPhoto(existingImageUrl!);
  let imageBlob: Blob;
  try {
    imageBlob = await createPostImage(sourceFile);
  } catch (err) {
    if (!imageFile) throw new Error(REPOST_IMAGE_UNAVAILABLE_MESSAGE);
    throw err;
  }
  const { contentType } = imageUploadInfo(imageBlob);
  if (!["image/webp", "image/jpeg", "image/png"].includes(contentType) || imageBlob.size > STORY_IMAGE_MAX_BYTES) {
    throw new Error("写真を保存できる形式・大きさにできませんでした。別の写真を選んでください。");
  }
  const { error: uploadError } = await bucket.upload(path, imageBlob, { contentType, upsert: false, cacheControl: "0" });
  if (uploadError) throw uploadError;

  const { data, error } = await supabase
    .from("vendor_contents")
    .insert({
      id: postId,
      vendor_id: vendorId,
      title: postTitle(text),
      body: text || null,
      image_url: storyMediaPath(postId),
      expires_at: expiresAt.toISOString(),
      market_id: occurrence.marketId,
      market_date: occurrence.date,
      archive_opted_in: true,
    })
    .select(POST_FIELDS)
    .single();

  if (error || !data) {
    const { error: removeError } = await bucket.remove([path]);
    if (removeError) console.warn("[createPost] 使われない画像の削除に失敗しました:", removeError.message);
    if (error?.code === "23514") throw new Error(STORY_OCCURRENCE_CHANGED_MESSAGE);
    throw error ?? new Error("投稿の保存に失敗しました");
  }
  return contentToPost(data as DbContent);
}

/** The database's post permission policy still applies. Keep the row and its photo in the vendor history. */
export async function hideVendorPost(vendorId: string, postId: string): Promise<void> {
  const { data, error } = await createClient()
    .from("vendor_contents")
    .update({ status: "hidden" })
    .eq("vendor_id", vendorId)
    .eq("id", postId)
    .eq("status", "active")
    .select("id");
  if (error || !data?.some(({ id }) => id === postId)) {
    throw new Error("非公開にできませんでした。最新の状態を読み込み直して、もう一度お試しください。");
  }
}

/**
 * 管理画面の一覧などで見出しに使う title。title は空にできない列なので、
 * ひとこと無しの投稿は「写真だけの投稿」と入れて、見出しが空欄にならないようにする
 */
export function postTitle(text: string): string {
  return text.trim().slice(0, 50) || PHOTO_ONLY_TITLE;
}

/** 画像のない過去の投稿を再投稿しようとしたとき（画面にそのまま出す） */
export const REPOST_NO_IMAGE_MESSAGE = "画像のない投稿は再投稿できません。画像を追加して新規投稿してください";

/** 投稿の見本に出す、お店の名前と写真（近況の名札と同じもの） */
export async function fetchPostIdentity(
  vendorId: string
): Promise<{ shopName: string | null; shopImageUrl: string | null }> {
  const supabase = createClient();
  const { data } = await supabase
    .from("vendors")
    .select("shop_name, shop_image_url")
    .eq("id", vendorId)
    .maybeSingle();
  return { shopName: data?.shop_name ?? null, shopImageUrl: data?.shop_image_url ?? null };
}
