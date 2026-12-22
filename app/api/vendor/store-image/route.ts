import { NextResponse } from "next/server";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { getR2 } from "@/lib/objectStorage/r2.server";
import {
  SHOP_IMAGE_MAX_REQUEST_BYTES,
  ShopImageInputError,
  prepareShopImage,
  prepareShopThumb,
  removeShopImages,
  writeShopImage,
  writeShopThumb,
  type WrittenShopImage,
} from "@/lib/objectStorage/shopImageWrite.server";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { normalizeShopImageKind, type ShopImageKind } from "@/lib/shopImages";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { requireVendorContext, type VendorContext } from "@/lib/vendor/shopContext.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = privateNoStoreHeaders();
const LOG = "[vendor/store-image]";

/**
 * 出店者本人の店舗写真の保存・切り直し・削除。
 *
 * 写真はサーバーで確かめて WebP にそろえ、R2 が使えるときは R2、使えなければ Supabase Storage に置く
 * （置き方は運営の代理アップロードと同じ。lib/objectStorage/shopImageWrite.server.ts）。
 * 置くのは service_role（R2 にはブラウザから書けないため）。店舗の URL は本人の権限（RLS）で保存する。
 *
 *   POST main + thumb (+ kind)  … 新しい写真
 *   POST thumb だけ              … 登録済みの全周写真のサムネイルの切り直し
 *   DELETE                       … 写真を外す（種類も普通の写真に戻す）
 *
 * どれも、本文の vendorId がログイン中の店舗と同じときだけ受け付ける（別の店舗の画面を開いたままの保存を断る）。
 */

type Guarded = { ok: true; auth: VendorContext } | { ok: false; response: NextResponse };

/** 本文を読む前に、同じオリジン・ログイン・店舗の権限（store_edit）・回数を確かめる */
async function authorize(request: Request): Promise<Guarded> {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return { ok: false, response: origin.response };
  const auth = await requireVendorContext({ permission: "store_edit" });
  if (!auth.ok) return { ok: false, response: auth.response };
  const limited = await enforceRateLimit(request, {
    bucket: "vendor-store-image",
    limit: 30,
    windowMs: 10 * 60_000,
    identity: auth.user.id,
  });
  if (limited) return { ok: false, response: limited };
  return { ok: true, auth };
}

function otherShop() {
  return NextResponse.json({ error: "この店舗の写真は変更できません" }, { status: 403, headers });
}

function failure(error: unknown) {
  if (error instanceof ShopImageInputError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
  return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
}

/** 本人の権限で店舗の写真の URL を保存する。RLS で弾かれたときは 0 件になるので、成功と取り違えない */
async function saveVendorImage(
  auth: VendorContext,
  values: { shop_image_url: string | null; shop_image_kind?: ShopImageKind },
): Promise<boolean> {
  const { data, error } = await auth.supabase
    .from("vendors")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", auth.vendorId)
    .select("id");
  return !error && !!data && data.length > 0;
}

export async function POST(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { auth } = guarded;
    // 本文を読む前に大きさを確かめる。長さの分からない本文は、読み切るまで大きさが分からないので受けない。
    // 運営のルートは長さなしを通すが、ここは出店者の誰もが呼べるので厳しくしている（ブラウザの fetch は FormData に長さを付ける）
    const declared = Number(request.headers.get("content-length"));
    if (!Number.isFinite(declared) || declared <= 0) {
      return NextResponse.json({ error: "写真の大きさが分かりません" }, { status: 411, headers });
    }
    if (declared > SHOP_IMAGE_MAX_REQUEST_BYTES) {
      return NextResponse.json({ error: "写真が大きすぎます" }, { status: 413, headers });
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "リクエストの形が正しくありません" }, { status: 400, headers });
    }
    if (form.get("vendorId") !== auth.vendorId) return otherShop();
    const db = createAdminClient();
    if (!db) return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 503, headers });
    const r2 = getR2();

    const main = form.get("main");
    const thumb = form.get("thumb");
    let written: WrittenShopImage;
    let values: { shop_image_url: string; shop_image_kind?: ShopImageKind };

    if (!(main instanceof Blob) && thumb instanceof Blob) {
      // 全周写真のサムネイルだけの切り直し。メインの写真と種類はそのまま
      const { data: vendor, error } = await auth.supabase
        .from("vendors")
        .select("shop_image_url, shop_image_kind")
        .eq("id", auth.vendorId)
        .maybeSingle();
      if (error) return failure(error);
      if (normalizeShopImageKind(vendor?.shop_image_kind) !== "panorama" || !vendor?.shop_image_url) {
        return NextResponse.json({ error: "全周写真が登録されていません" }, { status: 400, headers });
      }
      // 切り直しの元にした写真が、今登録されている写真と同じか確かめる（運営が同じ時間に差し替えたときに、
      // 新しい写真へ古い写真のサムネイルを付けない）
      const sourceUrl = form.get("sourceUrl");
      if (typeof sourceUrl !== "string" || sourceUrl.split("?")[0] !== vendor.shop_image_url.split("?")[0]) {
        return NextResponse.json(
          { error: "写真が変わっています。画面を開き直してから切り直してください" },
          { status: 409, headers },
        );
      }
      try {
        written = await writeShopThumb(db, r2, auth.vendorId, vendor.shop_image_url, await prepareShopThumb(thumb));
      } catch (e) {
        return failure(e);
      }
      values = { shop_image_url: written.url };
    } else {
      if (!(main instanceof Blob) || !(thumb instanceof Blob)) {
        return NextResponse.json({ error: "写真が送られていません" }, { status: 400, headers });
      }
      try {
        const image = await prepareShopImage(main, thumb, form.get("kind"));
        written = await writeShopImage(db, r2, auth.vendorId, image, LOG);
        values = { shop_image_url: written.url, shop_image_kind: image.kind };
      } catch (e) {
        return failure(e);
      }
    }

    if (!(await saveVendorImage(auth, values))) {
      return NextResponse.json({ error: "写真の URL を保存できませんでした" }, { status: 500, headers });
    }
    await written.finalize();
    return NextResponse.json({ ok: true, url: written.url, kind: values.shop_image_kind }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500, headers });
  }
}

export async function DELETE(request: Request) {
  try {
    const guarded = await authorize(request);
    if (!guarded.ok) return guarded.response;
    const { auth } = guarded;
    const body = (await request.json().catch(() => null)) as { vendorId?: unknown } | null;
    if (body?.vendorId !== auth.vendorId) return otherShop();
    const db = createAdminClient();
    if (!db) return NextResponse.json({ error: "写真を外せませんでした" }, { status: 503, headers });

    // 次に入れる写真に全周のラベルを残さないよう、種類も普通の写真に戻す
    if (!(await saveVendorImage(auth, { shop_image_url: null, shop_image_kind: "normal" }))) {
      return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500, headers });
    }
    // 外した写真を公開の URL のまま残さない。消せなくても、外したことは成功にする
    const cleaned = await removeShopImages(db, getR2(), auth.vendorId);
    return NextResponse.json({ ok: true, ...(cleaned ? {} : { cleanup: "partial" }) }, { headers });
  } catch {
    return NextResponse.json({ error: "写真を外せませんでした" }, { status: 500, headers });
  }
}
