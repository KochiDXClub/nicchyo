import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { attachSharedMarketPlaces, attachFieldObservations, findDuplicatePosition, findDuplicateOfficialNumber } from "@/lib/admin/marketPlaces.server";
import { cookies } from "next/headers";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { fetchLandmarksFromDb } from "@/app/(public)/map/services/landmarksDb";
import { fetchMapRouteFromDb } from "@/app/(public)/map/services/mapRouteDb";
import { revalidatePublicShops } from "@/app/(public)/map/services/shopCache";
import { authorizeAdmin } from "@/app/api/admin/categories/_helpers";
import type { Landmark as EditableLandmark } from "@/app/(public)/map/types/landmark";
import type { MapRoad, MapRouteConfig, MapRoutePoint } from "@/app/(public)/map/types/mapRoute";
import { resolveSlotPositions } from "@/lib/map/roadSlotPosition";
import { MAX_SHOP_ID, MIN_SHOP_ID } from "@/lib/shops/route";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { getRole } from "@/lib/auth/permissions";
import { NEW_VENDOR_ID_PREFIX } from "@/app/(public)/map/types/editableShop";
import { toChomeLabel } from "@/lib/map/chomeLabel";
import { loadMarketAreas } from "./chomeSettings";
import { diffRoadMarkets, withPrimaryMarket } from "./roadMarkets";
import {
  createMapLayoutSnapshot,
  findRoadIdsWithShops,
  hasRoadPositionSchema,
  isRouteConfigChanged,
  loadEditableRoads,
  isRoadMarketConflict,
  loadEditableShops,
  loadEditableVendors,
  prepareMapLayoutWrite,
  loadMapSettingsLimits,
  loadRouteConfig,
  loadVendorCategories,
  describeVendors,
  loadVendorDeletionTargets,
  selectRepositionedShops,
  validateVendorDeletionDraft,
  validateVendorDrafts,
  type EditableRoad,
  type EditableShop,
  type EditableVendor,
} from "./_shared";

/**
 * 「このPUTリクエストの保存が完了した後に存在するはずの区画一覧」を作る。
 * DBから読み直しただけの状態ではなく、同一リクエスト内の位置更新・新規登録・削除を
 * 反映する必要がある箇所（道削除バリデーション／未割当マーカー数の上限チェック）で
 * 共通して使う（別々に組み立てると、片方だけ修正漏れが起きて2つのチェックが
 * 異なる「保存後の状態」を見てしまう恐れがあるため）。
 */
function computeShopsAfterRequest(
  currentShops: EditableShop[],
  shopsUpdate: { updated?: EditableShop[]; deletedLocationIds?: string[] }
): EditableShop[] {
  const updated = shopsUpdate.updated ?? [];
  const deletedLocationIdSet = new Set(shopsUpdate.deletedLocationIds ?? []);
  const updatedByLocationId = new Map(
    updated.filter((shop) => !shop.locationId.startsWith("new-")).map((shop) => [shop.locationId, shop])
  );
  const newShops = updated.filter((shop) => shop.locationId.startsWith("new-"));

  return currentShops
    .filter((shop) => !deletedLocationIdSet.has(shop.locationId))
    .map((shop) => updatedByLocationId.get(shop.locationId) ?? shop)
    .concat(newShops);
}

function validateShopAssignments(shops: EditableShop[]) {
  const vendorByPosition = new Map<number, string>();

  for (const shop of shops) {
    const vendorId = shop.vendorId?.trim();
    if (!vendorId) continue;

    const existingVendor = vendorByPosition.get(shop.position);
    if (existingVendor && existingVendor !== vendorId) {
      return `店番 ${shop.position} に複数の店舗を配置できません`;
    }
    vendorByPosition.set(shop.position, vendorId);

    // それぞれ異なる日の配置履歴かもしれない。同じ店舗が複数の場所を持つこと自体は問題ない。
  }

  return null;
}

/** 道の始点からの距離の上限（m）。会場の道は最長でも数km なので、明らかにおかしい値だけを弾く */
const MAX_ROAD_DISTANCE_M = 10_000;

