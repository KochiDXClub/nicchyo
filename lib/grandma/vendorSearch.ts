import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { Shop } from "@/app/(public)/map/data/shops";
import type {
  VendorRow,
  ProductRow,
  LocationRow,
  AssignmentRow,
  ActiveContentRow,
  SeasonalProductRow,
} from "./types";
import { sanitizeLikeKeyword, getCurrentSeasonInfo, haversineKm } from "./consultUtils";
import { toChomeLabel } from "@/lib/map/chomeLabel";
import { groupRowsByVendor, listedProducts } from "@/lib/shops/productList";
import { readPublicScheduleRollout } from "@/lib/market-schedule/rollout.server";
import { fetchPublicShopData } from "@/app/(public)/map/services/shopCache";

// 1回の相談の中で、季節の候補と店の情報の両方が公開中の店舗データを使う。組み立てを2回しないよう共有する
const loadPublicShopData = cache(() => fetchPublicShopData());

/**
 * 公開切り替え後に、来訪者へ出してよい店（地図・店舗ページと同じ基準）の vendor_id。
 * 非公開の市にだけ登録した店は fetchPublicShopData の profiles に入らないので、ここに入らない（#1336）。
 * 公開切り替え前は市が日曜市だけなので絞らない（null）。
 */
async function readPublicVendorIds(): Promise<Set<string> | null> {
  if (!(await readPublicScheduleRollout())) return null;
  const { profiles } = await loadPublicShopData();
  return new Set(profiles.flatMap((profile) => (profile.vendorId ? [profile.vendorId] : [])));
}

export async function fetchCandidateVendorIds(
  supabase: SupabaseClient<Database>,
  keywords: string[],
  targetShopName: string | null,
  embedding: number[] | null,
  seasonalVendorIds: string[] = []
): Promise<string[]> {
  const vendorIds = new Set<string>();
  seasonalVendorIds.forEach((vendorId) => {
    if (vendorId) vendorIds.add(vendorId);
  });
  const searchWords = [...new Set([...(targetShopName ? [targetShopName] : []), ...keywords])]
    .map(sanitizeLikeKeyword)
    .filter(Boolean)
    .slice(0, 5);

  // Run all keyword searches in parallel to avoid N+1 sequential queries
  await Promise.all(
    searchWords.map(async (word) => {
      const [vendorResult, ownerResult, productResult, categoryResult] = await Promise.all([
        supabase
          .from("vendors")
          .select("id")
          .or(
            [
              `shop_name.ilike.%${word}%`,
              `strength.ilike.%${word}%`,
              `style.ilike.%${word}%`,
            ].join(",")
          )
          .limit(8),
        // 「〇〇さんのお店」のような聞き方に応えるため氏名でも候補を引くが、
        // 公開設定された氏名だけを対象にする。
        // このクライアントは service_role で RLS をバイパスするため is_public を明示する。
        supabase
          .from("vendor_owner_profiles")
          .select("vendor_id")
          .eq("is_public", true)
          .ilike("owner_name", `%${word}%`)
          .limit(8),
        supabase
          .from("products")
          .select("vendor_id")
          .ilike("name", `%${word}%`)
          .limit(10),
        supabase
          .from("categories")
          .select("id")
          .ilike("name", `%${word}%`)
          .limit(5),
      ]);

      (vendorResult.data ?? []).forEach((row) => {
        if (row.id) vendorIds.add(row.id);
      });
      (ownerResult.data ?? []).forEach((row) => {
        if (row.vendor_id) vendorIds.add(row.vendor_id);
      });
      (productResult.data ?? []).forEach((row) => {
        if (row.vendor_id) vendorIds.add(row.vendor_id);
      });

      const categoryIds = (categoryResult.data ?? []).map((row) => row.id).filter(Boolean);
      if (categoryIds.length > 0) {
        const { data: categoryVendors } = await supabase
          .from("vendors")
          .select("id")
          .in("category_id", categoryIds)
          .limit(8);
        (categoryVendors ?? []).forEach((row) => {
          if (row.id) vendorIds.add(row.id);
        });
      }
    })
  );

  // ベクトル一致（類似度の高い順）を先頭に置く。季節・キーワードの一致を先に積むと、
  // 季節の質問では上限12件がそれで埋まり、意味の近い店が丸ごと切られる（#862）
  const embeddingVendorIds: string[] = [];
  if (embedding) {
    const { data: embeddingMatches, error: embeddingError } = await supabase
      .rpc("match_vendor_embeddings", {
        query_embedding: embedding as unknown as string,
        match_count: 8,
        match_threshold: 0.45,
      })
      .returns<{ vendor_id: string; similarity: number }[]>();
    // 失敗しても季節・キーワードの候補で続けるが、黙っておすすめの質が落ちないようログに残す
    if (embeddingError) console.error("[vendorSearch] match_vendor_embeddings failed:", embeddingError.message);
    if (Array.isArray(embeddingMatches)) {
      embeddingMatches.forEach((row) => {
        if (row.vendor_id) embeddingVendorIds.push(row.vendor_id);
      });
    }
  }

  return Array.from(new Set([...embeddingVendorIds, ...vendorIds])).slice(0, 12);
}

