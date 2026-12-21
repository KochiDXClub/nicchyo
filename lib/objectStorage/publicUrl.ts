/**
 * R2 の公開バケットの配信 URL（R2_PUBLIC_BASE_URL の下）かを判定する。
 * https で、配信 URL と同じオリジン・同じパスの下にあり、prefix（例: "shops/"）で始まるときだけ true。
 * R2_PUBLIC_BASE_URL はサーバーの環境変数なので、ブラウザでは常に false になる。
 */
export function isPublicMediaUrl(
  value: string,
  prefix = "",
  baseUrl: string | undefined = process.env.R2_PUBLIC_BASE_URL,
): boolean {
  if (!baseUrl?.trim()) return false;
  try {
    const url = new URL(value);
    const base = new URL(`${baseUrl.trim().replace(/\/+$/, "")}/`);
    return url.protocol === "https:" && url.origin === base.origin && url.pathname.startsWith(`${base.pathname}${prefix}`);
  } catch {
    return false;
  }
}
