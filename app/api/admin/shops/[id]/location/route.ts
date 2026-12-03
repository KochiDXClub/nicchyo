import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { guardAdminShopWrite, UUID_RE } from "@/lib/admin/shopApiGuard";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { parseShopMarkerLink } from "@/lib/admin/shopLocation";
import { isMissingTableError } from "@/lib/admin/fieldShopLocation";
import { formatMarkerCode } from "@/lib/market/markerCode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LocationRow = { id: string; market_id: string; store_number: number; marker_no: number | null; latitude: number; longitude: number; district: string | null };

/**
 * 現地で位置を決めるための、全店番の位置（地図のデータ）と、この店舗の現在の位置。
 * 地図に周りの区画を出して、どの店番がどこかを見ながら置けるようにする。
 * 現在の位置は、この店舗の現場登録の記録があればそれ、無ければ地図上の区画の位置（見るだけ）。
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const { adminClient } = auth;

  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const [locations, assignments, vendors, field, legacy, markets] = await Promise.all([
    adminClient.from("market_locations").select("id, market_id, store_number, marker_no, latitude, longitude, district"),
    adminClient.from("location_assignments").select("location_id, vendor_id"),
    adminClient.from("vendors").select("id, shop_name"),
    adminClient.from("field_shop_locations").select("marker_id").eq("vendor_id", id).maybeSingle(),
    adminClient.from("location_assignments").select("location_id, market_date").eq("vendor_id", id).order("market_date", { ascending: false }).order("created_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    adminClient.from("markets").select("id, marker_prefix")
  ]);
  if (locations.error || assignments.error || vendors.error || legacy.error || markets.error) {
    return NextResponse.json({ error: "位置を取得できませんでした" }, { status: 500 });
  }
  if (field.error && !isMissingTableError(field.error)) {
    return NextResponse.json({ error: "位置を取得できませんでした" }, { status: 500 });
  }

  const nameById = new Map((vendors.data ?? []).map((v) => [v.id, v.shop_name ?? ""]));
  const vendorByLocation = new Map((assignments.data ?? []).map((a) => [a.location_id, a.vendor_id]));

  const rows = ((locations.data ?? []) as LocationRow[]).map((row) => {
    const vendorId = vendorByLocation.get(row.id) ?? null;
    return {
      markerId: row.id,
      markerNumber: row.store_number,
      lat: row.latitude,
      lng: row.longitude,
      vendorId,
      vendorName: vendorId ? nameById.get(vendorId) ?? "" : null,
    };
  });

  const record = field.data;
  // 店の紐づけは、紐づけ先のマーカーの現在の番号を読む（マーカーが消えていたら紐づけなし）
  const linkedMarker = record?.marker_id ? ((locations.data as LocationRow[] | null) ?? []).find((l) => l.id === record.marker_id) : undefined;
  // 表示用の番号（su005）は、マーカーの市の接頭語と marker_no から組み立てる
  const prefixByMarket = new Map((markets.data ?? []).map((m) => [m.id, m.marker_prefix as string | null]));
  const current = record
    ? { markerId: linkedMarker ? linkedMarker.id : null, markerNumber: linkedMarker ? linkedMarker.store_number : null,
        markerCode: linkedMarker ? formatMarkerCode(prefixByMarket.get(linkedMarker.market_id) ?? null, linkedMarker.marker_no) : null, district: linkedMarker ? linkedMarker.district : null,
        vendorId: id, vendorName: nameById.get(id) ?? "", recorded: true }
    : null;

  // 旧公開マップの参照元に残る最新の配置履歴を、現場観測とは別に示す。
  // 履歴がそのまま現在の公開状態を保証するものではない。
  const legacyLocation = (locations.data as LocationRow[] | null)?.find((location) => location.id === legacy.data?.location_id);
  const legacyPlacement = legacyLocation && legacy.data ? {
    storeNumber: legacyLocation.store_number, lat: legacyLocation.latitude, lng: legacyLocation.longitude,
    district: legacyLocation.district, marketDate: legacy.data.market_date,
  } : null;
  return NextResponse.json({ locations: rows, current, legacyPlacement });
}

/**
 * 店を出店位置（マーカー）に紐づける。紐づけ先の id だけを、この店の記録として保存する。
 * 店は座標を持たない（位置はマーカーが持つ）。地図のデータ（market_locations・location_assignments）は書き換えない。
 * 紐づけを外すときは markerId を null にする。
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await guardAdminShopWrite(request, params, { bucket: "admin-shop-location", limit: 120, json: true });
    if ("error" in guard) return guard.error;
    const { user, role, adminClient, ip, id } = guard.ctx;

    const parsed = parseShopMarkerLink(guard.body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { markerId } = parsed.value;

    const { data: vendor } = await adminClient.from("vendors").select("shop_name").eq("id", id).maybeSingle();
    if (!vendor) return NextResponse.json({ error: "店舗が見つかりません" }, { status: 404 });

    let markerNumber: number | null = null;
    if (markerId) {
      const { data: marker, error: markerError } = await adminClient
        .from("market_locations")
        .select("id, store_number")
        .eq("id", markerId)
        .maybeSingle();
      if (markerError) return NextResponse.json({ error: "紐づけを保存できませんでした" }, { status: 500 });
      if (!marker) return NextResponse.json({ error: "出店位置（マーカー）が見つかりません" }, { status: 404 });
      markerNumber = marker.store_number;
    }

    // 紐づけの列だけを書く。座標（latitude・longitude・source・accuracy_m）には触れないので、
    // 以前に現場で記録した座標は、紐づけを保存しても残る（消すのは別の作業で、確かめたうえで行う）
    const { error } = await adminClient
      .from("field_shop_locations")
      .upsert(
        {
          vendor_id: id,
          marker_id: markerId,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "vendor_id" },
      );
    if (error) return NextResponse.json({ error: "紐づけを保存できませんでした" }, { status: 500 });

    await logAdminAudit(
      adminClient,
      { id: user.id, email: user.email, role },
      {
        action: "shop_location_edit",
        targetType: "vendor",
        targetId: id,
        targetName: (vendor.shop_name ?? id).slice(0, 500),
        details: markerId !== null ? `出店位置${markerNumber !== null ? ` ${markerNumber}` : ""} に紐づけ` : "出店位置の紐づけを外した",
        ipAddress: ip,
      },
    );

    return NextResponse.json({ ok: true, markerId, markerNumber });
  } catch {
    return NextResponse.json({ error: "紐づけを保存できませんでした" }, { status: 500 });
  }
}
