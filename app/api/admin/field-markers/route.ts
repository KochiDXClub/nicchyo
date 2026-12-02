import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { fetchAllRows } from "@/lib/supabase/fetchAllRows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type FieldMarker = { markerId: string; marketId: string; markerNumber: number | null };
export type FieldMarket = { id: string; name: string };

type MarkerRow = { id: string; market_id: string; store_number: number | null };

/**
 * 現場登録で、店に紐づける出店位置（マーカー）と、その市の一覧。
 * 市は一覧の先頭で選び、出店位置はその市のものだけに絞って選ぶ（番号の順。番号なしは末尾）。
 * 座標は返さない（店は座標を持たず、位置はマーカーが持つため、ここでは番号の選択だけに使う）。
 */
export async function GET() {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const { adminClient } = auth;

  const [markerResult, marketResult] = await Promise.all([
    fetchAllRows<MarkerRow>(
      (from, to) =>
        adminClient
          .from("market_locations")
          .select("id, market_id, store_number")
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{ data: MarkerRow[] | null; error: { message: string } | null }>,
      { label: "market_locations" }
    ),
    adminClient.from("markets").select("id, name").order("slug", { ascending: true }),
  ]);
  if (markerResult.error || marketResult.error) {
    return NextResponse.json({ error: "出店位置を取得できませんでした" }, { status: 500 });
  }

  const markets: FieldMarket[] = (marketResult.data ?? []).map((m) => ({ id: m.id as string, name: m.name as string }));
  const markers: FieldMarker[] = markerResult.data
    .map((row) => ({ markerId: row.id, marketId: row.market_id, markerNumber: row.store_number ?? null }))
    .sort(compareMarkerNumber);
  return NextResponse.json({ markets, markers });
}

/** 番号の昇順。番号がないもの同士・片方だけ番号がないものも安全に並べる（NaN を返さない）。 */
export function compareMarkerNumber(a: FieldMarker, b: FieldMarker): number {
  if (a.markerNumber == null && b.markerNumber == null) return 0;
  if (a.markerNumber == null) return 1;
  if (b.markerNumber == null) return -1;
  return a.markerNumber - b.markerNumber;
}
