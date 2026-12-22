import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import sharp from "sharp";
import type { User } from "@supabase/supabase-js";
import { sniffImageType } from "@/lib/admin/imageSniff";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { readImageForm } from "@/lib/http/imageForm";
import { publicMediaKeys } from "@/lib/objectStorage/keys";
import { PRUNE_GRACE_MS, prunePublicPrefix } from "@/lib/objectStorage/prune";
import { getR2 } from "@/lib/objectStorage/r2.server";
import { contentVersion } from "@/lib/objectStorage/storeImages.server";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { createClient as createServerClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = privateNoStoreHeaders();
const BUCKET = "user-avatars";
/** ブラウザで 256px に縮めたもの（数十KB）が届く前提。それより大きいものは断る */
const MAX_BYTES = 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_BYTES + 64 * 1024;
/** 画面に出す写真は小さい（lib/auth/accountAvatar.ts の AVATAR_IMAGE_CONFIG と同じ） */
const MAX_DIMENSION = 256;
const WEBP_QUALITY = 85;
/** 256px に縮める写真なので、元の写真もこの画素数まで（展開でメモリを使い切られないようにする） */
const MAX_INPUT_PIXELS = 4_000_000;

/**
 * ログインしている人のプロフィール写真（アイコン）。
 *
 *   POST photo … 写真を置いて、公開 URL を返す。プロフィール（user_metadata.avatarUrl）への保存は画面側（updateProfile）が行う
 *   DELETE      … 本人の写真のうち、今のプロフィールが指していないものを消す（差し替えたあと・保存に失敗したとき・写真を外したとき）
 *
 * R2 が使えるとき（getR2() が null でない）は R2 の公開バケットの avatars/{本人}/{版}.webp に、
 * 使えなければ Supabase Storage の user-avatars/{本人}/avatar-{時刻}.webp に置く。
 * Supabase の読み書きは service_role で、本人のフォルダ（{本人の ID}/）の下だけにする
 * （バケットには一覧（select）のポリシーがなく、本人の権限では一覧も削除もできないため）。
 * 消す写真は、画面から渡された URL ではなく、サーバーで読んだ今のプロフィールで決める（使っている写真を消さない）。
 */

type Guarded = { ok: true; user: User } | { ok: false; response: NextResponse };

/** 本文を読む前に、同じオリジン・ログイン・回数を確かめる */
async function authorize(request: Request): Promise<Guarded> {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return { ok: false, response: origin.response };
  const supabase = createServerClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401, headers }) };
  const limited = await enforceRateLimit(request, {
    bucket: "account-avatar",
    limit: 30,
    windowMs: 10 * 60_000,
    identity: user.id,
  });
  if (limited) return { ok: false, response: limited };
  return { ok: true, user };
}

export async function POST(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { user } = guarded;
    const read = await readImageForm(request, MAX_REQUEST_BYTES);
    if (!read.ok) return read.response;
    const { form } = read;
    const photo = form.get("photo");
    if (!(photo instanceof Blob)) return NextResponse.json({ error: "写真が送られていません" }, { status: 400, headers });
    if (photo.size > MAX_BYTES) return NextResponse.json({ error: "写真が大きすぎます" }, { status: 413, headers });
    const bytes = new Uint8Array(await photo.arrayBuffer());
    if (!sniffImageType(bytes)) return NextResponse.json({ error: "写真の形式が正しくありません" }, { status: 400, headers });

    let webp: Uint8Array;
    try {
      // 向きを直し、撮影場所などの付随情報は残さない
      webp = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .resize(MAX_DIMENSION, MAX_DIMENSION, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
    } catch {
      return NextResponse.json({ error: "写真を読み込めませんでした" }, { status: 400, headers });
    }

    const r2 = getR2();
    if (r2) {
      const key = publicMediaKeys.avatar(user.id, contentVersion(webp), "webp");
      try {
        await r2.put("public", key, webp, { contentType: "image/webp" });
      } catch {
        return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
      }
      return NextResponse.json({ ok: true, url: r2.publicUrl(key) }, { headers });
    }

    // 毎回ファイル名を変えるので、ブラウザや CDN が前の写真を出し続けることがない
    const db = createAdminClient();
    if (!db) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 503, headers });
    const path = `${user.id}/avatar-${Date.now()}.webp`;
    const storage = db.storage.from(BUCKET);
    const { error } = await storage.upload(path, webp, { contentType: "image/webp", upsert: false });
    if (error) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
    return NextResponse.json({ ok: true, url: storage.getPublicUrl(path).data.publicUrl }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
  }
}

export async function DELETE(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { user } = guarded;
    const current = typeof user.user_metadata?.avatarUrl === "string" ? user.user_metadata.avatarUrl.split(/[?#]/)[0] : "";
    let cleaned = true;
    // 写真があるとき（差し替えたあと・保存に失敗したとき）は、別の画面で同時に上げていて、まだプロフィールに
    // 保存していない写真を消さないよう、置いてから15分経っていないものは残す（残ったものは次の片付けか週1の掃除で消える）。
    // 写真を外したとき（プロフィールが空）は、すぐにすべて消す
    const graceMs = current ? PRUNE_GRACE_MS : 0;
    const now = Date.now();

    // Supabase: 本人のフォルダの写真のうち、今のプロフィールが指していないもの
    try {
      const db = createAdminClient();
      if (!db) throw new Error("service role is not configured");
      const storage = db.storage.from(BUCKET);
      const { data, error } = await storage.list(user.id);
      if (error) throw error;
      const stale = (data ?? [])
        .filter((file) => {
          if (graceMs <= 0) return true;
          const placedAt = Date.parse(file.created_at ?? "");
          return Number.isFinite(placedAt) && now - placedAt >= graceMs;
        })
        .map((file) => `${user.id}/${file.name}`)
        .filter((path) => !current.endsWith(`/${BUCKET}/${path}`));
      if (stale.length > 0) {
        const removed = await storage.remove(stale);
        if (removed.error) throw removed.error;
      }
    } catch (error) {
      console.warn("[account/avatar] 写真を消せませんでした:", error);
      cleaned = false;
    }

    // R2: 今の写真と、同じく15分経っていないものは残す
    const r2 = getR2();
    if (r2) {
      const keep = current ? r2.publicKeyFromUrl(current) : null;
      const pruned = await prunePublicPrefix(r2, publicMediaKeys.avatarPrefix(user.id), keep ? [keep] : [], {
        graceMs,
        now,
      });
      if (!pruned) cleaned = false;
    }
    return NextResponse.json({ ok: true, ...(cleaned ? {} : { cleanup: "partial" }) }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を消せませんでした" }, { status: 500, headers });
  }
}
