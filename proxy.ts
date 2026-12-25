import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/middleware";
import { canAccessCity, getRole, isModerator } from "@/lib/auth/permissions";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_HEADER,
  LOCALE_PATH_HEADER,
  isLocale,
  isLocalizablePath,
  localizePath,
  stripLocalePrefix,
} from "@/lib/i18n/config";
import {
  applyEnvironmentDefaults,
  EMPTY_PAGE_VISIBILITY_SETTINGS,
  isBlockedState,
  parsePageVisibilitySettings,
  resolvePageVisibility,
  toVisibilityRole,
  type PageVisibilitySettings,
} from "@/lib/pageVisibility";

// サイト設定（メンテナンスモード・ページ公開設定）: 60秒キャッシュ（warm インスタンス間で共有）
type SiteSettings = {
  maintenance: { enabled: boolean; message: string };
  pageVisibility: PageVisibilitySettings;
};
const DEFAULT_SITE_SETTINGS: SiteSettings = {
  maintenance: { enabled: false, message: "" },
  pageVisibility: EMPTY_PAGE_VISIBILITY_SETTINGS,
};
let siteSettingsCache: { value: SiteSettings; expiresAt: number } | null = null;
// 直近に取得に成功した値（期限切れでも保持）。取得失敗時のフォールバックに使う
let lastKnownSiteSettings: SiteSettings | null = null;
const SITE_SETTINGS_CACHE_TTL = 60_000;
// 取得失敗時は短TTLでフォールバック値をキャッシュし、障害中に毎リクエスト再試行する雪崩を防ぐ
const SITE_SETTINGS_FAILURE_TTL = 10_000;
const SITE_SETTINGS_FETCH_TIMEOUT_MS = 2_500;

function fallbackSiteSettings(): SiteSettings {
  // 初回から失敗した場合は従来どおり既定値（メンテ無効・全公開）
  const value = lastKnownSiteSettings ?? DEFAULT_SITE_SETTINGS;
  siteSettingsCache = { value, expiresAt: Date.now() + SITE_SETTINGS_FAILURE_TTL };
  return value;
}

// 本番の既定（管理者以外には本番マップを見せない）は、保存済み設定の取得に失敗したときも効かせる。
// ここを通さないと、DB が落ちた瞬間に公開側へ倒れる
async function getSiteSettings(): Promise<SiteSettings> {
  const settings = await fetchSiteSettings();
  return { ...settings, pageVisibility: applyEnvironmentDefaults(settings.pageVisibility) };
}