export async function fetchSeasonalProductContext(
  supabase: SupabaseClient<Database>,
  seasonId: number
): Promise<SeasonalProductRow[]> {
  const { data: productSeasonRows } = await supabase
    .from("product_seasons")
    .select("product_id, season_id")
    .eq("season_id", seasonId)
    .limit(24);

  const productIds = (productSeasonRows ?? [])
    .map((row) => row.product_id)
    .filter((value): value is string => !!value);
  if (productIds.length === 0) return [];

  const { data: productsData } = await supabase
    .from("products")
    .select("id, vendor_id, name")
    .in("id", productIds);
  // 非公開の市にだけ登録した店の名前・商品を、にちよさんの回答の材料に入れない（#1336）。
  // この一覧は店舗候補（fetchShopsByVendorIds）を通らずに、店名と商品名がそのままプロンプトに載る
  const publicVendorIds = await readPublicVendorIds();
  const products = (Array.isArray(productsData) ? productsData : []).filter(
    (row) => !publicVendorIds || (!!row.vendor_id && publicVendorIds.has(row.vendor_id))
  );
  if (products.length === 0) return [];

  const vendorIds = Array.from(
    new Set(
      products
        .map((row) => row.vendor_id)
        .filter((value): value is string => !!value)
    )
  );
  const { data: vendorsData } =
    vendorIds.length > 0
      ? await supabase
          .from("vendors")
          .select("id, shop_name")
          .in("id", vendorIds)
          // service_role は RLS を通らないので、掲載の許可がない店舗を明示的に除く
          .eq("listing_status", "allowed")
      : { data: [] as { id: string; shop_name: string | null }[] };

  const vendorNameById = new Map<string, string>();
  (vendorsData ?? []).forEach((row) => {
    if (row.id) {
      vendorNameById.set(row.id, row.shop_name ?? "");
    }
  });

  const seasonName = getCurrentSeasonInfo().seasonName;
  return products
    .map((row) => {
      // 許可済みの店舗の商品だけ（vendorNameById は許可済みの店舗だけを持つ）
      if (!row.vendor_id || !row.name || !vendorNameById.has(row.vendor_id)) return null;
      return {
        vendorId: row.vendor_id,
        shopName: vendorNameById.get(row.vendor_id) ?? "",
        productName: row.name,
        seasonName,
      } satisfies SeasonalProductRow;
    })
    .filter((row): row is SeasonalProductRow => row !== null)
    .slice(0, 12);
}

