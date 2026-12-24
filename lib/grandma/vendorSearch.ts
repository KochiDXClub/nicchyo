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
import { sanitizeLikeKeyword, getCurrentSeasonInfo, haversineKm, isHiraganaOnly } from "./consultUtils";
import { toChomeLabel } from "@/lib/map/chomeLabel";
import { MAX_PUBLIC_VENDOR_ID, MIN_PUBLIC_VENDOR_ID } from "@/lib/shops/identity";
import { groupRowsByVendor, listedProducts } from "@/lib/shops/productList";
import { readPublicScheduleRollout } from "@/lib/market-schedule/rollout.server";
import { fetchPublicShopData } from "@/app/(public)/map/services/shopCache";

// 1回の相談の中で、候補の絞り込み・季節の候補・店の情報が同じ公開中の店舗データを使う。組み立てを繰り返さないよう共有する。
// React の cache は Route Handler では効かないので、リクエストごとに作る supabase クライアントを鍵にする
const publicShopDataByClient = new WeakMap<object, ReturnType<typeof fetchPublicShopData>>();
function loadPublicShopData(supabase: SupabaseClient<Database>) {
  let data = publicShopDataByClient.get(supabase);
  if (!data) {
    data = fetchPublicShopData();
    publicShopDataByClient.set(supabase, data);
  }
  return data;
}

/**
 * 公開切り替え後に、来訪者へ出してよい店（地図・店舗ページと同じ基準）の vendor_id。
 * 非公開の市にだけ登録した店は fetchPublicShopData の profiles に入らないので、ここに入らない（#1336）。
 * 公開切り替え前は市が日曜市だけなので絞らない（null）。
 */
async function readPublicVendorIds(supabase: SupabaseClient<Database>): Promise<Set<string> | null> {
  if (!(await readPublicScheduleRollout())) return null;
  const { profiles } = await loadPublicShopData(supabase);
  return new Set(profiles.flatMap((profile) => (profile.vendorId ? [profile.vendorId] : [])));
}

/**
 * 公開切り替え後に、次の日曜の地図に出ている店の vendor_id。fetchShopsByVendorIds が候補にする店と同じ。
 * 公開切り替え前は絞らない（null）。
 */
async function readPlacedVendorIds(supabase: SupabaseClient<Database>): Promise<Set<string> | null> {
  if (!(await readPublicScheduleRollout())) return null;
  const { shops } = await loadPublicShopData(supabase);
  return new Set(shops.flatMap((shop) => (shop.vendorId ? [shop.vendorId] : [])));
}

/** 類似度の順位を取る店の数。地図に出ている店に絞るのは取ったあとなので、全店ぶん取る（API が1回で返せる上限） */
const VENDOR_RANKING_LIMIT = 1000;
/** 1語で引く行数。取ったあとに絞るので、ここで切りすぎない */
const KEYWORD_MATCH_LIMIT = 300;
const CANDIDATE_LIMIT = 12;
/** 候補のうち、質問に近い順で埋める件数。残りは季節の商品がある店・説明文に語が出てくる店に空けておく */
const RANKED_CANDIDATE_LIMIT = 8;

export type VendorCandidates = {
  /** AI に渡す候補。質問に合いそうな順 */
  vendorIds: string[];
  /**
   * AI がお店を選ばなかったときにも、おすすめに出してよい店（商品名・店名・カテゴリーに語が当たった店と、季節の商品がある店）。
   * 類似度の高さと説明文だけの一致は数えない。関係のない店も当たるので、「見当たらん」という答えの下に並んでしまう
   */
  confidentVendorIds: Set<string>;
  /**
   * 質問の語が、地図に出ている店の商品名・店名・カテゴリーに出てくるか。お店を探す質問かどうかの判定に使う。
   * 相談の対象の店の名前（targetShopName）は数えない。数えると「支払い方法は？」のような質問でも必ず真になり、ほかの店が混ざる
   */
  hasNamedMatch: boolean;
  /** 候補が出ないときの切り分け用。ベクトルが入っている店の数と、地図に出ている店の数（公開切り替え前は null） */
  stats: { embedded: number; placed: number | null };
};

