import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { INQUIRY_IMAGE_BUCKET, inquiryImageLocation } from "./imageStorage";

/** 署名URLの有効期間（秒） */
const SIGNED_URL_SECONDS = 300;

async function signedUrl(client: SupabaseClient, value: string | null, vendorId: string | null): Promise<string | null> {
  const location = inquiryImageLocation(value, vendorId);
  if (!location) return null;
  if (location.store === "r2") return (await getR2()?.presignGet("private", location.key, SIGNED_URL_SECONDS)) ?? null;
  const { data, error } = await client.storage.from(INQUIRY_IMAGE_BUCKET).createSignedUrl(location.path, SIGNED_URL_SECONDS);
  return !error && data?.signedUrl ? data.signedUrl : null;
}

/**
 * 呼び出し側がスレッドの閲覧権限を確認した後だけ使う。旧公開URLは返さない。
 * R2 の写真は条件なしで署名するので（Supabase のように Storage の RLS が二重に確かめない）、
 * 呼び出し側の権限確認が唯一の守り。呼び出し元を足すときはセキュリティレビューを通すこと。
 */
export async function withSignedInquiryImage<T extends { image_url: string | null; vendor_id: string | null }>(
  client: SupabaseClient, inquiry: T,
): Promise<T> {
  if (!inquiryImageLocation(inquiry.image_url, inquiry.vendor_id)) return { ...inquiry, image_url: null };
  try {
    const url = await signedUrl(client, inquiry.image_url, inquiry.vendor_id);
    if (url) return { ...inquiry, image_url: url };
  } catch { /* 通信障害も公開URLへ戻さない */ }
  // Storageのメッセージにパスやトークンが含まれ得るので、固定の診断イベントだけを記録する。
  console.warn("[inquiry-image] signing failed");
  return { ...inquiry, image_url: null };
}