export async function fetchShopsByVendorIds(
  supabase: SupabaseClient<Database>,
  vendorIds: string[]
): Promise<Shop[]> {
  if (vendorIds.length === 0) return [];

  // 公開切り替え後は、地図と同じ固定の店舗 ID を返す（店番を ID にすると、お気に入り・共有で別店を指す）。
  // 公開設定を確認できないときは、旧番号へ戻さず失敗させる（一時的な失敗で別店舗の ID を返さないため）。
  const publicRollout = await readPublicScheduleRollout();
  // 公開切り替え後は、地図に次の日曜の配置として出ている店舗だけを使う（地図と同じ解決）。旧配置は見ない。
  const placedByVendor = publicRollout
    ? new Map((await loadPublicShopData()).shops.flatMap((shop) => (shop.vendorId ? [[shop.vendorId, shop] as const] : [])))
    : null;

  const [
    { data: vendorsData },
    { data: productsData },
    { data: assignmentsData },
    { data: activeContentsData },
  ] = await Promise.all([
    supabase
      .from("vendors")
      .select(
        "id, public_shop_id, shop_name, strength, style, style_tags, category_id, categories(name), payment_methods, rain_policy, schedule"
      )
      .in("id", vendorIds)
      // このクライアントは service_role で RLS を通らない。掲載の許可がない店舗は、AI の回答にも出さない
      .eq("listing_status", "allowed"),
    supabase.from("products").select("vendor_id, name, sort_order, price").in("vendor_id", vendorIds),
    supabase
      .from("location_assignments")
      .select("vendor_id, location_id, market_date")
      .in("vendor_id", vendorIds),
    supabase
      .from("vendor_contents")
      .select("vendor_id, body, image_url, expires_at, created_at")
      .in("vendor_id", vendorIds)
      // service_role は RLS を通らないので、運営が非表示・削除にした投稿を明示的に除く（地図の fetchActiveContentRows と同じ条件）
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  ]);

  const vendors = Array.isArray(vendorsData) ? (vendorsData as unknown as VendorRow[]) : [];
  const products = Array.isArray(productsData) ? (productsData as ProductRow[]) : [];
  const assignments = Array.isArray(assignmentsData)
    ? (assignmentsData as AssignmentRow[])
    : [];
  const activeContents = Array.isArray(activeContentsData)
    ? (activeContentsData as ActiveContentRow[])
    : [];

  const latestAssignmentByVendor = new Map<string, AssignmentRow>();
  assignments.forEach((row) => {
    if (!row.vendor_id || !row.location_id) return;
    const current = latestAssignmentByVendor.get(row.vendor_id);
    if (!current) {
      latestAssignmentByVendor.set(row.vendor_id, row);
      return;
    }
    const currentDate = current.market_date ? new Date(current.market_date) : null;
    const nextDate = row.market_date ? new Date(row.market_date) : null;
    if (!currentDate || (nextDate && nextDate > currentDate)) {
      latestAssignmentByVendor.set(row.vendor_id, row);
    }
  });

  const locationIds = Array.from(
    new Set(
      Array.from(latestAssignmentByVendor.values())
        .map((row) => row.location_id)
        .filter((value): value is string => !!value)
    )
  );

  const { data: locationsData } =
    locationIds.length > 0
      ? await supabase
          .from("market_locations")
          .select("id, store_number, latitude, longitude, district")
          .in("id", locationIds)
      : { data: [] as LocationRow[] };

  const locations = Array.isArray(locationsData) ? (locationsData as LocationRow[]) : [];

  // 主な商品（名前・並び順・値段）は products の行が正本（sort_order のある行）
  const productRowsByVendor = groupRowsByVendor(products);

  const activeContentsByVendor = new Map<string, ActiveContentRow[]>();
  activeContents.forEach((row) => {
    if (!row.vendor_id) return;
    const list = activeContentsByVendor.get(row.vendor_id) ?? [];
    list.push(row);
    activeContentsByVendor.set(row.vendor_id, list);
  });

  const locationById = new Map<string, LocationRow>();
  locations.forEach((row) => {
    if (row.id) locationById.set(row.id, row);
  });

  return vendors
    .map((vendor): Shop | null => {
      const placed = placedByVendor?.get(vendor.id);
      let storeNumber: number;
      let lat: number;
      let lng: number;
      let chome: Shop["chome"];
      if (placedByVendor) {
        // 次の日曜に地図で配置されていない店舗は、AI の候補にしない（位置を推測しない）
        if (!placed) return null;
        storeNumber = placed.position;
        lat = placed.lat;
        lng = placed.lng;
        chome = placed.chome;
      } else {
        const assignment = latestAssignmentByVendor.get(vendor.id);
        if (!assignment?.location_id) return null;
        const location = locationById.get(assignment.location_id);
        if (!location) return null;
        storeNumber = Number(location.store_number ?? 0);
        if (!Number.isFinite(storeNumber) || storeNumber <= 0) return null;
        lat = Number(location.latitude ?? 0);
        lng = Number(location.longitude ?? 0);
        chome = toChomeLabel(location.district);
      }

      const catRaw = vendor.categories;
      const joinedCategoryName = Array.isArray(catRaw)
        ? (catRaw[0]?.name ?? null)
        : ((catRaw as { name: string | null } | null)?.name ?? null);
      const listed = listedProducts(productRowsByVendor.get(vendor.id) ?? []);
      const scheduleStr = (vendor.schedule ?? []).join("、");
      const contents = activeContentsByVendor.get(vendor.id) ?? [];
      const activePosts =
        contents.length > 0
          ? contents.map((content) => ({
              text: content.body ?? "",
              imageUrl: content.image_url ?? undefined,
              expiresAt: content.expires_at,
              createdAt: content.created_at,
            }))
          : undefined;
      const activePost = activePosts?.[0];

      const publicId = placed
        ? placed.id
        : publicRollout && Number.isSafeInteger(vendor.public_shop_id) && (vendor.public_shop_id ?? 0) >= 1000
          ? (vendor.public_shop_id as number)
          : storeNumber;
      return {
        id: publicId,
        vendorId: vendor.id,
        name: vendor.shop_name ?? "",
        // AI の文脈に個人名は載せない（プロンプトにも埋め込みにも出さない）
        ownerName: "",
        category: joinedCategoryName ?? "",
        categoryId: vendor.category_id ?? undefined,
        products: listed.names,
        productPrices: listed.names.length > 0 ? listed.prices : undefined,
        description: "",
        stallStyle: vendor.style ?? undefined,
        stallStyleTags:
          (vendor.style_tags ?? []).length > 0
            ? (vendor.style_tags as string[])
            : undefined,
        schedule: scheduleStr,
        message: undefined,
        shopStrength: vendor.strength ?? undefined,
        paymentMethods: (vendor.payment_methods ?? []) as string[],
        rainPolicy: vendor.rain_policy ?? undefined,
        activePosts,
        activePost,
        position: storeNumber,
        lat,
        lng,
        chome,
      };
    })
    .filter((shop): shop is Shop => shop !== null)
    // 呼び出し側は関連度の高い順に vendorIds を渡すので、その順を保つ（店番順にすると
    // 先頭N件が「店番の小さい店」になる #862）
    .sort((a, b) => vendorIds.indexOf(a.vendorId ?? "") - vendorIds.indexOf(b.vendorId ?? ""));
}

