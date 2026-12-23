import { NextRequest, NextResponse } from "next/server";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { loadStoryOccurrences } from "@/lib/story/occurrences.server";
import { isStoryId, STORY_PAGE_SIZE } from "@/lib/story/occurrences";
import { readPublicScheduleRollout } from "@/lib/market-schedule/rollout.server";
import { fetchPublicShopProfiles } from "@/app/(public)/map/services/shopCache";

export const dynamic = "force-dynamic";

// 近況フィードの取得上限（際限なくレスポンスが膨らむのを防ぐ）
const STORIES_LIMIT = 100;

type StoryRecord = {
  id: string;
  body: string | null;
  image_url: string;
  expires_at: string;
  created_at: string;
  vendor: { id: string; shop_name: string | null; shop_image_url: string | null } | null;
};

type AssignmentRecord = {
  vendor_id: string | null;
  market_date: string | null;
  market_locations:
    | { store_number: number | null }
    | { store_number: number | null }[]
    | null;
};


export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const market = params.get("market");
  const date = params.get("date");
  const content = params.get("content");
  const unassigned = params.get("unassigned") === "1";
  const paged = Boolean(market || date || content || unassigned);
  const rawOffset = params.get("offset") ?? "0";
  const offset = Number(rawOffset);
  const headers = privateNoStoreHeaders();
  if (!/^\d+$/.test(rawOffset) || !Number.isSafeInteger(offset) || offset > 1_000_000 ||
      (content !== null && !isStoryId(content)) ||
      ((market !== null || date !== null) && (!market || !isStoryId(market) || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || unassigned || content))) {
    return NextResponse.json({ error: "開催回または投稿の指定が正しくありません" }, { status: 400, headers });
  }

  try {
    if (params.get("options") === "1") {
      const { occurrences } = await loadStoryOccurrences({ futureOnly: true });
      return NextResponse.json({
        occurrences: occurrences.filter(({ status }) => status === "open" || status === "special"),
      }, { headers });
    }
    if (market && date) {
      const { occurrences } = await loadStoryOccurrences({ month: date.slice(0, 7) });
      if (!occurrences.some((entry) => entry.marketId === market && entry.date === date)) {
        return NextResponse.json({ error: "開催回が見つかりません" }, { status: 404, headers });
      }
    }
  } catch {
    return NextResponse.json({ error: "開催回を取得できませんでした" }, { status: 503, headers });
  }

  // 認証済み端末でも、一般公開のRLSで読み取る。
  const supabase = createAnonClient();
  if (!supabase) return NextResponse.json({ error: "データ取得に失敗しました" }, { status: 503, headers });

  // 公開切替の読み取りは投稿の取得と互いに依存しないので、先に始めて同時に待つ。
  // 参照できないときは null にし、古い場所番号へ戻さない
  const rolloutPromise = readPublicScheduleRollout().catch((): null => null);

  let storiesQuery = supabase
    .from("vendor_contents")
    .select(`
      id,
      body,
      image_url,
      expires_at,
      created_at,
      vendor:vendors!vendor_contents_vendor_id_fkey!inner (
        id,
        shop_name,
        shop_image_url
      )
    `, paged ? { count: "exact" } : {})
    .eq("status", "active")
    .eq("vendor.listing_status", "allowed")
    .not("image_url", "is", null)
    // 公開RLSで、従来投稿は31日、新規アーカイブ投稿は開催日から1年に制限する。
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (!paged) storiesQuery = storiesQuery.gte("created_at", new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString());
  if (market && date) storiesQuery = storiesQuery.eq("market_id", market).eq("market_date", date);
  if (unassigned) storiesQuery = storiesQuery.is("market_id", null);
  if (content) storiesQuery = storiesQuery.eq("id", content);
  const { data, count, error } = await (paged
    ? storiesQuery.range(offset, offset + STORY_PAGE_SIZE - 1)
    : storiesQuery.limit(STORIES_LIMIT));

  if (error) {
    return NextResponse.json({ error: "データ取得に失敗しました" }, { status: 500, headers });
  }

  const stories = (data ?? []) as unknown as StoryRecord[];

  // 公開切替後は店舗プロフィールの固定 ID を使用し、出店しない週も近況から店へ移動できる。
  // 旧表示中だけ location_assignments の最新の場所番号を使用する。
  const vendorIds = Array.from(
    new Set(stories.map((s) => s.vendor?.id).filter((v): v is string => !!v))
  );
  const storeNumberByVendor = new Map<string, number>();
  const rollout = await rolloutPromise;
  if (rollout === true && vendorIds.length > 0) {
    try {
      for (const shop of await fetchPublicShopProfiles()) if (shop.vendorId) storeNumberByVendor.set(shop.vendorId, shop.id);
    } catch { /* 投稿は返し、店舗へのリンクだけ非表示にする */ }
  } else if (rollout === false && vendorIds.length > 0) {
    const { data: assignments } = await supabase
      .from("location_assignments")
      .select("vendor_id, market_date, market_locations(store_number)")
      .in("vendor_id", vendorIds)
      .order("market_date", { ascending: false });
    for (const row of (assignments ?? []) as unknown as AssignmentRecord[]) {
      if (!row.vendor_id || storeNumberByVendor.has(row.vendor_id)) continue;
      const loc = Array.isArray(row.market_locations)
        ? row.market_locations[0]
        : row.market_locations;
      if (loc && typeof loc.store_number === "number") {
        storeNumberByVendor.set(row.vendor_id, loc.store_number);
      }
    }
  }

  const withStoreNumber = stories.map((s) => ({
    ...s,
    vendor: s.vendor
      ? { ...s.vendor, store_number: storeNumberByVendor.get(s.vendor.id) ?? null }
      : null,
  }));

  if (!paged) return NextResponse.json(withStoreNumber, { headers });
  const total = count ?? 0;
  const nextOffset = offset + withStoreNumber.length;
  return NextResponse.json({
    stories: withStoreNumber,
    total,
    nextOffset: withStoreNumber.length > 0 && nextOffset < total ? nextOffset : null,
  }, { headers });
}
