/**
 * 丁目バッジ（縮小時に丁目ごとに出す印）の表示設定を、丁目ごとの既定と合わせて決める。
 * 設定（market_areas.badge_*）が無い項目は、既定の値（店の平均位置、既定のズーム範囲）を使う。
 */

export type ChomeBadgeSetting = {
  label: string;
  lat: number | null;
  lng: number | null;
  minZoom: number | null;
  maxZoom: number | null;
};

export type ChomeBadgePlacement = {
  lat: number;
  lng: number;
  minZoom: number;
  maxZoom: number;
};

/** 丁目の設定から、バッジの位置とズーム範囲を決める。位置は緯度経度の両方が揃っているときだけ使う */
export function resolveChomeBadge(
  setting: ChomeBadgeSetting | undefined,
  average: { lat: number; lng: number },
  defaultZoom: { min: number; max: number }
): ChomeBadgePlacement {
  const hasPoint = setting?.lat != null && setting?.lng != null;
  return {
    lat: hasPoint ? (setting.lat as number) : average.lat,
    lng: hasPoint ? (setting.lng as number) : average.lng,
    minZoom: setting?.minZoom ?? defaultZoom.min,
    maxZoom: setting?.maxZoom ?? defaultZoom.max,
  };
}

/** DB の行（市の丁目）から、表示設定の一覧へ変える */
export function toChomeBadgeSettings(
  rows: ReadonlyArray<{
    label: string;
    badge_lat: number | null;
    badge_lng: number | null;
    badge_min_zoom: number | null;
    badge_max_zoom: number | null;
  }>
): ChomeBadgeSetting[] {
  return rows.map((row) => ({
    label: row.label,
    lat: row.badge_lat,
    lng: row.badge_lng,
    minZoom: row.badge_min_zoom,
    maxZoom: row.badge_max_zoom,
  }));
}