/**
 * 地図に出ている店を、質問に近い順に並べる（相談と回り方プランで共通）。
 *
 * 地図に出ていない店は、上位を選ぶ前に外す。選んだあとに外すと、次の日曜の配置が少ない週は
 * 上位がほとんど消えて、合う店があっても候補が0件になる。
 */
export async function fetchVendorRanking(supabase: SupabaseClient<Database>, embedding: number[] | null) {
  const [placed, { data, error }] = await Promise.all([
    readPlacedVendorIds(supabase),
    embedding
      ? supabase
          .rpc("match_vendor_embeddings", {
            query_embedding: embedding as unknown as string,
            match_count: VENDOR_RANKING_LIMIT,
            // 基準値では切らず、順位で選ぶ。類似度の高さは質問の言い回しで変わり（「お店」を含むと全店が上がり、
            // 「甘いものが食べたい」は合う店でも 0.35 前後）、1つの値では合う店と合わない店を分けられない
            match_threshold: 0,
          })
          .returns<{ vendor_id: string; similarity: number }[]>()
      : { data: [], error: null },
  ]);
  // 失敗しても季節・キーワードの候補で続けるが、黙っておすすめの質が落ちないようログに残す
  if (error) console.error("[vendorSearch] match_vendor_embeddings failed:", error.message);
  const rows = Array.isArray(data) ? data : [];
  return {
    ranking: rows.filter((row) => !placed || placed.has(row.vendor_id)),
    embedded: rows.length,
    placed,
  };
}

/** 語が店名・商品名・カテゴリー・公開中の出店者名に出てくる店（named）と、説明文にだけ出てくる店（mentioned） */
async function fetchVendorsByWord(supabase: SupabaseClient<Database>, word: string) {
  const pattern = `%${word}%`;
  const searchesDescription = !isHiraganaOnly(word);
  const [vendorResult, ownerResult, productResult, categoryResult] = await Promise.all([
    supabase
      .from("vendors")
      .select("id, shop_name")
      .or(
        ["shop_name", ...(searchesDescription ? ["strength", "style"] : [])]
          .map((column) => `${column}.ilike.${pattern}`)
          .join(",")
      )
      .limit(KEYWORD_MATCH_LIMIT),
    // 「〇〇さんのお店」のような聞き方に応えるため氏名でも候補を引くが、
    // 公開設定された氏名だけを対象にする。
    // このクライアントは service_role で RLS をバイパスするため is_public を明示する。
    supabase
      .from("vendor_owner_profiles")
      .select("vendor_id")
      .eq("is_public", true)
      .ilike("owner_name", pattern)
      .limit(KEYWORD_MATCH_LIMIT),
    supabase.from("products").select("vendor_id").ilike("name", pattern).limit(KEYWORD_MATCH_LIMIT),
    supabase.from("categories").select("id").ilike("name", pattern).limit(5),
  ]);

  const named = new Set<string>();
  const mentioned = new Set<string>();
  (vendorResult.data ?? []).forEach((row) => {
    if (!row.id) return;
    const inName = (row.shop_name ?? "").toLowerCase().includes(word.toLowerCase());
    (inName ? named : mentioned).add(row.id);
  });
  [...(ownerResult.data ?? []), ...(productResult.data ?? [])].forEach((row) => {
    if (row.vendor_id) named.add(row.vendor_id);
  });

  const categoryIds = (categoryResult.data ?? []).map((row) => row.id).filter(Boolean);
  if (categoryIds.length > 0) {
    const { data: categoryVendors } = await supabase
      .from("vendors")
      .select("id")
      .in("category_id", categoryIds)
      .limit(KEYWORD_MATCH_LIMIT);
    (categoryVendors ?? []).forEach((row) => {
      if (row.id) named.add(row.id);
    });
  }
  return { named, mentioned };
}

