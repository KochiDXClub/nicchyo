import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { guardAdminWrite, UUID_RE } from "@/lib/admin/shopApiGuard";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { isMissingTableError } from "@/lib/admin/fieldShopLocation";
import { listAllAuthUsers } from "@/lib/auth/listAllUsers";
import { loadSharedMarketPlaces } from "@/lib/admin/marketPlaces.server";
import { loadShopAccountLinks } from "@/lib/admin/shopAccounts.server";
import { parseShopEdit, type ListingStatus } from "@/lib/admin/shopEdit";
import { createShopMapStatusResolver, type ShopMapStatus } from "@/lib/admin/shopMapStatus";
import { findSameNameShops } from "@/lib/admin/shopName";
import { fetchAllRows } from "@/lib/supabase/fetchAllRows";
import { fetchAssignmentRows, fetchLocationRows } from "@/lib/shops/baseRowQueries";
import { formatJstYmd } from "@/lib/utils/date";
import { readPublicMap } from "./[id]/location/publicPlacement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type AdminShop = {
  id: string;
  name: string;
  category: string;
  owner: string;
  email: string;
  status: "active" | "suspended";
  /** 掲載許可（pending=未取得 / allowed=許可済み / declined=断られた） */
  listingStatus: ListingStatus;
  /** 公開マップに出ているか・出ていない理由。確認できなかったときは null */
  mapStatus: ShopMapStatus;
  /** 店番。現場登録の記録があればそれ、無ければ地図上の区画の店番。無ければ null */
  storeNumber: number | null;
  /** 登録済み・旧配置の場所。複数の場所を持つ店舗では一つに決めつけない。 */
  places?: { storeNumber: number; address: string | null }[];
  /** 位置が決まっているか（現場で位置を記録した、または地図上の区画に置かれている） */
  hasLocation: boolean;
  /** 店舗写真があるか */
  hasPhoto: boolean;
  registeredDate: string;
};

type AssignmentRow = { vendor_id: string; location_id: string; market_date: string | null };
type LocationRow = { id: string; market_id: string; store_number: number | null };