export async function fetchShopByStoreNumber(
  supabase: SupabaseClient<Database>,
  storeNumber: number
): Promise<Shop | null> {
  const { data: locationsData } = await supabase
    .from("market_locations")
    .select("id")
    .eq("store_number", storeNumber)
    .limit(1);
  const locationId = locationsData?.[0]?.id;
  if (!locationId) return null;

  const { data: assignmentsData } = await supabase
    .from("location_assignments")
    .select("vendor_id, market_date")
    .eq("location_id", locationId)
    .order("market_date", { ascending: false })
    .limit(1);
  const vendorId = assignmentsData?.[0]?.vendor_id;
  if (!vendorId) return null;

  const shops = await fetchShopsByVendorIds(supabase, [vendorId]);
  return shops[0] ?? null;
}

/** 名前で店を探すときに引く件数。公開できない店に当たっても、公開中の店が残るだけの数 */
const SHOP_NAME_MATCH_LIMIT = 5;

export async function fetchShopByName(
  supabase: SupabaseClient<Database>,
  shopName: string
): Promise<Shop | null> {
  const keyword = sanitizeLikeKeyword(shopName);
  if (!keyword) return null;
  // 1件だけ引くと、非公開の市にだけいる店や掲載の許可がない店に当たったとき、公開中の同じ名前の店が
  // 見つからなくなる。少し多めに引き、来訪者に出せる店（fetchShopsByVendorIds が絞る）の先頭を使う（#1336）
  const { data } = await supabase
    .from("vendors")
    .select("id")
    .ilike("shop_name", `%${keyword}%`)
    .limit(SHOP_NAME_MATCH_LIMIT);
  const byName = await fetchShopsByVendorIds(supabase, (data ?? []).map((row) => row.id).filter(Boolean));
  if (byName[0]) return byName[0];

  // 屋号で見つからなければ、公開設定された出店者名でも探す
  const { data: ownerData } = await supabase
    .from("vendor_owner_profiles")
    .select("vendor_id")
    .eq("is_public", true)
    .ilike("owner_name", `%${keyword}%`)
    .limit(SHOP_NAME_MATCH_LIMIT);
  const vendorIds = (ownerData ?? []).map((row) => row.vendor_id).filter((value): value is string => !!value);
  const byOwner = await fetchShopsByVendorIds(supabase, vendorIds);
  return byOwner[0] ?? null;
}

