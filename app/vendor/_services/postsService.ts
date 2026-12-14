import { createClient } from "@/utils/supabase/client";
import { createPostImage, imageUploadInfo } from "@/lib/image/clientCompression";
import type { Post } from "../_types";
import { getNextSundayExpiry } from "@/lib/utils/date";
import { chunkArray } from "@/lib/story/reactionCounts";
import { STORY_OCCURRENCE_CHANGED_MESSAGE } from "@/lib/story/occurrences";
import { POST_STATS_MAX_IDS, type PostStats } from "@/lib/story/postStats";

const POST_FIELDS = "id, vendor_id, body, image_url, expires_at, created_at, market_id, market_date, market:markets!vendor_contents_market_id_fkey(name)";

type DbContent = {
  id: string;
  vendor_id: string;
  body: string | null;
  image_url: string | null;
  expires_at: string;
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
    status: new Date(c.expires_at) > new Date() ? "active" : "expired",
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

export async function createPost(
  vendorId: string,
  text: string,
  expiresAt: Date,
  imageFile?: File,
  existingImageUrl?: string,
  occurrence?: { marketId: string; date: string }
): Promise<Post> {
  // 近況フィード（/api/stories）は画像なし投稿を表示対象から除外するため、
  // 画像付き投稿のみを正式な近況投稿として認める（UI側のガードに加えた二重防御）
  if (!imageFile && !existingImageUrl) {
    throw new Error("画像を選択してください");
  }

  const supabase = createClient();
  let imageUrl: string | null = existingImageUrl ?? null;
  let uploadedPath: string | null = null;

  if (imageFile) {
    const imageBlob = await createPostImage(imageFile);
    // WebP を書き出せないブラウザでは JPEG/PNG になるので、実際の形式で保存する
    const { contentType, ext } = imageUploadInfo(imageBlob);
    const path = `${vendorId}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("vendor-images")
      // 投稿ごとに新しい名前（時刻）で保存し上書きしないので、長くキャッシュしてよい（#663）
      .upload(path, imageBlob, { contentType, upsert: false, cacheControl: "31536000" });

    if (!uploadError) {
      const { data: urlData } = supabase.storage
        .from("vendor-images")
        .getPublicUrl(path);
      imageUrl = urlData.publicUrl;
      uploadedPath = path;
    } else {
      console.warn("[createPost] 画像のアップロードに失敗しました:", uploadError.message);
      throw uploadError;
    }
  }

  const { data, error } = await supabase
    .from("vendor_contents")
    .insert({
      vendor_id: vendorId,
      title: postTitle(text),
      // ひとこと無しの投稿は、空文字ではなく null で持つ（読む側は body ?? "" で扱う）
      body: text || null,
      image_url: imageUrl,
      expires_at: expiresAt.toISOString(),
      market_id: occurrence?.marketId ?? null,
      market_date: occurrence?.date ?? null,
    })
    .select(POST_FIELDS)
    .single();

  if (error || !data) {
    // 投稿を保存できなかったら、今回上げた画像は使われないので消す（Storage に溜めない）
    if (uploadedPath) {
      const { error: removeError } = await supabase.storage.from("vendor-images").remove([uploadedPath]);
      if (removeError) console.warn("[createPost] 使われない画像の削除に失敗しました:", removeError.message);
    }
    if (occurrence && error?.code === "23514") throw new Error(STORY_OCCURRENCE_CHANGED_MESSAGE);
    throw error ?? new Error("投稿の保存に失敗しました");
  }
  return contentToPost(data as DbContent);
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

export async function repostContent(
  vendorId: string,
  originalPost: Post
): Promise<Post> {
  // 画像必須化前の過去投稿（画像なし）をそのまま再投稿できてしまわないようガード
  if (!originalPost.image_url) {
    throw new Error(REPOST_NO_IMAGE_MESSAGE);
  }

  const eod = getNextSundayExpiry();

  const supabase = createClient();
  const { data, error } = await supabase
    .from("vendor_contents")
    .insert({
      vendor_id: vendorId,
      title: postTitle(originalPost.text),
      body: originalPost.text,
      image_url: originalPost.image_url ?? null,
      expires_at: eod.toISOString(),
    })
    .select(POST_FIELDS)
    .single();

  if (error || !data) throw error ?? new Error("再投稿に失敗しました");
  return contentToPost(data as DbContent);
}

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
