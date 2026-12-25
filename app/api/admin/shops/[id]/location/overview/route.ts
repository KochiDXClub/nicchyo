import { chomeLabelOfLocation } from "@/lib/map/chomeLabel";
import { publicPlacement } from "../publicPlacement";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { UUID_RE } from "@/lib/admin/shopApiGuard";
import { fetchAllRows } from "@/lib/supabase/fetchAllRows";
import { formatMarkerCode } from "@/lib/market/markerCode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LocationRow = { id: string; market_id: string; store_number: number; area_id: string | null; marker_no: number | null; district: string | null };

/** 現場確認と公開マップの表示を分けて返す。 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const { adminClient } = auth;

  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const [locations, assignments, field, markets, areas] = await Promise.all([
    fetchAllRows<LocationRow>((from, to) => adminClient.from("market_locations")
      .select("id, market_id, area_id, store_number, marker_no, district")
      .order("store_number").range(from, to), { label: "market_locations" }),
    fetchAllRows((from, to) => adminClient.from("location_assignments")
      .select("location_id, market_date").eq("vendor_id", id)
      .order("market_date", { ascending: false }).order("id").range(from, to), { label: "location_assignments" }),
    adminClient.from("field_shop_locations").select("marker_id").eq("vendor_id", id).maybeSingle(),
    adminClient.from("markets").select("id, name, marker_prefix"),
    adminClient.from("market_areas").select("id, label"),
  ]);
  if (locations.error || assignments.error || areas.error || markets.error || field.error ||
      locations.truncated || assignments.truncated) {
    return NextResponse.json({ error: "位置を取得できませんでした" }, { status: 500 });
  }

  const marketById = new Map((markets.data ?? []).map((market) => [market.id, market]));
  const areaLabels = new Map((areas.data ?? []).map((area) => [area.id, area.label]));
  const rows = locations.data.map((row) => {
    const market = marketById.get(row.market_id);
    const code = formatMarkerCode(market?.marker_prefix, row.marker_no);
    const district = chomeLabelOfLocation(row, areaLabels);
    return {
      markerId: row.id,
      markerNumber: row.store_number,
      marketId: row.market_id,
      label: [market?.name, district, code ?? `出店位置 ${row.store_number}`].filter(Boolean).join("・"),
    };
  });

  // 市をまたぐ出店や別の日の移動を、同日複数配置と混同しない。
  const byId = new Map(rows.map((row) => [row.markerId, row]));
  const latest = new Map<string, { date: string; labels: string[] }>();
  for (const assignment of assignments.data ?? []) {
    const row = byId.get(assignment.location_id);
    if (!row) continue;
    const group = latest.get(row.marketId);
    if (!group) latest.set(row.marketId, { date: assignment.market_date, labels: [row.label] });
    else if (group.date === assignment.market_date) group.labels.push(row.label);
  }
  const placement = await publicPlacement(id, new Map(rows.map((row) => [row.markerNumber, row.label])));
  return NextResponse.json({ locations: rows, current: { markerId: field.data?.marker_id ?? null }, placement, history: [...latest.values()] });
}
