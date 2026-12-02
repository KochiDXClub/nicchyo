import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type FieldMarker = { markerId: string; markerNumber: number | null };

/**
 * 現場登録で、店に紐づける出店位置（マーカー）の一覧。番号の順で返す。
 * 座標は返さない（店は座標を持たず、位置はマーカーが持つため、ここでは番号の選択だけに使う）。
 */
export async function GET() {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const { adminClient } = auth;

  const { data, error } = await adminClient.from("market_locations").select("id, store_number");
  if (error) return NextResponse.json({ error: "出店位置を取得できませんでした" }, { status: 500 });

  const markers: FieldMarker[] = (data ?? [])
    .map((row) => ({ markerId: row.id as string, markerNumber: (row.store_number as number | null) ?? null }))
    .sort((a, b) => (a.markerNumber ?? Infinity) - (b.markerNumber ?? Infinity));
  return NextResponse.json({ markers });
}
