import { unstable_cache } from "next/cache";
import { createAnonClient } from "@/lib/supabase/anonClient";
import { PUBLIC_MAP_LAYOUT_CACHE_TAG } from "./publicMapCache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { Landmark, LandmarkCategory, LandmarkTransitMode } from "../types/landmark";

type LandmarkRow = {
  key: string;
  name: string | null;
  description: string | null;
  image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  width_px: number | null;
  height_px: number | null;
  show_at_min_zoom: boolean | null;
  category: string | null;
  transit_mode: string | null;
  lines: string[] | null;
  tags: string[] | null;
  notes: string | null;
  external_url: string | null;
  photo_url: string | null;
  photo_credit: string | null;
  open_from: string | null;
  open_until: string | null;
  show_on_map: boolean | null;
  verified: boolean | null;
  name_en: string | null;
  description_en: string | null;
};

// 写真のURLを差し替えると古い目印の説明も外れる。地点IDではなく写真にひも付ける。
const PHOTO_LANDMARKS: Readonly<Record<string, NonNullable<Landmark["photoLandmark"]>>> = {
  "https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/Hirome_Market_Entrance.jpg/960px-Hirome_Market_Entrance.jpg": {
    label: "ひろめ市場の建物入口",
    note: "お手洗いの入口ではありません",
  },
};

const CATEGORIES: LandmarkCategory[] = ["transit", "landmark", "restroom", "rest"];

/**
 * category 列の値 → LandmarkCategory。列そのものが無い（マイグレーション未適用で
 * 基本列だけ取れた）ときは undefined を返し、key の規約（"tram-*" 等）で判定させる。
 */
function toCategory(value: string | null | undefined): LandmarkCategory | undefined {
  if (value === undefined) return undefined;
  return CATEGORIES.includes(value as LandmarkCategory) ? (value as LandmarkCategory) : "landmark";
}

function toTransitMode(value: string | null | undefined): LandmarkTransitMode | undefined {
  return value === "tram" || value === "jr" ? value : undefined;
}

const BASE_COLUMNS =
  "key, name, description, image_url, latitude, longitude, width_px, height_px, show_at_min_zoom";
const SPOT_COLUMNS =
  "category, transit_mode, lines, tags, notes, external_url, photo_url, photo_credit, open_from, open_until, show_on_map, verified";
const ENGLISH_COLUMNS = "name_en, description_en";

/**
 * 読む列の組み合わせ（多い順）。後から足した列のマイグレーションがまだ無い環境でも
 * 建物・電停の表示が消えないよう、読めなければ次の少ない組み合わせで取り直す。
 */
const COLUMN_SETS = [
  `${BASE_COLUMNS}, ${SPOT_COLUMNS}, ${ENGLISH_COLUMNS}`,
  `${BASE_COLUMNS}, ${SPOT_COLUMNS}`,
  BASE_COLUMNS,
];

async function selectLandmarkRows(
  supabase: SupabaseClient<Database>,
  columns: string
): Promise<{ rows: Partial<LandmarkRow>[] | null; error: string | null }> {
  const { data, error } = await supabase
    .from("map_landmarks")
    .select(columns)
    .order("created_at", { ascending: true });
  if (error) return { rows: null, error: error.message };
  return { rows: (data ?? []) as unknown as Partial<LandmarkRow>[], error: null };
}

export async function fetchLandmarksFromDb(
  supabase: SupabaseClient<Database>
): Promise<Landmark[]> {
  let result = await selectLandmarkRows(supabase, COLUMN_SETS[0]);
  for (const columns of COLUMN_SETS.slice(1)) {
    if (!result.error) break;
    console.warn("[fetchLandmarksFromDb] columns unavailable, falling back:", result.error);
    result = await selectLandmarkRows(supabase, columns);
  }

  if (result.error || !result.rows) {
    // 建物データが取れなくても、店舗など他のマップデータ表示は妨げない
    // （console.error だと Next.js の開発オーバーレイが全画面を覆ってしまうため warn にする）
    console.warn("[fetchLandmarksFromDb] failed:", result.error);
    return [];
  }

  const data = result.rows;
  const rows = Array.isArray(data) ? (data as unknown as Partial<LandmarkRow>[]) : [];

  return rows
    .map((row): Landmark | null => {
      if (
        !row.key ||
        !row.name ||
        !row.image_url ||
        row.latitude == null ||
        row.longitude == null ||
        row.width_px == null ||
        row.height_px == null
      ) {
        return null;
      }

      return {
        key: row.key,
        name: row.name,
        description: row.description ?? "",
        ...(row.name_en ? { nameEn: row.name_en } : {}),
        ...(row.description_en ? { descriptionEn: row.description_en } : {}),
        url: row.image_url,
        lat: Number(row.latitude),
        lng: Number(row.longitude),
        widthPx: Number(row.width_px),
        heightPx: Number(row.height_px),
        showAtMinZoom: Boolean(row.show_at_min_zoom),
        category: toCategory(row.category),
        transitMode: toTransitMode(row.transit_mode),
        lines: row.lines ?? [],
        tags: row.tags ?? [],
        notes: row.notes ?? undefined,
        externalUrl: row.external_url ?? undefined,
        photoUrl: row.photo_url ?? undefined,
        photoCredit: row.photo_credit ?? undefined,
        ...(row.photo_url && Object.hasOwn(PHOTO_LANDMARKS, row.photo_url)
          ? { photoLandmark: PHOTO_LANDMARKS[row.photo_url] }
          : {}),
        openFrom: row.open_from ?? undefined,
        openUntil: row.open_until ?? undefined,
        showOnMap: row.show_on_map ?? true,
        // 列そのものが無い（マイグレーション未適用のフォールバック）ときは undefined。
        // Boolean(undefined) にすると全スポットが「未確認」扱いになり、
        // SpotCard に「位置はおおよそ」の注記が一斉に出てしまう。
        verified: row.verified === undefined ? undefined : Boolean(row.verified),
      };
    })
    .filter((row): row is Landmark => row !== null);
}

/**
 * 地図ページ用。公開の建物データ（map_landmarks、閲覧は全員可）を短い間隔（30秒）で全員に共有する。
 * 表示のたびに読んでいたのを置き換える。読めなかったとき（空）はキャッシュさせない。
 */
export const fetchPublicLandmarksCached = unstable_cache(
  async (): Promise<Landmark[]> => {
    const anon = createAnonClient();
    if (!anon) throw new Error("Supabase の環境変数が未設定です");
    const landmarks = await fetchLandmarksFromDb(anon as unknown as SupabaseClient<Database>);
    if (landmarks.length === 0) throw new Error("公開の建物データが空です");
    return landmarks;
  },
  ["public-map-landmarks-v2"],
  { revalidate: 30, tags: [PUBLIC_MAP_LAYOUT_CACHE_TAG] }
);