export async function GET() {
  try {
    const auth = await requireAdminApi();
    if ("error" in auth) return auth.error;
    const { adminClient: serviceClient } = auth;

    // 公開マップの状態。取れなくても一覧は出す（「確認できません」と表示する）
    const publicMapPromise = readPublicMap().catch((error: unknown) => {
      console.error("[admin/shops] readPublicMap error:", error);
      return null;
    });

    // vendors + categories を取得
    const { data: vendorsData, error: vendorsError } = await serviceClient
      .from("vendors")
      .select("id, shop_name, created_at, listing_status, shop_image_url, categories(name)");

    if (vendorsError) {
      return NextResponse.json({ error: "Failed to fetch vendors" }, { status: 500 });
    }

    // 店主名は vendors から分離済み。管理画面は service_role のため
    // 公開設定にかかわらず全件取得できる。
    const { data: ownerProfilesData } = await serviceClient
      .from("vendor_owner_profiles")
      .select("vendor_id, owner_name");
    const ownerNameByVendorId = new Map<string, string>(
      (ownerProfilesData ?? [])
        .filter((row): row is { vendor_id: string; owner_name: string } => !!row.owner_name)
        .map((row) => [row.vendor_id, row.owner_name])
    );

    const vendors = Array.isArray(vendorsData) ? vendorsData : [];

    // 店番（現地で位置を決めたかの目印）。取れなくても一覧は出す
    const [assignmentsResult, locationsResult] = await Promise.all([
      fetchAssignmentRows<AssignmentRow>(serviceClient),
      fetchLocationRows<LocationRow>(serviceClient),
    ]);
    const { data: assignmentRows } = assignmentsResult;
    const { data: locationRows } = locationsResult;
    const storeNumberByLocation = new Map(locationRows.map((l) => [l.id, l.store_number]));
    const storeNumberByVendor = new Map<string, number>();
    // 新しい日付から並んでいるので、最初に見つかった行（最新の配置）を使う
    for (const a of assignmentRows) {
      const n = storeNumberByLocation.get(a.location_id);
      if (n != null && !storeNumberByVendor.has(a.vendor_id)) storeNumberByVendor.set(a.vendor_id, n);
    }

    const sharedPlaces = await loadSharedMarketPlaces(serviceClient as unknown as SupabaseClient);
    const placesByVendor = new Map<string, NonNullable<AdminShop["places"]>>();
    for (const place of sharedPlaces.values()) {
      for (const vendor of place.vendors) {
        const places = placesByVendor.get(vendor.id) ?? [];
        places.push({ storeNumber: place.storeNumber, address: place.address });
        placesByVendor.set(vendor.id, places);
      }
    }

    // 現場登録の記録（地図には反映していない）。店番が決まっていない新しい店舗も、位置を記録していれば「位置あり」
    const fieldRows = new Map<string, { store_number: number | null; latitude: number | null; marker_id: string | null }>();
    const fieldResult = await serviceClient.from("field_shop_locations").select("vendor_id, store_number, latitude, marker_id");
    if (fieldResult.error && !isMissingTableError(fieldResult.error)) {
      console.error("[admin/shops] field_shop_locations error:", fieldResult.error);
    }
    for (const row of fieldResult.data ?? []) fieldRows.set(row.vendor_id, row);

    const publicMap = await publicMapPromise;
    const resolveMapStatus =
      publicMap && !assignmentsResult.error && !locationsResult.error
        ? createShopMapStatusResolver(publicMap, assignmentRows, locationRows)
        : null;

    // 全 auth ユーザーを取得（banned_until でsuspended判定）
    // ページ途中で取得に失敗しても、それまでに取れた分は使う（一部の店舗情報が
    // 欠けるだけで、店舗一覧全体が空になるよりはましなため）
    const usersResult = await listAllAuthUsers(serviceClient);
    if (usersResult.error) {
      console.error("[admin/shops] listAllAuthUsers partial failure:", usersResult.error);
    }
    const allAuthUsers = usersResult.users;

    const authById = new Map(allAuthUsers.map((u) => [u.id, u]));

    // 店舗は、アカウントがなくても存在する（運営が先に作り、出店者があとから QR で紐づく）。
    // 代表者のアカウントは shop_members から引き、店舗の ID で auth.users を引かない
    const { links, error: linkError } = await loadShopAccountLinks(serviceClient as unknown as SupabaseClient);
    if (linkError) {
      // 失敗したのに続けると、全店舗が「未紐づけ」と表示されてしまう
      console.error("[admin/shops] loadShopAccountLinks error:", linkError);
      return NextResponse.json({ error: "店舗とアカウントの対応を取得できませんでした" }, { status: 500 });
    }

    const shops: AdminShop[] = vendors.map((vendor) => {
      const places = placesByVendor.get(vendor.id) ?? [];
      const ownerAccountId = links.ownerByVendor.get(vendor.id);
      const authUser = ownerAccountId ? authById.get(ownerAccountId) : undefined;
      const bannedUntil = authUser?.banned_until ? new Date(authUser.banned_until) : null;
      const isSuspended =
        bannedUntil !== null && !Number.isNaN(bannedUntil.getTime()) && bannedUntil > new Date();

      const field = fieldRows.get(vendor.id);
      const hasFieldRecord = field?.latitude != null || field?.marker_id != null || field?.store_number != null;

      const categoryName =
        vendor.categories && typeof vendor.categories === "object" && !Array.isArray(vendor.categories)
          ? (vendor.categories as { name: string | null }).name ?? "未分類"
          : Array.isArray(vendor.categories) && vendor.categories.length > 0
          ? (vendor.categories[0] as { name: string | null }).name ?? "未分類"
          : "未分類";

      return {
        id: vendor.id,
        name: vendor.shop_name ?? "名称未設定",
        category: categoryName,
        owner:
          ownerNameByVendorId.get(vendor.id) ??
          authUser?.email?.split("@")[0] ??
          (ownerAccountId ? "-" : "未紐づけ"),
        email: authUser?.email ?? "-",
        status: isSuspended ? "suspended" : "active",
        listingStatus: vendor.listing_status as ListingStatus,
        mapStatus:
          resolveMapStatus?.({
            id: vendor.id,
            listingStatus: vendor.listing_status as ListingStatus,
            hasFieldRecord,
          }) ?? null,
        storeNumber: places.length > 1 ? null : places[0]?.storeNumber ?? fieldRows.get(vendor.id)?.store_number ?? storeNumberByVendor.get(vendor.id) ?? null,
        places,
        hasLocation:
          places.length > 0 ||
          hasFieldRecord ||
          storeNumberByVendor.has(vendor.id),
        hasPhoto: !!vendor.shop_image_url,
        registeredDate: formatJstYmd(authUser?.created_at ?? vendor.created_at),
      };
    });

    return NextResponse.json({ shops });
  } catch {
    return NextResponse.json({ error: "Failed to load shops" }, { status: 500 });
  }
}

