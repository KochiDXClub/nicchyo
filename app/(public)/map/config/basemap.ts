/**
 * ベクター背景（OpenFreeMap）の接続先。
 *
 * 地図本体（MapViewMapLibre）と、HTML の時点で先読みする page.tsx が
 * 必ず同じ URL を指すように、ここを唯一の定義元にする。
 */
export const OPENFREEMAP_ORIGIN = "https://tiles.openfreemap.org";

/** MapLibre に渡すスタイル */
export const OPENFREEMAP_STYLE_URL = `${OPENFREEMAP_ORIGIN}/styles/positron`;

/** スタイルが参照する TileJSON。タイル本体は更新されるため URL を固定しない。 */
export const OPENFREEMAP_TILEJSON_URL = `${OPENFREEMAP_ORIGIN}/planet`;
/** 公開マップ用：スタイルと TileJSON を同じサイトから一度に受け取る。 */
export const PUBLIC_VECTOR_STYLE_PATH = "/api/map/basemap-style";

/**
 * ラスター背景（CARTO）で先に接続しておく origin。
 *
 * タイルは a〜d の 4 サブドメインに分散して取りに行くが、接続ごとに DNS + TLS が要るので、
 * 最初の画面で最も使われる 2 つだけ先に済ませる（MapViewMapLibre の CARTO_TILES と同じホスト）。
 */
export const CARTO_PRECONNECT_ORIGINS = [
  "https://a.basemaps.cartocdn.com",
  "https://b.basemaps.cartocdn.com",
] as const;