/** 区画の店番・位置・丁目が正しい形か（DB の制約に当たる前に、分かる言葉で返すため） */
function validateShopFields(shops: EditableShop[], knownChomeLabels: ReadonlySet<string>) {
  for (const shop of shops) {
    if (!Number.isInteger(shop.position) || shop.position < MIN_SHOP_ID || shop.position > MAX_SHOP_ID) {
      return `店番は ${MIN_SHOP_ID}〜${MAX_SHOP_ID} の整数にしてください（${shop.position}）`;
    }
    if (
      !Number.isFinite(shop.lat) ||
      !Number.isFinite(shop.lng) ||
      Math.abs(shop.lat) > 90 ||
      Math.abs(shop.lng) > 180
    ) {
      return `店番 ${shop.position} の位置（緯度経度）が正しくありません`;
    }
    const chome = toChomeLabel(shop.chome);
    if (chome !== undefined && !knownChomeLabels.has(chome)) {
      return `店番 ${shop.position} の丁目が正しくありません`;
    }
    if (shop.chomeLocked !== undefined && shop.chomeLocked !== null && typeof shop.chomeLocked !== "boolean") {
      return `店番 ${shop.position} の丁目の手動設定が正しくありません`;
    }
    for (const [label, value] of [
      ["本番号", shop.officialNumber],
      ["枝番", shop.branchNumber],
    ] as const) {
      if (value !== undefined && value !== null && (!Number.isInteger(value) || value < 1 || value > 99_999)) {
        return `店番 ${shop.position} の${label}が正しくありません`;
      }
    }
    if (shop.branchNumber != null && shop.officialNumber == null) {
      return `店番 ${shop.position} は枝番だけがあり、本番号がありません`;
    }
    const roadFields = [shop.roadId, shop.roadDistanceM, shop.roadSide, shop.roadOffsetM];
    const filled = roadFields.filter((value) => value !== undefined && value !== null).length;
    if (filled === 0) continue;
    if (
      filled !== roadFields.length ||
      typeof shop.roadId !== "string" ||
      !Number.isFinite(shop.roadDistanceM) ||
      (shop.roadDistanceM as number) < 0 ||
      (shop.roadDistanceM as number) > MAX_ROAD_DISTANCE_M ||
      (shop.roadSide !== "left" && shop.roadSide !== "right") ||
      !Number.isFinite(shop.roadOffsetM) ||
      (shop.roadOffsetM as number) < 0 ||
      (shop.roadOffsetM as number) > 100
    ) {
      return `店番 ${shop.position} の道の上の位置が正しくありません`;
    }
  }
  return null;
}

type VendorRowBeforeSave = {
  id: string;
  shop_name?: string | null;
  category_id?: string | null;
  strength?: string | null;
  main_products?: string[] | null;
};