/**
 * 質問に合いそうな店を、AI に渡す順に並べて返す。
 *
 * 1. 質問の語が商品名・店名・カテゴリーに出てくる店（当たった語が多い順、同じなら類似度の順）
 * 2. 類似度の順
 * 3. 季節の商品がある店、説明文に語が出てくる店（残りの枠）
 *
 * どの段でも、地図に出ていない店は入れない（理由は fetchVendorRanking）。
 */
export async function fetchCandidateVendorIds(
  supabase: SupabaseClient<Database>,
  keywords: string[],
  targetShopName: string | null,
  embedding: number[] | null,
  seasonalVendorIds: string[] = []
): Promise<VendorCandidates> {
  const searchWords = [...new Set([...(targetShopName ? [targetShopName] : []), ...keywords])]
    .map(sanitizeLikeKeyword)
    .filter(Boolean)
    .slice(0, 5);

  const [{ ranking, embedded, placed }, matches] = await Promise.all([
    fetchVendorRanking(supabase, embedding),
    Promise.all(searchWords.map((word) => fetchVendorsByWord(supabase, word))),
  ]);
  const isVisible = (vendorId: string) => !placed || placed.has(vendorId);

  const matchedWords = new Map<string, number>();
  matches.forEach(({ named }) =>
    named.forEach((vendorId) => matchedWords.set(vendorId, (matchedWords.get(vendorId) ?? 0) + 1))
  );
  // 類似度の順に並べた全店（ベクトルがまだ無い店は後ろ）を、当たった語の数で並べ直す。sort は同順位の並びを保つ
  const ranked = [...new Set([...ranking.map((row) => row.vendor_id), ...matchedWords.keys()])]
    .filter(isVisible)
    .sort((a, b) => (matchedWords.get(b) ?? 0) - (matchedWords.get(a) ?? 0));
  const others = [...seasonalVendorIds, ...matches.flatMap(({ mentioned }) => [...mentioned])].filter(isVisible);
  const targetWord = targetShopName ? sanitizeLikeKeyword(targetShopName) : null;

  return {
    vendorIds: [
      ...new Set([...ranked.slice(0, RANKED_CANDIDATE_LIMIT), ...others, ...ranked]),
    ].slice(0, CANDIDATE_LIMIT),
    confidentVendorIds: new Set([...matchedWords.keys(), ...seasonalVendorIds]),
    hasNamedMatch: matches.some(
      ({ named }, index) => searchWords[index] !== targetWord && [...named].some(isVisible)
    ),
    stats: { embedded, placed: placed?.size ?? null },
  };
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
  const publicVendorIds = await readPublicVendorIds(supabase);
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
    ? new Map((await loadPublicShopData(supabase)).shops.flatMap((shop) => (shop.vendorId ? [[shop.vendorId, shop] as const] : [])))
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

      // 店の ID は地図と同じ店舗 ID（1000以上）。場所の番号を ID にすると、お気に入り・共有で別の店を指す
      const publicId = placed?.id ?? vendor.public_shop_id;
      if (publicId == null || publicId < MIN_PUBLIC_VENDOR_ID) return null;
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

/** 店舗 ID（1000以上）で店を引く。場所の番号（旧番号）は店を指さないので null */
export async function fetchShopByPublicId(
  supabase: SupabaseClient<Database>,
  shopId: number
): Promise<Shop | null> {
  if (!Number.isSafeInteger(shopId) || shopId < MIN_PUBLIC_VENDOR_ID || shopId > MAX_PUBLIC_VENDOR_ID) return null;
  const { data } = await supabase.from("vendors").select("id").eq("public_shop_id", shopId).limit(1);
  const vendorId = data?.[0]?.id;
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
