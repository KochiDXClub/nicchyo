import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashInviteToken } from "./shopInvites.server";

/** 署名用の秘密として受け付ける最短の長さ。短い値は推測されうるので、設定が無いのと同じに扱う */
const MIN_SECRET_LENGTH = 32;

/**
 * 再共有URLの署名に使う、招待専用の秘密（INVITE_SIGNING_SECRET）。
 * service role key などほかの鍵は使い回さない：入れ替えたときに共有済みの招待まで巻き添えで無効になり、
 * 招待の署名だけを入れ替えることもできなくなるため。
 */
function inviteSigningSecret(): string | null {
  const secret = process.env.INVITE_SIGNING_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

/**
 * 再共有用のURLも元の招待行を参照する。人数・期限・取り消しの判定は元のリンクと共通。
 * 署名用の秘密が無いときは null（一覧に再共有URLを出さないだけで、招待の作成・受け入れは止めない）。
 */
export function reshareInviteToken(id: string, tokenHash: string): string | null {
  const secret = inviteSigningSecret();
  if (!secret) return null;
  const signature = createHmac("sha256", secret)
    .update(`nicchyo:shop-invite:reshare:v1:${id}:${tokenHash}`)
    .digest("base64url");
  return `r1_${id}_${signature}`;
}

export async function resolveInviteHash(db: SupabaseClient, token: string): Promise<string | null> {
  // 発行時のランダムトークンは32文字。既存の招待URLもそのまま利用できる。
  const match = /^r1_([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})_[A-Za-z0-9_-]{43}$/.exec(token);
  if (!match) return hashInviteToken(token);
  if (!inviteSigningSecret()) return null;
  const id = match[1];
  const { data, error } = await db.from("shop_invites").select("token_hash").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const expected = reshareInviteToken(id, data.token_hash);
  return expected !== null && timingSafeEqual(Buffer.from(expected), Buffer.from(token)) ? data.token_hash : null;
}
