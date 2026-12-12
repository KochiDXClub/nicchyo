import { NextRequest, NextResponse } from "next/server";
import { guardAdminWrite } from "@/lib/admin/shopApiGuard";
import { hasCronSecret } from "@/lib/security/cronAuth";
import { DEFAULT_LOCALE, LOCALES, isLocale, type Locale } from "@/lib/i18n/config";
import { syncShopTranslations } from "@/lib/i18n/shopTranslation.server";
import { fetchPublicShopProfiles } from "@/app/(public)/map/services/shopCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 1回の実行で訳す店の上限。AIの費用と実行時間を抑える。残りは次の実行で訳される */
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

/** 翻訳先のロケール（日本語は原文なので除く） */
const TARGET_LOCALES = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

async function runTranslations(locales: Locale[], limit: number) {
  // 期限と公開店舗の一覧を全言語で共有し、保存・キャッシュ更新の時間を残す。
  const signal = AbortSignal.timeout((maxDuration - 30) * 1000);
  const shops = await fetchPublicShopProfiles();
  const results = [];
  for (const locale of locales) {
    results.push(await syncShopTranslations({ shops, locale, limit, signal }));
  }
  return results;
}

function parseLimit(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

// 定期実行用（Vercel Cron は GET を送る）。CRON_SECRET が合うときだけ動く
export async function GET(req: NextRequest) {
  if (!hasCronSecret(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const results = await runTranslations(TARGET_LOCALES, DEFAULT_LIMIT);
    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error("[shop-translations]", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

// 手動実行用（管理者）。body: { locale?: "en", limit?: number }
export async function POST(req: NextRequest) {
  const guard = await guardAdminWrite(req, {
    bucket: "admin-shop-translations",
    limit: 6,
    json: req.body !== null,
  });
  if ("error" in guard) return guard.error;

  const body = req.body === null ? {} : guard.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { locale = TARGET_LOCALES[0], limit } = body as { locale?: unknown; limit?: unknown };
  if (!isLocale(locale) || locale === DEFAULT_LOCALE) {
    return NextResponse.json({ error: "locale が正しくありません" }, { status: 400 });
  }

  try {
    const [result] = await runTranslations([locale], parseLimit(limit));
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    console.error("[shop-translations]", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}
