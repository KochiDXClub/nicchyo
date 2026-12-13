/**
 * 公開してよい API レスポンスの Cache-Control を作る。
 * 文字列を各 route に直書きすると、秒数の書き間違いや書式のばらつきが出るので、ここで組み立てる。
 */
export function publicCacheHeaders(options: {
  staleWhileRevalidateSeconds?: number;
} & (
  | { maxAgeSeconds: number; sMaxAgeSeconds?: number }
  | { maxAgeSeconds?: number; sMaxAgeSeconds: number }
)): { "Cache-Control": string } {
  const parts = ["public"];
  if (options.maxAgeSeconds !== undefined) parts.push(`max-age=${options.maxAgeSeconds}`);
  if (options.sMaxAgeSeconds !== undefined) parts.push(`s-maxage=${options.sMaxAgeSeconds}`);
  if (options.staleWhileRevalidateSeconds !== undefined) {
    parts.push(`stale-while-revalidate=${options.staleWhileRevalidateSeconds}`);
  }
  return { "Cache-Control": parts.join(", ") };
}

/** 更新検知用など、ブラウザ・CDNで再利用しないレスポンス。 */
export function noStoreHeaders(): { "Cache-Control": string } {
  return { "Cache-Control": "no-store" };
}

/**
 * 本人にだけ返す API レスポンス（ログインが要るデータ・CSV など）の Cache-Control。
 * CDN や共有キャッシュに残さない。
 */
export function privateNoStoreHeaders(): { "Cache-Control": string } {
  return { "Cache-Control": "private, no-store" };
}

/** 保存済みの応答を再利用する前に毎回検証させる。 */
export function noCacheHeaders(): { "Cache-Control": string } {
  return { "Cache-Control": "no-cache" };
}
