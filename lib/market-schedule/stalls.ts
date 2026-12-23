import type { ScheduleAdminData } from "./adminTypes";
import { resolveSchedule } from "./resolve";

export type Size = { width: number | null; depth: number | null };
export type Clearance = "unknown" | "blocked" | "verified";
export type RecordSize = {
  kind: "request" | "site" | "allocation"; market_date: string | null; vendor_id: string | null;
  location_id: string | null; assignment_revision: number | null; width_mm: number | null; depth_mm: number | null;
  latitude: number | null; longitude: number | null; bearing: number | null; clearance: Clearance | null;
};
export type Measurements = { version: number; items: RecordSize[] };
export const unknownSize: Size = { width: null, depth: null };
export const sizeOf = (row?: Pick<RecordSize,"width_mm"|"depth_mm">): Size => ({ width: row?.width_mm ?? null, depth: row?.depth_mm ?? null });
export const labelSize = ({ width, depth }: Size) => width && depth
  ? `${width/1000} × ${depth/1000} m（${width*depth/1e6} ㎡）` : "寸法未確認";
export const toMm = (s: string) => s === "" ? null : /^\d{1,2}(\.\d{1,3})?$/.test(s) ? Math.round(Number(s)*1000) : NaN;
export const validSize = ({width,depth}: Size) => (width === null && depth === null) ||
  [width,depth].every(n => n !== null && Number.isInteger(n) && n >= 100 && n <= 30000);

type Point = [number,number];
export function footprint(site: RecordSize, {width,depth}: Size): Point[] | null {
  const { bearing, latitude, longitude } = site;
  if (bearing == null || latitude == null || longitude == null || !width || !depth) return null;
  // Local tangent plane. Bearing is the surveyed frontage direction clockwise from north.
  const a = bearing*Math.PI/180, x = Math.sin(a), y = Math.cos(a);
  const scale = 111320 * Math.cos(latitude*Math.PI/180);
  return [[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([i,j]) => [
    longitude + (i*width*x+j*depth*y)/(2000*scale),
    latitude + (i*width*y-j*depth*x)/(2000*111320),
  ]);
}

// 1cm以下の食い込みは、緯度経度の丸めで生じる誤差として「接している」とみなす。
const TOUCH_METERS = 0.01;
// Separating axes of both rectangles, in metres. Touching at an edge is not an overlap.
export function overlaps(a: Point[], b: Point[]) {
  const [lng,lat] = a[0], scale = Math.cos(lat*Math.PI/180);
  const [p,q] = [a,b].map(poly => poly.map(([x,y]): Point => [(x-lng)*111320*scale,(y-lat)*111320]));
  return [p,q].every(poly => [0,1].every(i => {
    const dx = poly[i+1][0]-poly[i][0], dy = poly[i+1][1]-poly[i][1], length = Math.hypot(dx,dy);
    const project = ([x,y]: Point) => (x*dy-y*dx)/length;
    const left = p.map(project), right = q.map(project);
    return Math.min(Math.max(...left),Math.max(...right)) - Math.max(Math.min(...left),Math.min(...right)) > TOUCH_METERS;
  }));
}

export function stallPlan(data: ScheduleAdminData, date: string, state: Measurements) {
  const rows = resolveSchedule(data,date);
  const items = state.items;
  const request = (vendor: string, day: string | null) => items.find(r => r.kind === "request" && r.vendor_id === vendor && r.market_date === day);
  const desired = (vendor: string) => sizeOf(request(vendor,date)?.width_mm ? request(vendor,date) : request(vendor,null));
  const sites = new Map(items.filter(r => r.kind === "site").map(r => [r.location_id,r]));
  // 区画を動かした・地図を復元したあとは、以前の位置で測った記録を今の位置の根拠にしない。
  const inPlace = (record: RecordSize) => {
    const place = data.places.find(p => p.id === record.location_id);
    return !!place && record.latitude === place.latitude && record.longitude === place.longitude;
  };
  const allocations = new Map<string, RecordSize>();
  const shapes = new Map<string,Point[]>();
  for (const row of rows) {
    if (row.state !== "scheduled" || row.source !== "override") continue;
    const id = row.locationId;
    const rev = data.overrides.find(o => o.location_id === id && o.market_date === date)?.revision;
    const record = items.find(r => r.kind === "allocation" && r.market_date === date && r.location_id === id &&
      r.vendor_id === row.vendorIds[0] && r.assignment_revision === rev);
    if (!record) continue;
    allocations.set(id,record);
    const polygon = inPlace(record) ? footprint(record,sizeOf(record)) : null;
    if (polygon) shapes.set(id,polygon);
  }
  function assess(id: string, size: Size) {
    const site = sites.get(id);
    if (!site || !inPlace(site)) return "要確認：位置・寸法未確認";
    if (site.clearance === "blocked") return "不可：通行帯・出入口等の制約";
    if (!size.width || !size.depth || !site.width_mm || !site.depth_mm) return "要確認：寸法未確認";
    if (size.width > site.width_mm || size.depth > site.depth_mm) return "不可：間口・奥行が不足";
    const shape = footprint(site,size);
    if (shape) for (const [other, polygon] of shapes) {
      if (other !== id && overlaps(shape,polygon)) return "不可：確定済み区画と重複";
    }
    if (!shape || site.clearance !== "verified") return "要確認：向き・隣接・通行条件";
    return "候補：確認済みの範囲内";
  }
  return { sites, request, desired, allocations, shapes, assess };
}
