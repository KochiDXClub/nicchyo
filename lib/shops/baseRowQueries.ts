import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows, type FetchAllRowsOptions } from "@/lib/supabase/fetchAllRows";
import type { Database } from "@/types/database.types";

/**
 * 店舗の基本データ（products / market_locations / location_assignments）の全件取得。
 * 地図（shopDb.ts）と AI 埋め込み同期（sync-embeddings）が同じ取り方をするため共通化している。
 * どちらも PostgREST の max_rows (1000) で黙って切り詰められないよう range ページングで読み切る。
 */

/**
 * image_url は地図の店舗バナーで商品の写真を出すため（埋め込み同期では使わない）。
 * sort_order・price は主な商品の一覧（lib/shops/productList.ts）を作るため
 */
export function fetchProductRows<T>(supabase: SupabaseClient<Database>, onRead?: FetchAllRowsOptions["onRead"]) {
  return fetchAllRows<T>(
    (from, to) =>
      supabase
        .from("products")
        .select("id, vendor_id, name, image_url, sort_order, price")
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    { onRead, label: "products" }
  );
}

export function fetchLocationRows<T>(supabase: SupabaseClient<Database>, onRead?: FetchAllRowsOptions["onRead"]) {
  return fetchAllRows<T>(
    (from, to) =>
      supabase
        .from("market_locations")
        .select("id, store_number, latitude, longitude, district, area_id, market_id, road_side, official_number, branch_number")
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    { onRead, label: "market_locations" }
  );
}

/** 市ごとの丁目（market_areas）。出店位置の area_id が指す先で、丁目の表記（label）を持つ */
export function fetchMarketAreaRows<T>(supabase: SupabaseClient<Database>, onRead?: FetchAllRowsOptions["onRead"]) {
  return fetchAllRows<T>(
    (from, to) =>
      supabase
        .from("market_areas")
        .select("id, label")
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    { onRead, label: "market_areas" }
  );
}

/**
 * 履歴が週ごとに溜まるテーブル。新しい週から読めば、万一打ち切られても落ちるのは古い行になる。
 * 利用側が「vendor ごとに最新の market_date を JS で選ぶ」設計のため、全行を返す。
 */
export function fetchAssignmentRows<T>(supabase: SupabaseClient<Database>, onRead?: FetchAllRowsOptions["onRead"]) {
  return fetchAllRows<T>(
    (from, to) =>
      supabase
        .from("location_assignments")
        .select("vendor_id, location_id, market_date")
        .order("market_date", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    { onRead, label: "location_assignments" }
  );
}
