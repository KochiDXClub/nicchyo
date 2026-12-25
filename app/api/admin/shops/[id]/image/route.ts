import { NextResponse } from "next/server";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { guardAdminShopWrite, type AdminShopWriteContext } from "@/lib/admin/shopApiGuard";
import { normalizeShopImageKind, type ShopImageKind } from "@/lib/shopImages";
import { revalidatePublicShops } from "@/app/(public)/map/services/shopCache";
import { getR2 } from "@/lib/objectStorage/r2.server";
import {
  SHOP_IMAGE_MAX_REQUEST_BYTES,
  ShopImageInputError,
  prepareShopImage,
  prepareShopThumb,
  writeShopImage,
  writeShopThumb,
} from "@/lib/objectStorage/shopImageWrite.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LOG = "[admin/shops/image]";

function failure(error: unknown) {
  if (error instanceof ShopImageInputError) return NextResponse.json({ error: error.message }, { status: error.status });
  return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
}

/**
 * 写真の URL（と種類）を店舗に保存し、監査ログを残して、公開の地図データのキャッシュを更新する。
 * 返す updated_at は DB の保存値。updated_at は DB のトリガーが付け直すので、アプリの時計で返すと、次の保存が 409 になる
 */
async function saveShopImage({
  adminClient,
  user,
  role,
  ip,
  id,
  shopName,
  values,
  details,
}: {
  adminClient: AdminShopWriteContext["adminClient"];
  user: AdminShopWriteContext["user"];
  role: AdminShopWriteContext["role"];
  ip: AdminShopWriteContext["ip"];
  id: string;
  shopName: string | null;
  values: { shop_image_url: string; shop_image_kind?: ShopImageKind };
  details: string;
}): Promise<{ updatedAt: string | null } | { error: NextResponse }> {
  const { data: saved, error: updateError } = await adminClient
    .from("vendors")
    .update(values)
    .eq("id", id)
    .select("updated_at")
    .single();
  if (updateError || !saved) {
    return { error: NextResponse.json({ error: "写真の URL を保存できませんでした" }, { status: 500 }) };
  }

  await logAdminAudit(
    adminClient,
    { id: user.id, email: user.email, role },
    {
      action: "shop_image_upload",
      targetType: "vendor",
      targetId: id,
      targetName: (shopName ?? id).slice(0, 500),
      details,
      ipAddress: ip,
    },
  );

  revalidatePublicShops();
  return { updatedAt: saved.updated_at };
}

/** 登録済みの全周写真の、サムネイルだけを差し替える。メインの URL は版（?v=）だけ新しくして、古いサムネイルが出続けないようにする */
async function replacePanoramaThumb({
  adminClient,
  vendor,
  id,
  thumb,
  user,
  role,
  ip,
}: {
  adminClient: AdminShopWriteContext["adminClient"];
  vendor: { shop_name: string | null; shop_image_url: string | null; shop_image_kind: string | null };
  id: string;
  thumb: Blob;
  user: AdminShopWriteContext["user"];
  role: AdminShopWriteContext["role"];
  ip: AdminShopWriteContext["ip"];
}) {
  if (normalizeShopImageKind(vendor.shop_image_kind) !== "panorama" || !vendor.shop_image_url) {
    return NextResponse.json({ error: "全周写真が登録されていません" }, { status: 400 });
  }
  let written;
  try {
    written = await writeShopThumb(adminClient, getR2(), id, vendor.shop_image_url, await prepareShopThumb(thumb));
  } catch (error) {
    return failure(error);
  }
  const result = await saveShopImage({
    adminClient,
    user,
    role,
    ip,
    id,
    shopName: vendor.shop_name,
    values: { shop_image_url: written.url },
    details: "全周写真のサムネイルを切り直し",
  });
  if ("error" in result) return result.error;
  await written.finalize();
  return NextResponse.json({ ok: true, url: written.url, kind: "panorama", updated_at: result.updatedAt });
}

/**
 * 運営が現地で撮った店舗写真の保存。ブラウザで圧縮したメイン（1200px）とサムネイル（400px）を受け取り、
 * 出店者本人の保存（app/vendor/_services/storeService.ts の uploadStoreImage）と同じ名前で置く
 * （サムネイルの URL は lib/shopImages.ts がメインの URL から組み立てるため、名前を変えない）。
 * 出店者のアカウントと紐づく前の店舗でも、service_role で書ける。
 *
 * 写真は公開バケットに置かれ、保存すると来訪者に出る。写真の使用許可（photo_use_allowed）を記録していない
 * 店舗には保存しない。形式は Content-Type ではなく、中身から判定する。
 * WebP でない写真は WebP に変換して保存する（商品写真の保存 ../product-image と同じ）。
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await guardAdminShopWrite(request, params, { bucket: "admin-shop-image", limit: 60 });
    if ("error" in guard) return guard.error;
    const { user, role, adminClient, ip, id } = guard.ctx;

    // 本文を読む前に、大きすぎるものを断る
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > SHOP_IMAGE_MAX_REQUEST_BYTES) return NextResponse.json({ error: "写真が大きすぎます" }, { status: 413 });

    const { data: vendor } = await adminClient
      .from("vendors")
      .select("shop_name, photo_use_allowed, shop_image_url, shop_image_kind")
      .eq("id", id)
      .maybeSingle();
    if (!vendor) return NextResponse.json({ error: "店舗が見つかりません" }, { status: 404 });
    if (!vendor.photo_use_allowed) {
      return NextResponse.json({ error: "写真の使用許可が記録されていません。先に許可を記録してください" }, { status: 403 });
    }

    const form = await request.formData();
    const main = form.get("main");
    const thumb = form.get("thumb");
    // サムネイルだけが届いたときは、全周写真の切り出し位置を直す保存（メインの写真は変えない）
    if (!(main instanceof Blob) && thumb instanceof Blob) {
      return replacePanoramaThumb({ adminClient, vendor, id, thumb, user, role, ip });
    }
    if (!(main instanceof Blob) || !(thumb instanceof Blob)) {
      return NextResponse.json({ error: "写真が送られていません" }, { status: 400 });
    }
    let image;
    let written;
    try {
      image = await prepareShopImage(main, thumb, form.get("kind"));
      written = await writeShopImage(adminClient, getR2(), id, image, LOG);
    } catch (error) {
      return failure(error);
    }
    const kind = image.kind;
    const result = await saveShopImage({
      adminClient,
      user,
      role,
      ip,
      id,
      shopName: vendor.shop_name,
      values: { shop_image_url: written.url, shop_image_kind: kind },
      details: kind === "panorama" ? "店舗写真（全周）を代理でアップロード" : "店舗写真を代理でアップロード",
    });
    if ("error" in result) return result.error;
    await written.finalize();

    // 画面が次の保存（updated_at による競合検知）で 409 にならないよう、新しい updated_at も返す
    return NextResponse.json({ ok: true, url: written.url, kind, updated_at: result.updatedAt });
  } catch {
    return NextResponse.json({ error: "写真を保存できませんでした" }, { status: 500 });
  }
}