export function summarizeShops(shops: Shop[], limit = 6) {
  if (shops.length === 0) return "該当なし";
  return shops
    .slice(0, limit)
    .map((shop) => {
      const priceEntries = Object.entries(shop.productPrices ?? {}).filter(
        ([, price]) => price != null
      );
      const parts = [
        `id:${shop.id}`,
        shop.name ? `name:${shop.name}` : null,
        shop.category ? `category:${shop.category}` : null,
        shop.products.length > 0 ? `products:${shop.products.join(" / ")}` : null,
        priceEntries.length > 0
          ? `prices:${priceEntries.map(([name, price]) => `${name}=${price}円`).join(", ")}`
          : null,
        shop.shopStrength ? `strength:${shop.shopStrength}` : null,
        shop.stallStyle ? `style:${shop.stallStyle}` : null,
        (shop.stallStyleTags?.length ?? 0) > 0
          ? `style_tags:${shop.stallStyleTags!.join(" / ")}`
          : null,
        shop.schedule ? `schedule:${shop.schedule}` : null,
        (shop.paymentMethods?.length ?? 0) > 0
          ? `payment:${shop.paymentMethods!.join(" / ")}`
          : null,
        shop.rainPolicy ? `rain_policy:${shop.rainPolicy}` : null,
        // 出店者本人の最新投稿（有効期限内）。今この場での一番具体的な情報になりやすい。
        shop.activePost?.text ? `latest_post:${shop.activePost.text}` : null,
      ].filter(Boolean);
      return parts.join(" | ");
    })
    .join("\n");
}

export function sortShopIdsByDistance(
  ids: number[],
  shops: Shop[],
  location: { lat: number; lng: number } | null
) {
  if (!location) return ids;
  return [...ids]
    .map((id) => {
      const shop = shops.find((candidate) => candidate.id === id);
      if (!shop) return { id, distance: Number.POSITIVE_INFINITY };
      return {
        id,
        distance: haversineKm(location, { lat: shop.lat, lng: shop.lng }),
      };
    })
    .sort((a, b) => a.distance - b.distance)
    .map((item) => item.id);
}

/** 「このへん」の相談で、AI に渡す範囲内の店の上限（プロンプトが長くなりすぎないように） */
export const AREA_CANDIDATE_LIMIT = 15;

/**
 * 範囲内の店を、質問に合う順に並べる。
 * 質問で引けた店（rankedVendorIds の順）を先に、残りは来訪者が渡した順（範囲の中心から近い順）で足す。
 */
export function rankAreaVendorIds(
  areaVendorIds: string[],
  rankedVendorIds: string[],
  limit: number = AREA_CANDIDATE_LIMIT
): string[] {
  const inArea = new Set(areaVendorIds);
  const matched = rankedVendorIds.filter((id) => inArea.has(id));
  return Array.from(new Set([...matched, ...areaVendorIds])).slice(0, limit);
}

/**
 * 地図の店 ID（来訪者が地図で選んだ範囲の店）を、AI の候補に使う店に直す。
 * ID は地図と同じデータ（fetchPublicShopData）で引くので、地図に出ていない店は入らない。
 */
export async function fetchAreaShops(
  supabase: SupabaseClient<Database>,
  mapShopIds: number[],
  rankedVendorIds: string[]
): Promise<Shop[]> {
  if (mapShopIds.length === 0) return [];
  const { shops } = await fetchPublicShopData();
  const vendorIdByShopId = new Map(
    shops.flatMap((shop) => (shop.vendorId ? [[shop.id, shop.vendorId] as const] : []))
  );
  const areaVendorIds = mapShopIds.flatMap((id) => {
    const vendorId = vendorIdByShopId.get(id);
    return vendorId ? [vendorId] : [];
  });
  return fetchShopsByVendorIds(supabase, rankAreaVendorIds(areaVendorIds, rankedVendorIds));
}