async function fetchSiteSettings(): Promise<SiteSettings> {
  if (siteSettingsCache && Date.now() < siteSettingsCache.expiresAt) {
    return siteSettingsCache.value;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return DEFAULT_SITE_SETTINGS;

  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/system_settings?key=in.(public,page_visibility)&select=key,value`,
      {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(SITE_SETTINGS_FETCH_TIMEOUT_MS),
      }
    );
    if (!res.ok) return fallbackSiteSettings();
    const rows = (await res.json()) as Array<{ key: string; value: Record<string, unknown> }>;
    const publicValue = rows.find((row) => row.key === "public")?.value;
    const visibilityValue = rows.find((row) => row.key === "page_visibility")?.value;
    const value: SiteSettings = {
      maintenance: {
        enabled: publicValue?.maintenanceMode === true,
        message:
          typeof publicValue?.maintenanceMessage === "string" ? publicValue.maintenanceMessage : "",
      },
      pageVisibility: parsePageVisibilitySettings(visibilityValue),
    };
    lastKnownSiteSettings = value;
    siteSettingsCache = { value, expiresAt: Date.now() + SITE_SETTINGS_CACHE_TTL };
    return value;
  } catch {
    return fallbackSiteSettings();
  }
}

const MAINTENANCE_SKIP_PREFIXES = ["/admin", "/api", "/_next", "/maintenance"];
const MAINTENANCE_SKIP_EXACT = ["/robots.txt", "/sitemap.xml", "/favicon.ico", "/auth/callback"];
// メンテ中でも管理者が再ログインしてメンテを解除できるよう、ログイン系はメンテ判定だけ免除する
// （公開設定の判定は引き続き対象）
// /city も同じ扱い：メンテナンス中でも市の担当者が荒天中止などを出せるようにしつつ、
// 管理画面の「ページ公開設定」で閉じたときは効くようにする
const MAINTENANCE_ONLY_SKIP_PREFIXES = ["/login", "/oauth", "/city"];

// 店舗データをそのまま返す API は、地図ページ（/map）と同じ公開設定で止める
const PREPARING_PATH = "/preparing";
const MAP_DATA_API_PREFIXES = ["/api/shops", "/api/grandma"];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

// Supabase がリフレッシュした Cookie を options（maxAge/path/sameSite/secure/httpOnly 等）ごと転写する
function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
}

/**
 * ブラウザがページそのものを開くリクエストか。<Link> の遷移・プリフェッチ（RSC）や、
 * 地図の Worker などの静的ファイルは対象にしない（英語の人だけ余計な 307 を挟まないため）。
 */
function isDocumentNavigation(request: NextRequest): boolean {
  if (request.headers.has("rsc") || request.headers.has("next-router-prefetch")) return false;
  const dest = request.headers.get("sec-fetch-dest");
  if (dest) return dest === "document";
  return (request.headers.get("accept") ?? "").includes("text/html");
}

/**
 * セッションを確認し、ユーザーと Cookie 転写先のレスポンスを返す。
 *
 * Supabase のログイン Cookie（名前が sb- で始まる）を持たない来訪者は、getUser() を呼んでも
 * 必ず未ログインになる。そこで認証サーバーへの往復を省き、user を null として扱う。
 * 大半の来訪者（公開ページを見るだけの人）はこの経路を通り、proxy の CPU 時間を大きく減らす。
 * Cookie がある人は従来どおり毎回 getUser() で検証する（改ざんや失効の判定はここで行う）。
 */
async function refreshSession(request: NextRequest) {
  const hasSessionCookie = request.cookies.getAll().some((cookie) => cookie.name.startsWith("sb-"));
  if (!hasSessionCookie) {
    return { user: null, supabaseResponse: NextResponse.next() };
  }
  const { supabase, getResponse } = createClient(request);
  // getUser() 内でセッションリフレッシュが起きると createClient 内の supabaseResponse が
  // 再代入されるため、呼び出し後に getResponse() で最新のレスポンスを取得する
  const { data: { user } } = await supabase.auth.getUser();
  return { user, supabaseResponse: getResponse() };
}

export async function proxy(request: NextRequest) {
  // /en/map のようなロケール付きURLは、ロケールを外した /map として以降の判定・描画を行う。
  // ロケールは URL のプレフィックス → Cookie → 日本語 の順で決める
  const { locale: prefixLocale, pathname } = stripLocalePrefix(request.nextUrl.pathname);
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = prefixLocale ?? (isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE);

  // 英語を選んだあとに /en の付いていないリンクをたどっても、URL が /en のまま保たれるようにする
  // （アプリ内リンクはロケールを知らないため）。ページ表示（GET）だけが対象
  if (
    !prefixLocale &&
    locale !== DEFAULT_LOCALE &&
    request.method === "GET" &&
    isDocumentNavigation(request) &&
    isLocalizablePath(pathname)
  ) {
    const url = request.nextUrl.clone();
    url.pathname = localizePath(pathname, locale);
    return NextResponse.redirect(url);
  }
  // 管理者・API・静的ファイルはメンテナンス判定・公開設定判定の対象外
  // /_next 配下に全静的アセットが含まれるため、ドット有無による判定は不要
  // /private は一般ログインユーザー向けのため、メンテナンス中は他ページと同様にブロックする
  const isPageRequest =
    !MAINTENANCE_SKIP_PREFIXES.some((p) => pathname.startsWith(p)) &&
    !MAINTENANCE_SKIP_EXACT.includes(pathname);
  const isMaintenanceTarget =
    isPageRequest && !MAINTENANCE_ONLY_SKIP_PREFIXES.some((p) => matchesPrefix(pathname, p));
  const siteSettings = isPageRequest ? await getSiteSettings() : DEFAULT_SITE_SETTINGS;

  // メンテナンスモードチェック
  if (isMaintenanceTarget && siteSettings.maintenance.enabled) {
    const url = request.nextUrl.clone();
    url.pathname = "/maintenance";
    url.search = "";
    return NextResponse.rewrite(url);
  }

  // セッション更新（Supabase Auth）。ログイン Cookie の無い来訪者は認証の往復を省く（下の関数の説明を参照）
  const { user, supabaseResponse } = await refreshSession(request);

  // パスベースのアクセス制御
  const appRole = getRole(user);

  if (pathname.startsWith("/admin") || pathname.startsWith("/moderator")) {
    const allowed = isModerator(appRole);
    if (!user || !allowed) {
      const redirectRes = NextResponse.redirect(new URL("/", request.url));
      copyCookies(supabaseResponse, redirectRes);
      return redirectRes;
    }
  }

  // 高知市（市役所）向け。city_official と admin だけ。moderator は入れない
  if (pathname === "/city" || pathname.startsWith("/city/")) {
    if (!user || !canAccessCity(appRole)) {
      const redirectRes = NextResponse.redirect(new URL("/", request.url));
      copyCookies(supabaseResponse, redirectRes);
      return redirectRes;
    }
  }

  if (pathname.startsWith("/my-shop") || pathname.startsWith("/vendor")) {
    if (!user || appRole !== "vendor") {
      // 未ログインならログイン画面へ（トップへ飛ばすと、ログインすれば開けることが分からない）。
      // ログイン済みで出店者でない人はトップへ
      const redirectRes = NextResponse.redirect(new URL(user ? "/" : "/login", request.url));
      copyCookies(supabaseResponse, redirectRes);
      return redirectRes;
    }
  }

  // 地図の店舗データを返す API。ページの redirect ではなく 404 を返して存在を伝えない
  if (MAP_DATA_API_PREFIXES.some((p) => matchesPrefix(pathname, p))) {
    const settings = (await getSiteSettings()).pageVisibility;
    const apiRole = toVisibilityRole(appRole, !!user);
    if (isBlockedState(resolvePageVisibility("/map", apiRole, settings).state)) {
      const denied = NextResponse.json({ error: "Not found" }, { status: 404 });
      denied.headers.set("cache-control", "private, no-store");
      copyCookies(supabaseResponse, denied);
      return denied;
    }
  }

  // ページ公開設定（管理画面で設定した「準備中」「非公開」ページをロール別に遮断）
  // 準備中は URL を保ったまま、あとで「準備中」ページに差し替える（CSP などの共通処理を通すため）
  let showPreparing = false;
  if (isPageRequest) {
    const visibilityRole = toVisibilityRole(appRole, !!user);
    // next.config の rewrite（/shops001 → /shops/001）は proxy より後に効くため、ここで正規化する
    const visibilityPath = pathname.replace(/^\/shops(\d{3})$/, "/shops/$1");
    const visibility = resolvePageVisibility(visibilityPath, visibilityRole, siteSettings.pageVisibility);
    showPreparing = visibility.state === "preparing";
    if (visibility.state === "private") {
      // リダイレクト先自身が非公開ならループになるためマップへ逃がす（常に公開）
      const target = visibility.redirectTo;
      const targetVisible =
        !isBlockedState(resolvePageVisibility(target, visibilityRole, siteSettings.pageVisibility).state);
      // マップ自身が見えないロール（本番の準備中など）を /map へ逃がすと二度転送になるので、トップへ戻す
      const mapVisible =
        !isBlockedState(resolvePageVisibility("/map", visibilityRole, siteSettings.pageVisibility).state);
      const destination = targetVisible && target !== visibilityPath ? target : mapVisible ? "/map" : "/";
      // トップ自身を非公開にした場合は逃がす先がない（転送するとループする）ので、準備中を見せる
      if (destination === visibilityPath) {
        showPreparing = true;
      } else {
        const redirectRes = NextResponse.redirect(new URL(destination, request.url));
        copyCookies(supabaseResponse, redirectRes);
        return redirectRes;
      }
    }
  }

  // ノンスを生成してCSPヘッダーに設定
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");

  // 管理画面の計測ページ（/admin/map-perf）が同一オリジンの iframe で /map?perf=1 を読み込む。
  // このときだけ frame-ancestors を 'self' に緩める（他オリジンからの埋め込みは引き続き禁止）。
  const isPerfFramedMap =
    pathname === "/map" && request.nextUrl.searchParams.get("perf") === "1";

  const csp = [
    "default-src 'self'",
    // 'strict-dynamic': nonce 付きスクリプトが動的にロードするスクリプトにも信頼を伝播
    // 'unsafe-inline': strict-dynamic 非対応の古いブラウザ向けフォールバック
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src 'self' https:${process.env.NODE_ENV === "development" ? " http://127.0.0.1:* ws://127.0.0.1:*" : ""}`,
    // MapLibre GL JS はタイルのデコードを blob: URL の Web Worker で行う
    "worker-src 'self' blob:",
    // 新規登録の Cloudflare Turnstile は iframe で認証枠を出す（無いと default-src で塞がれる）
    "frame-src 'self' https://challenges.cloudflare.com",
    isPerfFramedMap ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "report-uri /api/security/csp-report",
  ].join("; ");

  // ノンスをリクエストヘッダーに渡す（Server Components から参照可能）
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  requestHeaders.set(LOCALE_HEADER, locale);
  requestHeaders.set(LOCALE_PATH_HEADER, pathname);

  // 準備中のページは、URL はそのまま中身だけ /preparing に差し替える。
  // /en/… はロケールを外したパスへ書き換えて描画する（ブラウザのURLは /en/… のまま）
  let res: NextResponse;
  if (showPreparing) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = PREPARING_PATH;
    rewriteUrl.search = "";
    res = NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  } else if (prefixLocale) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = pathname;
    res = NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  } else {
    res = NextResponse.next({ request: { headers: requestHeaders } });
  }
  // 選んだ言語を覚える。/en が付いていないリンクをたどっても同じ言語で表示するため
  if (prefixLocale && cookieLocale !== prefixLocale) {
    res.cookies.set(LOCALE_COOKIE, prefixLocale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }

  // レスポンスにCSPヘッダーとSupabase Cookieを設定（リフレッシュ後の最新 Cookie を使用）
  res.headers.set("content-security-policy", csp);
  copyCookies(supabaseResponse, res);

  return res;
}

export const config = {
  matcher: [
    // 静的アセット（public/images 等）と、セッション・CSP・公開設定が不要な公開POSTの
    // /api/analytics/* は proxy（auth.getUser の往復）を通さない
    "/((?!_next/static|_next/image|favicon.ico|maplibre/maplibre-gl-(?:shared|worker)\\.mjs$|images/|api/analytics/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff|woff2)$).*)",
  ],
};
