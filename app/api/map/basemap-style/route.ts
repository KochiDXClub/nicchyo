import { noStoreHeaders, publicCacheHeaders } from "@/lib/http/cacheHeaders";
import {
  OPENFREEMAP_ORIGIN,
  OPENFREEMAP_STYLE_URL,
  OPENFREEMAP_TILEJSON_URL,
} from "@/app/(public)/map/config/basemap";

// TileJSON のタイル URL は定期的に変わる。アプリに固定せず、短い周期で取り直す。
const REVALIDATE_SECONDS = 900;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isOpenFreeMapTile(value: unknown): value is string {
  if (typeof value !== "string" || !["{z}", "{x}", "{y}"].every((token) => value.includes(token))) return false;
  try {
    return new URL(value).origin === OPENFREEMAP_ORIGIN;
  } catch {
    return false;
  }
}

async function fetchMetadata(url: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(url, {
    next: { revalidate: REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return null;
  return record(await response.json());
}

/** 背景のスタイルとタイル接続先を1回で届ける。タイルや画像本体の転送は行わない。 */
export async function GET() {
  try {
    const [style, tileJSON] = await Promise.all([
      fetchMetadata(OPENFREEMAP_STYLE_URL),
      fetchMetadata(OPENFREEMAP_TILEJSON_URL),
    ]);
    const sources = record(style?.sources);
    const vector = record(sources?.openmaptiles);
    const tiles = tileJSON?.tiles;
    if (style?.version === 8 && Array.isArray(style.layers) &&
        vector?.type === "vector" && vector.url === OPENFREEMAP_TILEJSON_URL &&
        Array.isArray(tiles) && tiles.length > 0 && tiles.every(isOpenFreeMapTile) &&
        typeof tileJSON?.attribution === "string" && tileJSON.attribution.length > 0) {
      const { url: _url, ...inlineVector } = vector;
      const source = {
        ...inlineVector,
        tiles,
        attribution: tileJSON.attribution,
        ...(typeof tileJSON.minzoom === "number" ? { minzoom: tileJSON.minzoom } : {}),
        ...(typeof tileJSON.maxzoom === "number" ? { maxzoom: tileJSON.maxzoom } : {}),
        ...(Array.isArray(tileJSON.bounds) && tileJSON.bounds.length === 4 &&
          tileJSON.bounds.every((v) => typeof v === "number") ? { bounds: tileJSON.bounds } : {}),
        ...(tileJSON.scheme === "tms" ? { scheme: "tms" } : {}),
      };
      return Response.json({ ...style, sources: { ...sources, openmaptiles: source } }, {
        headers: publicCacheHeaders({ maxAgeSeconds: 60, sMaxAgeSeconds: REVALIDATE_SECONDS, staleWhileRevalidateSeconds: REVALIDATE_SECONDS }),
      });
    }
  } catch {
    // タイムアウトや上流の形式変更でも、従来の取得経路を使えるようにする。
  }
  return new Response(null, {
    status: 307,
    headers: { ...noStoreHeaders(), Location: OPENFREEMAP_STYLE_URL },
  });
}
