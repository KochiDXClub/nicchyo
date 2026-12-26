import type { StallPlace } from "@/lib/market/stallPosition";

/**
 * 追手筋の実際の形（車道・中央分離帯・横断歩道）と、そこから求める屋台の推定位置。
 *
 * 2D の地図の道（map_route_points）は見やすくした線で、実際の道とは数 m ずれる。こちらは実物の寸法で、
 * 中心線と横断歩道は OpenStreetMap、幅は資料（全幅 27m・中央分離帯 4.7m）。
 * 3D スタジオ（nicchyo-3d-studio の src/scene/otesuji.ts）と同じ値を使う。直すときは両方を直す。
 */
type LatLng = { lat: number; lng: number };
/** 原点からの m（東, 北） */
type Point = readonly [east: number, north: number];

const ORIGIN = { lat: 33.5615, lng: 133.5385, metresPerLat: 110922, metresPerLng: 92876 };
const AXIS: Point[] = [
  [-447, -101.8], [-385.7, -86.3], [-367.6, -81.1], [-253.9, -53.3], [-237.1, -46.7], [-92, -4.8], [-65, 2], [38.5, 27.4],
  [57.9, 31.7], [150.7, 52.9], [179.9, 59.6], [244.9, 73.6], [262.6, 75.1], [329.8, 75.6], [364.5, 75.7], [420.4, 75.3], [431, 75.2],
];
/** 中心から、分離帯の縁・車道の縁・歩道の外側までの距離（m） */
const HALF = { median: 2.35, curb: 9.2, edge: 13.4 };
/** 追手筋を渡る横断歩道の、東西の位置 */
const CROSSINGS = [-385.7, -367.6, -253.9, -237.1, -92, -65, 38.5, 57.9, 150.7, 179.9, 244.9, 262.6, 364.5, 420.4];
/** 屋台の奥行き（m）。推定 */
const DEPTH = 2;
/** 市の日は南の車道を閉じ、その両脇に並ぶ。left は中央分離帯の側、right は歩道の側（北が正） */
const ROWS = { left: -(HALF.median + DEPTH / 2), right: -(HALF.curb - DEPTH / 2) };
const MARKET_ROAD = "main";

const toLocal = ({ lat, lng }: LatLng): Point => [(lng - ORIGIN.lng) * ORIGIN.metresPerLng, (lat - ORIGIN.lat) * ORIGIN.metresPerLat];
const toLatLng = ([east, north]: Point): LatLng => ({ lat: ORIGIN.lat + north / ORIGIN.metresPerLat, lng: ORIGIN.lng + east / ORIGIN.metresPerLng });

const LENGTHS = AXIS.slice(1).map(([x, y], i) => Math.hypot(x - AXIS[i][0], y - AXIS[i][1]));
const STARTS = LENGTHS.reduce<number[]>((list, length) => [...list, list[list.length - 1] + length], [0]);
/** 各点での、北向きの長さ 1 の向き。折れ目では前後の平均 */
const NORMALS = AXIS.map((_, i): Point => {
  const [a, b] = [AXIS[Math.max(0, i - 1)], AXIS[Math.min(AXIS.length - 1, i + 1)]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
});

/** 西の端からの道のり s と、中心から北への距離 o の地点 */
function onStreet(s: number, o: number): Point {
  let i = LENGTHS.length - 1;
  while (i > 0 && STARTS[i] > s) i -= 1;
  const t = (s - STARTS[i]) / LENGTHS[i];
  const at = (k: 0 | 1) => AXIS[i][k] + (AXIS[i + 1][k] - AXIS[i][k]) * t + (NORMALS[i][k] + (NORMALS[i + 1][k] - NORMALS[i][k]) * t) * o;
  return [at(0), at(1)];
}

/** いちばん近い、西の端からの道のり */
function nearestAlong([east, north]: Point): number {
  let best = { gap: Infinity, s: 0 };
  LENGTHS.forEach((length, i) => {
    const [[x, y], [toX, toY]] = [AXIS[i], AXIS[i + 1]];
    const t = Math.max(0, Math.min(1, ((east - x) * (toX - x) + (north - y) * (toY - y)) / length ** 2));
    const gap = Math.hypot(east - x - (toX - x) * t, north - y - (toY - y) * t);
    if (gap < best.gap) best = { gap, s: STARTS[i] + length * t };
  });
  return best.s;
}

type Placed = Pick<StallPlace, "latitude" | "longitude" | "road_id" | "road_side">;

/** 記録が無い区画の、推定の位置。追手筋は道のりと道の側だけを使う。ほかの道は 2D の位置のまま */
export function estimateStallPosition({ latitude: lat, longitude: lng, road_id, road_side }: Placed): LatLng {
  if (road_id !== MARKET_ROAD || !road_side) return { lat, lng };
  return toLatLng(onStreet(nearestAlong(toLocal({ lat, lng })), ROWS[road_side]));
}

/** 歩く順。道・列ごとに、西から東へ */
export function compareAlongStreet(a: Placed, b: Placed): number {
  const key = (place: Placed) => `${place.road_id === MARKET_ROAD ? 0 : 1}${place.road_id ?? ""}${place.road_side ?? ""}`;
  return key(a).localeCompare(key(b)) || a.longitude - b.longitude;
}

/** 航空写真に重ねる目印。写真では木と影に隠れる、車道の縁と横断歩道 */
export function streetGuides(): GeoJSON.FeatureCollection {
  const position = (point: Point): GeoJSON.Position => {
    const { lat, lng } = toLatLng(point);
    return [lng, lat];
  };
  const line = (kind: string, points: Point[]): GeoJSON.Feature => ({ type: "Feature", properties: { kind }, geometry: { type: "LineString", coordinates: points.map(position) } });
  const band = (kind: string, from: number, to: number): GeoJSON.Feature => {
    const ring = [...STARTS.map((s) => onStreet(s, from)), ...STARTS.map((s) => onStreet(s, to)).reverse()];
    return { type: "Feature", properties: { kind }, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]].map(position)] } };
  };
  const bands = [band("road", HALF.curb, HALF.median), band("road", -HALF.median, -HALF.curb), band("median", HALF.median, -HALF.median)];
  const edges = [HALF.median, HALF.curb, HALF.edge].flatMap((o) => [o, -o]).map((o) => line(Math.abs(o) === HALF.edge ? "edge" : "curb", STARTS.map((s) => onStreet(s, o))));
  const crossings = CROSSINGS.map((x) => {
    const i = Math.max(0, AXIS.findIndex(([east]) => east >= x) - 1);
    const s = STARTS[i] + ((x - AXIS[i][0]) / (AXIS[i + 1][0] - AXIS[i][0])) * LENGTHS[i];
    return line("crossing", [onStreet(s, HALF.curb), onStreet(s, -HALF.curb)]);
  });
  return { type: "FeatureCollection", features: [...bands, ...edges, ...crossings] };
}
