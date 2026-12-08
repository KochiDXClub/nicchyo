import { isAnalyticsCollectionEnabled } from "@/lib/analytics/collectionSettings.server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { MAX_SHOP_ID, MIN_SHOP_ID } from "@/lib/shops/route";
import { MAX_PUBLIC_VENDOR_ID } from "@/lib/shops/identity";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { SHOP_VIEW_SOURCES, type ShopViewSource } from "@/lib/analytics/shopViews";
import { isShopMember } from "@/lib/vendor/shopMembership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/analytics/shop-view  { shopId, source, prevShopId? }
 *
 * お店の詳細（地図のバナー・店舗ページ）が開かれたことを、出店者の「お店の分析」のために数える。
 * 保存するのは「どの出店者が・どこから・いつ」だけ。端末や IP などの個人を辿れる値は持たない。
 * prevShopId があれば、続けて開かれた 2 店の組も週ごとの件数として数える（開いた順番の全体は残さない）。
 * 出店者本人が自分のお店を開いた分は数えない。応答はいつも { ok: true }（数えたかどうかは分からない）。
 */
export async function POST(request: Request) {
  const originCheck = requireSameOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(request, {
    bucket: "analytics-shop-view",
    limit: 120,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  if (!(await isAnalyticsCollectionEnabled("shopViews"))) return NextResponse.json({ ok: true, skipped: true });

  const body = (await request.json().catch(() => null)) as { shopId?: unknown; source?: unknown; prevShopId?: unknown } | null;
  const shopId = body?.shopId;
  if (typeof shopId !== "number" || !Number.isInteger(shopId) || shopId < MIN_SHOP_ID || shopId > MAX_PUBLIC_VENDOR_ID) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const source: ShopViewSource = SHOP_VIEW_SOURCES.includes(body?.source as ShopViewSource)
    ? (body?.source as ShopViewSource)
    : "direct";
  // 直前に閲覧を送ったお店（任意）。無い・範囲外・今のお店と同じなら、組は数えない（古い端末も 400 にしない）
  const rawPrev = body?.prevShopId;
  const prevShopId =
    typeof rawPrev === "number" && Number.isInteger(rawPrev) && rawPrev >= MIN_SHOP_ID && rawPrev <= MAX_PUBLIC_VENDOR_ID && rawPrev !== shopId
      ? rawPrev
      : null;

  // 同じ IP から1つのお店を何度も数えさせない
  const perShopLimited = await enforceRateLimit(request, {
    bucket: "analytics-shop-view-per-shop",
    limit: 10,
    windowMs: 10 * 60 * 1000,
    keySuffix: String(shopId),
  });
  if (perShopLimited) return perShopLimited;

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const vendorId = await resolveVendorId(shopId);
  if (!vendorId) return NextResponse.json({ ok: true });

  const cookieStore = await cookies();
  const {
    data: { user },
  } = await createServerClient(cookieStore).auth.getUser();
  // 店舗のメンバー（代表者・招待されたメンバー）が自分のお店を開いた分は数えない。user.id は店舗の ID とは別物
  if (user && (await isShopMember(admin as unknown as SupabaseClient, user.id, vendorId))) {
    return NextResponse.json({ ok: true });
  }

  const { error } = await admin.from("shop_page_views").insert({ vendor_id: vendorId, source });
  if (error) {
    console.error("[shop-view] insert error:", error);
    return NextResponse.json({ error: "記録できませんでした" }, { status: 500 });
  }

  // 件数だけの表（日本時間の日 × 時 × 流入元）にも数える。失敗しても閲覧の記録は済んでいるので応答は変えない
  try {
    const { error: countError } = await admin.rpc("increment_shop_interest", { p_vendor_id: vendorId, p_source: source });
    if (countError) console.error("[shop-view] shop_interest_hourly error:", countError);
  } catch (e) {
    console.error("[shop-view] shop_interest_hourly error:", e);
  }

  // 同じタブで直前に閲覧を送ったお店との組を、週ごとの件数に数える（#1069 PR-5）。
  // 端末は同じお店を1回しか送らないので、A→B→A→C と開くと組は (A,B) と (B,C) になる。
  // 前のお店も、今のお店と同じ判定で出店者を決め、メンバーが自分のお店から移った分も数えない。
  // 失敗しても閲覧の記録は済んでいるので応答は変えない
  if (prevShopId !== null && (await isAnalyticsCollectionEnabled("shopPairs"))) {
    // 同じ IP から1つの組を何度も数えさせない（本物の訪問は、1タブで1つの組を高々1回しか作らない）。
    // 当たっても 429 にはせず、組だけを数えない
    const pairLimited = await enforceRateLimit(request, {
      bucket: "analytics-shop-pair",
      limit: 3,
      windowMs: 60 * 60 * 1000,
      keySuffix: `${Math.min(shopId, prevShopId)}-${Math.max(shopId, prevShopId)}`,
    });
    try {
      const prevVendorId = pairLimited ? null : await resolveVendorId(prevShopId);
      const ownPrevShop =
        prevVendorId && user ? await isShopMember(admin as unknown as SupabaseClient, user.id, prevVendorId) : false;
      if (prevVendorId && prevVendorId !== vendorId && !ownPrevShop) {
        const { error: pairError } = await admin.rpc("increment_shop_pair_weekly", {
          p_vendor_x: prevVendorId,
          p_vendor_y: vendorId,
        });
        if (pairError) console.error("[shop-view] shop_pair_weekly error:", pairError);
      }
    } catch (e) {
      console.error("[shop-view] shop_pair_weekly error:", e);
    }
  }
  return NextResponse.json({ ok: true });
}

/** 店番号から、計測する出店者を決める。数えない店番号なら null */
async function resolveVendorId(shopId: number): Promise<string | null> {
  // 店舗 ID（1000以上）だけを記録する。旧番号（場所の番号）は店舗を指さないので数えない
  if (shopId <= MAX_SHOP_ID) return null;
  // 匿名の RLS を通る店舗だけを計測する。
  const anon = createAnonClient();
  if (!anon) return null;
  const { data } = await anon.from("vendors").select("id").eq("public_shop_id", shopId).maybeSingle();
  return typeof data?.id === "string" ? data.id : null;
}
