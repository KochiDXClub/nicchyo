/**
 * 出店位置の番号の表示（例: su005）。
 * 接頭語は市の marker_prefix、番号は market_locations.marker_no（1〜999）。
 * どちらかが無いときは表示しない（null）。
 */
export function formatMarkerCode(prefix: string | null | undefined, markerNo: number | null | undefined): string | null {
  if (!prefix || markerNo == null || !Number.isInteger(markerNo) || markerNo < 1 || markerNo > 999) return null;
  return `${prefix}${String(markerNo).padStart(3, "0")}`;
}