/**
 * 店舗の新規登録（現場登録）。住所録（2024年版）に無い店舗を、運営が現地で作る。
 * 店は、出店位置（マーカー）の紐づけ先だけを記録する。位置（座標）はマーカーが持つので、ここでは受け取らない。
 * 紐づけは任意（無くても店は作れる）。作った店舗は掲載許可が「未取得」（pending）なので、
 * 許可を取って「許可済み」にするまで来訪者には出ない。店番は DB が自動で振るので、ここでは決めない（変更不可）。
 */
export async function POST(request: Request) {
  try {
    const guard = await guardAdminWrite(request, { bucket: "admin-shop-create", limit: 60, json: true });
    if ("error" in guard) return guard.error;
    const { user, role, adminClient, ip } = guard.ctx;

    const body = guard.body as Record<string, unknown> | null;
    // 店名・カテゴリの検証は、代理編集と同じ規則を使う
    const parsed = parseShopEdit({ shop_name: body?.shop_name, category_id: body?.category_id ?? null });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { shop_name, category_id } = parsed.value.vendor;
    if (!shop_name) return NextResponse.json({ error: "店名を入力してください" }, { status: 400 });

    // 同じ名前の店が既にあれば、作らずに知らせる。別の店だと確かめた場合（confirm_duplicate）だけ作る
    if (body?.confirm_duplicate !== true) {
      const { data: existing, error: existingError } = await fetchAllRows<{ id: string; shop_name: string | null }>(
        (from, to) =>
          adminClient
            .from("vendors")
            .select("id, shop_name")
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: { id: string; shop_name: string | null }[] | null;
            error: { message: string } | null;
          }>,
        { label: "vendors(duplicate check)" }
      );
      if (existingError) return NextResponse.json({ error: "店名の確認ができませんでした" }, { status: 500 });
      const duplicates = findSameNameShops(
        shop_name,
        existing.map((v) => ({ id: v.id, name: v.shop_name ?? "" }))
      );
      if (duplicates.length > 0) {
        return NextResponse.json(
          {
            error: "同じ名前の店舗があります。確かめてから作ってください",
            duplicates: duplicates.map((d) => ({ id: d.id, name: d.name })),
          },
          { status: 409 },
        );
      }
    }

    // 紐づけ先の出店位置（任意）。あれば、店を作る前に存在を確かめる（無ければ何も作らない）
    const markerId = body?.marker_id ?? null;
    if (markerId !== null && (typeof markerId !== "string" || !UUID_RE.test(markerId))) {
      return NextResponse.json({ error: "出店位置（マーカー）が正しくありません" }, { status: 400 });
    }
    let markerNumber: number | null = null;
    if (markerId) {
      const { data: marker, error: markerError } = await adminClient
        .from("market_locations")
        .select("id, store_number")
        .eq("id", markerId)
        .maybeSingle();
      if (markerError) return NextResponse.json({ error: "店舗を作れませんでした" }, { status: 500 });
      if (!marker) return NextResponse.json({ error: "出店位置（マーカー）が見つかりません" }, { status: 404 });
      markerNumber = marker.store_number;
    }

    // 店の作成と紐づけは、DB の関数で1回の取引にする（どちらかが失敗したら全部戻る）
    const { data: createdId, error } = await adminClient.rpc("create_shop_with_marker", {
      p_shop_name: shop_name,
      p_category_id: category_id ?? null,
      p_marker_id: markerId,
      p_user_id: user.id,
    });
    if (error || !createdId) {
      if (error?.code === "P0002") return NextResponse.json({ error: "出店位置（マーカー）が見つかりません" }, { status: 404 });
      return NextResponse.json({ error: "店舗を作れませんでした" }, { status: 500 });
    }
    const created = { id: createdId as string };

    await logAdminAudit(
      adminClient,
      { id: user.id, email: user.email, role },
      {
        action: "shop_create",
        targetType: "vendor",
        targetId: created.id,
        targetName: shop_name.slice(0, 500),
        details: markerNumber !== null
          ? `現場登録で新規作成（掲載許可は未取得）。出店位置 ${markerNumber} に紐づけ`
          : "現場登録で新規作成（掲載許可は未取得）",
        ipAddress: ip,
      },
    );

    return NextResponse.json({ ok: true, id: created.id, markerId: markerId ?? null, markerNumber }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "店舗を作れませんでした" }, { status: 500 });
  }
}
