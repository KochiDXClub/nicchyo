/**
 * 接続元 IP を取り出す。不正検知・監査ログ・レート制限（rateLimit.ts の getClientIp）は、すべてこの取り方にそろえる。
 *
 * x-forwarded-for は先頭ではなく末尾を使う。末尾は前段（Vercel のエッジ）が追記した値で、
 * クライアントが x-forwarded-for を偽装しても書き換えられない（先頭はクライアントが自由に入れられる）。
 * 取れないときは null を返す（"unknown" という文字列は IP として記録しない）。
 */
export function getForwardedClientIp(request: Request): string | null {
  // 空文字のヘッダーは「値なし」として次を見る（?? だと空文字で止まり、末尾を見ずに null になる）
  const ip =
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    null;
  return ip && ip !== "unknown" ? ip : null;
}