export async function GET() {
  try {
    const { error: authError } = await authorizeAdmin();
    if (authError) return NextResponse.json({ error: authError }, { status: 403 });

    const cookieStore = await cookies();
    const supabase = createServerClient(cookieStore);

    const adminClient = createAdminClient();
    if (!adminClient) return NextResponse.json({ error: "管理者のデータベース接続が設定されていません" }, { status: 503 });

    const [editableShops, landmarks, mapRoute, roads, vendors, categories, mapSettingsLimits, schemaReady, marketAreas, markets] = await Promise.all([
      loadEditableShops(supabase),
      fetchLandmarksFromDb(supabase),
      fetchMapRouteFromDb(supabase),
      loadEditableRoads(supabase),
      loadEditableVendors(supabase),
      loadVendorCategories(supabase),
      loadMapSettingsLimits(supabase),
      hasRoadPositionSchema(supabase),
      loadMarketAreas(supabase),
      adminClient.from("markets").select("id, name, slug, marker_color").order("weekday"),
    ]);
    if (markets.error) throw markets.error;

    let fieldObservationsUnavailable = false;
    const observedVendors = await attachFieldObservations(adminClient, vendors).catch((error: unknown) => {
      fieldObservationsUnavailable = true;
      console.error("[admin/map-layout] 現場位置の取得に失敗しました", error);
      return vendors;
    });
    return NextResponse.json({
      fieldObservationsUnavailable,
      // false のあいだ（マイグレーション前）は、画面は開けるが保存と移行処理はできない
      schemaReady,
      shops: await attachSharedMarketPlaces(adminClient, editableShops),
      landmarks,
      route: mapRoute,
      roads,
      markets: markets.data.map(({ marker_color, ...market }) => ({ ...market, markerColor: marker_color })),
      vendors: observedVendors,
      categories,
      mapSettingsLimits,
      // 市ごとの丁目（マイグレーション前は空）。区画の丁目の選択肢に使う
      marketAreas,
    });
  } catch {
    return NextResponse.json({ error: "Failed to load map layout" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  // 区画・割り当てを書き換え始めたら、途中で失敗しても公開マップの店舗キャッシュを捨てる
  let shopWritesStarted = false;
  try {
    const prepared = await prepareMapLayoutWrite(request, { bucket: "admin-map-layout-put", limit: 20 });
    if (!prepared.ok) return prepared.response;
    const { user, supabase, adminWriteClient } = prepared;

    const body = (await request.json()) as {
      shops?: {
        updated?: EditableShop[];
        deletedLocationIds?: string[];
      };
      landmarks?: {
        upsert?: EditableLandmark[];
        deletedKeys?: string[];
      };
      route?: {
        points?: MapRoutePoint[];
        config?: MapRouteConfig;
      };
      // 道の一覧全体（フル置換）。未指定の場合は道を一切変更しない
      // （新エディタが導入されるまでの後方互換）
      roads?: MapRoad[];
      // 空き区画から新しく登録した出店者（仮 id）と、情報を直した既存の出店者
      // deletedIds: CSV 取り込みで「削除する区画の出店者も削除」を選んだときの、削除する出店者
      vendors?: { upsert?: EditableVendor[]; deletedIds?: string[] };
    };

    if (
      !body.shops ||
      !body.landmarks ||
      !body.route ||
      !Array.isArray(body.shops.updated) ||
      !Array.isArray(body.shops.deletedLocationIds) ||
      !Array.isArray(body.landmarks.upsert) ||
      !Array.isArray(body.landmarks.deletedKeys) ||
      !Array.isArray(body.route.points) ||
      !body.route.config ||
      (body.roads !== undefined && !Array.isArray(body.roads)) ||
      (body.vendors !== undefined && !Array.isArray(body.vendors?.upsert)) ||
      (body.vendors?.deletedIds !== undefined && !Array.isArray(body.vendors.deletedIds))
    ) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // 丁目の名前は市の丁目（market_areas）にあるものだけ受ける。固定の一覧は持たない
    const { data: areaRows, error: areaRowsError } = await adminWriteClient.from("market_areas").select("label");
    if (areaRowsError) return NextResponse.json({ error: "Failed to load market areas" }, { status: 500 });
    const knownChomeLabels = new Set((areaRows ?? []).map((row) => row.label as string));
    const shopFieldError = validateShopFields(body.shops.updated, knownChomeLabels);
    if (shopFieldError) {
      return NextResponse.json({ error: shopFieldError }, { status: 400 });
    }

    const vendorsToWrite = body.vendors?.upsert ?? [];
    if (vendorsToWrite.length > 0 || (body.vendors?.deletedIds?.length ?? 0) > 0) {
      return NextResponse.json({ error: "店舗情報はマップ編集では変更できません。現場登録をご利用ください。" }, { status: 409 });
    }
    // 更新する既存の出店者の、保存前の値（監査ログに残す）
    let vendorRowsBeforeSave: VendorRowBeforeSave[] = [];
    if (vendorsToWrite.length > 0) {
      const existingIds = vendorsToWrite.map((v) => v.id).filter((id) => typeof id === "string" && !id.startsWith(NEW_VENDOR_ID_PREFIX));
      const [existingResult, categories] = await Promise.all([
        existingIds.length > 0
          ? supabase.from("vendors").select("id, shop_name, category_id, strength, main_products").in("id", existingIds)
          : Promise.resolve({ data: [] as VendorRowBeforeSave[], error: null }),
        loadVendorCategories(supabase),
      ]);
      if (existingResult.error) {
        return NextResponse.json({ error: "Failed to validate vendors" }, { status: 500 });
      }
      const existingVendors = new Map<string, EditableVendor>(
        (existingResult.data ?? []).map((row) => [
          row.id as string,
          {
            id: row.id as string,
            // 画面に出す名前（loadEditableVendors）と同じにそろえる。画面は空の店名を「名称未設定」で送ってくる
            name: ((row.shop_name as string | null) || "名称未設定").trim(),
            categoryId: (row.category_id as string | null) ?? null,
            strength: (row.strength as string | null) ?? "",
            mainProducts: Array.isArray(row.main_products) ? (row.main_products as string[]) : [],
          },
        ])
      );
      const vendorError = validateVendorDrafts(vendorsToWrite, {
        existingVendors,
        categoryIds: new Set(categories.map((c) => c.id)),
      });
      if (vendorError) {
        return NextResponse.json({ error: vendorError }, { status: 400 });
      }
      vendorRowsBeforeSave = existingResult.data ?? [];
    }
    // 区画に割り当てる新しい出店者（仮 id）は、同じ保存で登録するものに限る
    const newVendorIds = new Set(vendorsToWrite.map((v) => v.id).filter((id) => id.startsWith(NEW_VENDOR_ID_PREFIX)));
    const unknownNewVendor = body.shops.updated.find(
      (shop) => shop.vendorId?.startsWith(NEW_VENDOR_ID_PREFIX) && !newVendorIds.has(shop.vendorId)
    );
    if (unknownNewVendor) {
      return NextResponse.json({ error: `店番 ${unknownNewVendor.position} の出店者が見つかりません` }, { status: 400 });
    }

    const assignmentValidationError = validateShopAssignments(body.shops.updated);
    if (assignmentValidationError) {
      return NextResponse.json({ error: assignmentValidationError }, { status: 400 });
    }

    // save_roads_and_points RPCはpointsを常に全削除→再挿入するため、道が残るはずの保存で
    // route.pointsが空配列だと道の形状が丸ごと消える。全道削除時（body.roads===[]）のみ許容し、
    // それ以外で空配列が来た場合は不完全なリクエストとみなして拒否する
    if (body.route.points.length === 0 && (body.roads === undefined || body.roads.length > 0)) {
      return NextResponse.json({ error: "道の経路データが空です。保存を中止しました。" }, { status: 400 });
    }

    // 道削除バリデーション・hasChanges判定・スナップショット作成のすべてが
    // 「保存前の状態」を必要とするため、1回だけ読み込んで使い回す
    const [currentShops, currentRoads, mapSettingsLimits, currentRouteConfig] = await Promise.all([
      loadEditableShops(supabase),
      loadEditableRoads(supabase),
      loadMapSettingsLimits(supabase),
      loadRouteConfig(supabase),
    ]);

    // 保存後の道の形。道の一覧が送られてきたときは、送られてきた道の点で組み立てる
    // （道基準の位置を持つ区画の緯度経度は、この形から計算し直す）
    const bodyPointsByRoadId = new Map<string, MapRoutePoint[]>();
    for (const point of body.route.points) {
      if (!point.roadId) continue;
      const list = bodyPointsByRoadId.get(point.roadId) ?? [];
      list.push(point);
      bodyPointsByRoadId.set(point.roadId, list);
    }
    const roadsAfterSave: EditableRoad[] = body.roads
      ? body.roads.map((road) => ({ ...road, points: bodyPointsByRoadId.get(road.id) ?? [] }))
      : currentRoads;
    const roadIdsAfterSave = new Set(roadsAfterSave.map((road) => road.id));

    const shopsAfterSave = resolveSlotPositions(computeShopsAfterRequest(currentShops, body.shops), roadsAfterSave);
    const missingRoadShop = shopsAfterSave.find((shop) => shop.roadId && !roadIdsAfterSave.has(shop.roadId));
    if (missingRoadShop) {
      return NextResponse.json(
        { error: `店番 ${missingRoadShop.position} が乗っている道が見つかりません。道を削除する前に区画を移すか削除してください。` },
        { status: 400 }
      );
    }
    const duplicatePosition = findDuplicatePosition(shopsAfterSave);
    if (duplicatePosition != null) {
      return NextResponse.json({ error: `店番 ${duplicatePosition} が重複しています` }, { status: 400 });
    }
    const duplicateOfficialNumber = findDuplicateOfficialNumber(shopsAfterSave);
    if (duplicateOfficialNumber != null) {
      return NextResponse.json({ error: `番号 ${duplicateOfficialNumber} の区画が重複しています` }, { status: 400 });
    }

    // 出店者の削除。保存後の区画に残る出店者・アカウントに紐づく出店者は消さない
    const vendorIdsToDelete = body.vendors?.deletedIds ?? [];
    let vendorsToDelete: { id: string; name: string }[] = [];
    if (vendorIdsToDelete.length > 0) {
      const deletionError = validateVendorDeletionDraft(vendorIdsToDelete, {
        assignedVendorIds: new Set(shopsAfterSave.flatMap((shop) => (shop.vendorId ? [shop.vendorId] : []))),
        upsertVendorIds: new Set(vendorsToWrite.map((v) => v.id)),
      });
      if (deletionError) return NextResponse.json({ error: deletionError }, { status: 400 });
      const targets = await loadVendorDeletionTargets(adminWriteClient, vendorIdsToDelete, body.shops.deletedLocationIds);
      if (targets.error) return NextResponse.json({ error: "Failed to validate vendors" }, { status: 500 });
      if (targets.withMembers.length > 0) {
        return NextResponse.json(
          { error: `アカウントに紐づく出店者は削除できません：${describeVendors(targets.withMembers, targets.existing)}` },
          { status: 400 }
        );
      }
      if (targets.assignedElsewhere.length > 0) {
        return NextResponse.json(
          { error: `ほかの区画に割り当てが残っている出店者は削除できません：${describeVendors(targets.assignedElsewhere, targets.existing)}` },
          { status: 400 }
        );
      }
      vendorsToDelete = targets.existing;
    }

    // 送られてきた区画は、緯度経度をクライアントの値ではなく道の形から計算し直した値で書き込む
    const resolvedShopById = new Map(shopsAfterSave.map((shop) => [shop.locationId, shop]));
    const shopsToWrite = body.shops.updated.map((shop) => resolvedShopById.get(shop.locationId) ?? shop);
    // 送られてきていないが、乗っている道の形が変わったため位置が変わる区画（割り当ては触らない）
    const writtenLocationIds = new Set(body.shops.updated.map((shop) => shop.locationId));
    const repositionedShops = selectRepositionedShops({
      shopsAfterSave,
      currentShops,
      currentRoads,
      roadsAfterSave,
      writtenLocationIds,
    });

    // 区画が乗っている道は削除できない（クライアント側の制約とサーバー側でも二重に検証）
    let removedRoadIds: string[] = [];
    if (body.roads) {
      const nextRoadIds = new Set(body.roads.map((road) => road.id));
      const roadsToRemove = currentRoads.filter((road) => !nextRoadIds.has(road.id));

      if (roadsToRemove.length > 0) {
        // DBから読み直しただけの状態ではなく、同一リクエスト内の位置更新・新規登録・削除を
        // 反映した「この保存が完了した後に存在するはずの区画一覧」（shopsAfterSave）で検証する
        // （そうしないと、直前に道へ移動した区画を見落としてその道の削除を誤って許可してしまう）。
        //
        // 道の形状も「保存前（DB）」ではなく「このリクエストで保存される形状」で判定する。
        // 削除される道自体は body.roads に含まれないため保存前の形状のままでよいが、
        // 残る道は body.route.points 側の新しい座標を使わないと、道の点をドラッグしつつ
        // 同じ保存操作で別の道を削除しようとした際に、古い（移動前の）座標のまま
        // 「区画が乗っている」と誤判定してしまう恐れがある
        const roadsForDistanceCheck: EditableRoad[] = [...roadsToRemove, ...roadsAfterSave];

        const snapDistanceMeters = body.route.config.snapDistanceMeters ?? 18;
        const roadIdsWithShops = findRoadIdsWithShops(shopsAfterSave, roadsForDistanceCheck, snapDistanceMeters);

        for (const road of roadsToRemove) {
          if (roadIdsWithShops.has(road.id)) {
            return NextResponse.json(
              { error: `${road.name || "選択した道"} には区画があるため削除できません` },
              { status: 400 }
            );
          }
        }
      }

      removedRoadIds = roadsToRemove.map((road) => road.id);
    }

    // 建物・未割当区画マーカーの上限（/admin/settings で設定）をサーバー側でも検証する
    // （旧エディタはクライアント側のみのチェックだったため、新エディタでは併せて強制する）
    const currentLandmarks = await fetchLandmarksFromDb(supabase);
    const currentLandmarkKeys = new Set(currentLandmarks.map((l) => l.key));
    const deletedLandmarkKeySet = new Set(body.landmarks.deletedKeys);
    const remainingLandmarkCount = currentLandmarks.filter((l) => !deletedLandmarkKeySet.has(l.key)).length;
    // upsert のうちDBにまだ存在しないkeyだけを「新規追加」として数える
    // （既存の建物の名称編集などを新規追加と誤って二重カウントしないため）
    const newlyAddedLandmarkCount = body.landmarks.upsert.filter((l) => !currentLandmarkKeys.has(l.key)).length;
    const nextLandmarkCount = remainingLandmarkCount + newlyAddedLandmarkCount;
    if (nextLandmarkCount > mapSettingsLimits.maxLandmarks) {
      return NextResponse.json(
        { error: `建物オブジェクトは最大 ${mapSettingsLimits.maxLandmarks} 件までです。` },
        { status: 400 }
      );
    }

    const nextUnassignedCount = shopsAfterSave.filter((s) => !s.vendorId).length;
    if (nextUnassignedCount > mapSettingsLimits.maxUnassignedShopMarkers) {
      return NextResponse.json(
        { error: `未割当マーカは最大 ${mapSettingsLimits.maxUnassignedShopMarkers} 件までです。` },
        { status: 400 }
      );
    }

    // hasChanges はクライアントが送ってきた配列の有無ではなく、実際にDBの現在値と
    // 異なるかどうかで判定する（route.points/roadsは常に全件送られてくるため、
    // 単に「配列が空でない」を条件にすると保存の度に必ずtrueになってしまう）
    const normalizeRoadForCompare = (r: MapRoad) =>
      JSON.stringify([r.id, r.name, r.kind, r.widthMeters, r.marketId, [...(r.marketIds ?? [])].sort()]);
    const roadsChanged = body.roads
      ? JSON.stringify(currentRoads.map(({ points: _points, ...r }) => normalizeRoadForCompare(r)).sort()) !==
        JSON.stringify(body.roads.map(normalizeRoadForCompare).sort())
      : false;

    const normalizePointForCompare = (p: {
      id: string;
      lat: number;
      lng: number;
      roadId?: string | null;
      branchFromId?: string | null;
    }) => `${p.id}|${p.lat}|${p.lng}|${p.roadId ?? ""}|${p.branchFromId ?? ""}`;
    const routePointsChanged =
      JSON.stringify(currentRoads.flatMap((r) => r.points).map(normalizePointForCompare).sort()) !==
      JSON.stringify(body.route.points.map(normalizePointForCompare).sort());

    // ルート config（幅・スナップ距離・可視距離）だけを変えた保存でもスナップショットを残す
    const routeConfigChanged = isRouteConfigChanged(currentRouteConfig, body.route.config);

    const hasChanges =
      body.shops.updated.length > 0 ||
      body.shops.deletedLocationIds.length > 0 ||
      body.landmarks.upsert.length > 0 ||
      body.landmarks.deletedKeys.length > 0 ||
      routePointsChanged ||
      roadsChanged ||
      routeConfigChanged ||
      repositionedShops.length > 0 ||
      vendorsToWrite.length > 0 ||
      vendorsToDelete.length > 0;

    if (hasChanges) {
      await createMapLayoutSnapshot(
        supabase,
        adminWriteClient,
        user.id,
        {
          updatedShopCount: body.shops.updated.length,
          deletedShopCount: body.shops.deletedLocationIds.length,
          upsertLandmarkCount: body.landmarks.upsert.length,
          deletedLandmarkCount: body.landmarks.deletedKeys.length,
          updatedRoutePointCount: body.route.points.length,
          routeConfigChanged,
          updatedRoadCount: body.roads?.length,
          deletedRoadCount: removedRoadIds.length || undefined,
          repositionedShopCount: repositionedShops.length || undefined,
        },
        { shops: currentShops, roads: currentRoads }
      );
    }

    // 書き込みは save_map_layout RPC で1つのトランザクションにまとめる（途中で失敗したら全体が戻る）。
    // 道・道の点は、どちらも変わっていないとき（例: 店舗の担当者変更のみの保存）は書き込まない。
    // 道の点は全削除→全再挿入になるため、変更がない保存で毎回書き込むと無駄なDB書き込みになる
    const saveRoads = routePointsChanged || roadsChanged;

    // 道と市の対応（map_road_markets）。marketIds を送った道だけ対応を更新する（送らない古い保存では触らない）。
    // 主の市は対応に必ず入っている必要があるため、追加は RPC より前に行い、外すのは RPC の後に行う。
    // 外す対応に店舗が乗っていれば、保存を始める前に止める（外部キーでも守られる）。
    const desiredRoadMarkets = (body.roads ?? [])
      .filter((road) => Array.isArray(road.marketIds))
      .map((road) => ({ roadId: road.id, marketIds: withPrimaryMarket(road.marketId, road.marketIds ?? []) }));
    const currentRoadMarketPairs = currentRoads.flatMap((road) =>
      (road.marketIds ?? []).map((marketId) => ({ road_id: road.id, market_id: marketId }))
    );
    const existingRoadIds = new Set(currentRoads.map((road) => road.id));
    const preDiff = diffRoadMarkets(
      currentRoadMarketPairs,
      desiredRoadMarkets.filter((desired) => existingRoadIds.has(desired.roadId))
    );
    if (preDiff.toRemove.length > 0) {
      const removeRoadIds = [...new Set(preDiff.toRemove.map((pair) => pair.road_id))];
      const { data: shopRows, error: shopRowsError } = await adminWriteClient
        .from("market_locations")
        .select("road_id, market_id")
        .in("road_id", removeRoadIds);
      if (shopRowsError) {
        return NextResponse.json({ error: "Failed to load road markets" }, { status: 500 });
      }
      const blocked = (shopRows ?? []).some((row) =>
        preDiff.toRemove.some((pair) => pair.road_id === row.road_id && pair.market_id === row.market_id)
      );
      if (blocked) {
        return NextResponse.json({ error: "店舗が置かれている道は、その市の対応を外せません。先に店舗の場所を移してください。" }, { status: 409 });
      }
    }
    if (preDiff.toAdd.length > 0) {
      const { error: addError } = await adminWriteClient.from("map_road_markets").insert(preDiff.toAdd);
      if (addError) {
        console.error("[admin/map-layout] add road markets failed:", addError.message);
        return NextResponse.json({ error: "Failed to save road markets" }, { status: 500 });
      }
    }

    shopWritesStarted = true;
    const { data: saveResult, error: saveError } = await adminWriteClient.rpc("save_map_layout", {
      p_save_roads: saveRoads,
      p_roads: (body.roads ?? []).map((road) => ({
        id: road.id,
        name: road.name,
        kind: road.kind,
        widthMeters: road.widthMeters,
        marketId: road.marketId,
      })),
      p_points: body.route.points.map((point, index) => ({
        id: point.id,
        latitude: point.lat,
        longitude: point.lng,
        sort_order: index,
        branch_from_id: point.branchFromId ?? null,
        road_id: point.roadId ?? null,
      })),
      p_removed_road_ids: removedRoadIds,
      p_shops: shopsToWrite.map((shop) => ({
        locationId: shop.locationId,
        position: shop.position,
        lat: shop.lat,
        lng: shop.lng,
        chome: toChomeLabel(shop.chome) ?? null,
        // 送られてきたときだけ DB を上書きする（無ければ今の値を残す）。画面は手動設定を外すとき false を送る
        chomeLocked: shop.chomeLocked ?? null,
        vendorId: shop.vendorId?.trim() || null,
        roadId: shop.roadId ?? null,
        roadDistanceM: shop.roadDistanceM ?? null,
        roadSide: shop.roadSide ?? null,
        roadOffsetM: shop.roadOffsetM ?? null,
        officialNumber: shop.officialNumber ?? null,
        branchNumber: shop.branchNumber ?? null,
      })),
      p_shop_positions: repositionedShops.map((shop) => ({ locationId: shop.locationId, lat: shop.lat, lng: shop.lng })),
      p_deleted_location_ids: body.shops.deletedLocationIds,
      p_landmarks: body.landmarks.upsert,
      p_deleted_landmark_keys: body.landmarks.deletedKeys,
      p_route_config: body.route.config,
      p_vendors: vendorsToWrite.map((vendor) => ({
        id: vendor.id,
        name: vendor.name.trim(),
        categoryId: vendor.categoryId,
        strength: vendor.strength.trim(),
        mainProducts: vendor.mainProducts.map((product) => product.trim()),
      })),
    });

    if (saveError) {
      // 道と市の対応は RPC より前に追加している（RPC と同じトランザクションではない）。
      // 保存が失敗したら、今回追加した対応を消して、保存前の状態に戻す
      for (const pair of preDiff.toAdd) {
        const { error: rollbackError } = await adminWriteClient
          .from("map_road_markets")
          .delete()
          .eq("road_id", pair.road_id)
          .eq("market_id", pair.market_id);
        if (rollbackError) console.error("[admin/map-layout] roll back road market failed:", rollbackError.message);
      }
      if (saveError.code === "23505" && saveError.message.includes("market_locations_official_number_uidx")) return NextResponse.json({ error: "同じ住所の場所が別の画面で登録されました。再読み込みして確認してください。" }, { status: 409 });
      if (isRoadMarketConflict(saveError.message)) return NextResponse.json({ error: "区画や出店履歴がある道の所属市は変更できません。区画を作る前に市を選んでください。" }, { status: 409 });
      if (saveError.message.includes("market_place_has_assignment_history")) return NextResponse.json({ error: "出店履歴のある場所は削除できません。履歴を保護するため保存を中止しました。" }, { status: 409 });
      if (saveError.message.includes("market_place_memberships_location_id_fkey") || saveError.message.includes("market_place_schedule_overrides_location_id_fkey")) return NextResponse.json({ error: "店舗や予定が登録された場所は削除できません。" }, { status: 409 });
      if (saveError.message.includes("map_assignment_edit_not_supported") || saveError.message.includes("map_vendor_edit_not_supported")) return NextResponse.json({ error: "店舗情報や出店配置はマップ編集では変更できません。画面を再読み込みしてください。" }, { status: 409 });
      if (saveError.message.includes("vendor_market_place_unregistered")) return NextResponse.json({ error: "先に現場登録でこの店舗の出店場所を設定してください。" }, { status: 409 });
      if (saveError.message.includes("vendor_market_place_mismatch")) return NextResponse.json({ error: "出店場所が登録されている店舗は、別の区画には配置できません。現場登録で出店場所を確認してください。" }, { status: 409 });
      if (saveError.message.includes("vendors_market_place_id_fkey") || saveError.message.includes("market_place_has_vendors")) return NextResponse.json({ error: "名前付きの出店場所は削除できません。出店場所と公開配置を確認してください。" }, { status: 409 });
      console.error("[admin/map-layout] save_map_layout failed:", saveError.message);
      return NextResponse.json({ error: "Failed to save map layout" }, { status: 500 });
    }

    // RPC の後に、外す対応を消し、新しい道（RPC で作られた道）の対応を入れる
    const postDiff = diffRoadMarkets(
      [...currentRoadMarketPairs, ...preDiff.toAdd],
      desiredRoadMarkets
    );
    for (const pair of postDiff.toRemove) {
      const { error: removeError } = await adminWriteClient
        .from("map_road_markets")
        .delete()
        .eq("road_id", pair.road_id)
        .eq("market_id", pair.market_id);
      if (removeError) console.error("[admin/map-layout] remove road market failed:", removeError.message);
    }
    if (postDiff.toAdd.length > 0) {
      const { error: postAddError } = await adminWriteClient
        .from("map_road_markets")
        .upsert(postDiff.toAdd, { onConflict: "road_id,market_id", ignoreDuplicates: true });
      if (postAddError) console.error("[admin/map-layout] add new road markets failed:", postAddError.message);
    }

    // 出店者の登録・更新は、配置（スナップショットで戻せる）と違って戻せないため監査ログに残す。
    // 新規登録は採番された id、更新は保存前後の値を残し、どの行をどう変えたか後から追えるようにする
    if (vendorsToWrite.length > 0) {
      const createdIdByDraftId =
        (saveResult as { createdVendors?: Record<string, string> } | null)?.createdVendors ?? {};
      const beforeById = new Map(vendorRowsBeforeSave.map((row) => [row.id, row]));
      const created = vendorsToWrite
        .filter((v) => v.id.startsWith(NEW_VENDOR_ID_PREFIX))
        .map((v) => ({ id: createdIdByDraftId[v.id] ?? null, name: v.name.trim() }));
      const updated = vendorsToWrite
        .filter((v) => !v.id.startsWith(NEW_VENDOR_ID_PREFIX))
        .map((v) => ({
          id: v.id,
          before: beforeById.get(v.id) ?? null,
          after: { shop_name: v.name.trim(), category_id: v.categoryId, strength: v.strength.trim(), main_products: v.mainProducts },
        }));
      await logAdminAudit(
        adminWriteClient,
        { id: user.id, email: user.email, role: getRole(user) },
        {
          action: "map_edit_save_vendors",
          targetType: "vendor",
          targetId: [...created.map((v) => v.id), ...updated.map((v) => v.id)].filter(Boolean).join(",").slice(0, 2000),
          targetName: vendorsToWrite.map((v) => v.name.trim()).join(", ").slice(0, 500),
          details: JSON.stringify({ created, updated }),
        }
      );
    }

    // 出店者の削除は配置の保存のあとに行う（商品・投稿などは外部キーでまとめて消える）。
    // 配置は戻せるが出店者は戻せないため、削除の前に試行を監査ログに残し、
    // 削除に失敗しても、何を消そうとしたかが残るようにする
    if (vendorsToDelete.length > 0) {
      const actor = { id: user.id, email: user.email, role: getRole(user) };
      const audit = (action: "map_edit_delete_vendors_attempt" | "map_edit_delete_vendors") =>
        logAdminAudit(adminWriteClient, actor, {
          action,
          targetType: "vendor",
          targetId: vendorsToDelete.map((v) => v.id).join(",").slice(0, 2000),
          targetName: vendorsToDelete.map((v) => v.name).join(", ").slice(0, 500),
          details: JSON.stringify({ count: vendorsToDelete.length, vendors: vendorsToDelete }),
        });
      await audit("map_edit_delete_vendors_attempt");

      // 検査から削除までの間に、アカウントが紐づいた出店者を消さないよう、削除の直前にもう一度確かめる
      const recheck = await loadVendorDeletionTargets(
        adminWriteClient,
        vendorsToDelete.map((v) => v.id),
        body.shops.deletedLocationIds
      );
      if (recheck.error || recheck.withMembers.length > 0 || recheck.assignedElsewhere.length > 0) {
        return NextResponse.json(
          { error: "区画の保存はできましたが、出店者の状態が変わったため削除しませんでした。削除しようとした出店者は監査ログ（map_edit_delete_vendors_attempt）に残っています。" },
          { status: 409 }
        );
      }

      const { error: deleteError } = await adminWriteClient
        .from("vendors")
        .delete()
        .in("id", vendorsToDelete.map((v) => v.id));
      if (deleteError) {
        console.error("[admin/map-layout] delete vendors failed:", deleteError.message);
        return NextResponse.json(
          { error: "区画の保存はできましたが、出店者の削除に失敗しました。区画はすでに保存済みで、CSVを取り込み直しても出店者は削除の対象になりません。削除しようとした出店者は監査ログ（map_edit_delete_vendors_attempt）に残っているので、そこから確認してください。" },
          { status: 500 }
        );
      }
      await audit("map_edit_delete_vendors");
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    // 想定外の失敗の原因を残す（画面には理由を出さないが、ログで追えるようにする）
    console.error("[admin/map-layout] PUT failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to save map layout" }, { status: 500 });
  } finally {
    if (shopWritesStarted) revalidatePublicShops();
  }
}
