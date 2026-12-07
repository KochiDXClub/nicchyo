import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { authorizeAdmin } from "@/app/api/admin/categories/_helpers";
import { revalidatePublicShops } from "@/app/(public)/map/services/shopCache";
import { revalidatePublicMapLayout } from "@/app/(public)/map/services/publicMapCache";
import type { Landmark as EditableLandmark } from "@/app/(public)/map/types/landmark";
import type { MapRoad, MapRouteConfig, MapRoutePoint } from "@/app/(public)/map/types/mapRoute";
import { createAdminWriteClient, createMapLayoutSnapshot, type EditableShop } from "../_shared";

async function applySnapshot(
  adminWriteClient: SupabaseClient,
  snapshotShops: EditableShop[],
  snapshotLandmarks: EditableLandmark[],
  snapshotRoutePoints: MapRoutePoint[],
  snapshotRouteConfig: MapRouteConfig | null,
  // null = 「roads未対応の古いスナップショット」（roadsを変更しない）、
  // 配列（空配列を含む）= 「保存時点のroads状態」を意味する。
  // restore_map_layout_snapshot SQL関数側の扱いは該当マイグレーションのコメント参照
  snapshotRoads: MapRoad[] | null
) {
  // restore_map_layout_snapshot SQL 関数で全テーブルの復元を1トランザクションに閉じる
  const { error } = await adminWriteClient.rpc("restore_map_layout_snapshot", {
    p_shops: snapshotShops,
    p_landmarks: snapshotLandmarks,
    p_route_points: snapshotRoutePoints,
    p_route_config: snapshotRouteConfig ?? null,
    p_roads: snapshotRoads,
  });

  if (error) {
    throw new Error(`Failed to restore map layout: ${error.message}`);
  }
}

export async function GET() {
  try {
    const { error: authError } = await authorizeAdmin();
    if (authError) return NextResponse.json({ error: authError }, { status: 403 });

    const adminWriteClient = createAdminWriteClient();
    const { data, error } = await adminWriteClient
      .from("map_layout_snapshots")
      .select("id, created_at, created_by, summary")
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      return NextResponse.json({ error: "Failed to load snapshots" }, { status: 500 });
    }

    return NextResponse.json({ snapshots: data ?? [] });
  } catch {
    return NextResponse.json({ error: "Failed to load snapshots" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  // 復元で区画・割り当てを書き換え始めたら、途中で失敗しても公開マップの店舗キャッシュを捨てる
  // （保存 PUT と同じ扱い。以前は復元後に作り直しておらず、公開マップに古い店舗が残っていた）
  let shopWritesStarted = false;
  try {
    const originCheck = requireSameOrigin(request);
    if (!originCheck.ok) return originCheck.response;

    const rateLimited = await enforceRateLimit(request, {
      bucket: "admin-map-layout-snapshots-post",
      limit: 12,
      windowMs: 10 * 60 * 1000,
    });
    if (rateLimited) return rateLimited;

    const { user, error: authError } = await authorizeAdmin();
    if (authError || !user) return NextResponse.json({ error: authError }, { status: 403 });

    const cookieStore = await cookies();
    const supabase = createServerClient(cookieStore);
    const adminWriteClient = createAdminWriteClient();

    const body = (await request.json()) as { snapshotId?: string };
    if (!body.snapshotId) {
      return NextResponse.json({ error: "snapshotId is required" }, { status: 400 });
    }

    const { data, error } = await adminWriteClient
      .from("map_layout_snapshots")
      .select("id, shops_json, landmarks_json, route_json, route_config_json, roads_json")
      .eq("id", body.snapshotId)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Snapshot not found" }, { status: 404 });
    }

    const snapshotShops = Array.isArray(data.shops_json) ? (data.shops_json as EditableShop[]) : [];
    const snapshotLandmarks = Array.isArray(data.landmarks_json)
      ? (data.landmarks_json as EditableLandmark[])
      : [];
    const snapshotRoutePoints = Array.isArray(data.route_json)
      ? (data.route_json as MapRoutePoint[])
      : [];
    const snapshotRouteConfig =
      data.route_config_json && typeof data.route_config_json === "object"
        ? (data.route_config_json as MapRouteConfig)
        : null;
    // roads_json は NULL 許容（「roads未対応の古いスナップショット」を表す）。
    // ここでは配列以外（NULLを含む）をそのまま null として扱い、[] に丸め込まない
    // （[]に丸め込むと「意図的な全削除」との区別がつかなくなる）
    const snapshotRoads = Array.isArray(data.roads_json) ? (data.roads_json as MapRoad[]) : null;

    await createMapLayoutSnapshot(supabase, adminWriteClient, user.id, {
      restoreSourceSnapshotId: body.snapshotId,
    });
    shopWritesStarted = true;
    await applySnapshot(
      adminWriteClient,
      snapshotShops,
      snapshotLandmarks,
      snapshotRoutePoints,
      snapshotRouteConfig,
      snapshotRoads
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("market_place_has_assignment_history")) return NextResponse.json({ error: "出店履歴のある場所がこの履歴に含まれないため復元できません。出店履歴は削除されていません。" }, { status: 409 });
    if (message.includes("market_place_memberships_location_id_fkey") || message.includes("market_place_schedule_overrides_location_id_fkey")) return NextResponse.json({ error: "店舗や予定が登録された場所がこの履歴に含まれないため復元できません。" }, { status: 409 });
    if (message.includes("market_place_has_vendors") || message.includes("vendor_market_place_mismatch") || message.includes("vendor_market_place_unregistered") || message.includes("vendors_market_place_id_fkey")) {
      return NextResponse.json({ error: "出店場所の登録と復元内容が一致しないため復元できません。現場登録とマップの配置を確認してください。" }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to restore snapshot" }, { status: 500 });
  } finally {
    if (shopWritesStarted) {
      revalidatePublicMapLayout();
      revalidatePublicShops();
    }
  }
}
