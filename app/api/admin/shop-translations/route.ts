import { alreadyRunning, runSyncJob } from "@/lib/admin/runSyncJob";
import { createAdminServiceClient } from "@/lib/auth/requireAdminApi";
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

function runTranslations(source: "manual" | "scheduled", locales: Locale[], limit: number) {
  return runSyncJob("shop-translations", source, maxDuration, async (context) => {
    const db = createAdminServiceClient();
    const { data: runId, error } = await db.rpc("begin_shop_translation", { p_source: source });
    if (error?.code === "23505") return alreadyRunning();
    if (error) throw error;
    if (runId === null && source === "scheduled") {
      context.phase = "skipped";
      return NextResponse.json({ ok: true, results: [], skipped: "already_completed" });
    }
    if (!runId) throw new Error("Missing translation run");
    context.runId = runId;
    context.phase = "work";
    const { signal } = context;
    const results = [];
    let status: "succeeded" | "partial" | "failed" | "interrupted";
    try {
      const shops = await fetchPublicShopProfiles();
      for (const locale of locales) {
        if (signal.aborted) break;
        const result = await syncShopTranslations({ shops, locale, limit, signal });
        results.push(result);
        context.processed += result.translated;
        context.failed += result.failed;
      }
      signal.throwIfAborted();
      status = context.failed ? "partial" : "succeeded";
    } catch {
      status = signal.aborted ? "interrupted" : "failed";
    }

    context.phase = "finish";
    const { error: finishError } = await db.rpc("finish_shop_translation", {
      p_run_id: runId,
      p_status: status,
      p_translated: context.processed,
      p_failed: context.failed,
    });
    if (finishError) throw finishError;
    if (status === "failed" || status === "interrupted") {
      context.phase = "work";
      throw new Error("Translation batch incomplete");
    }
    return NextResponse.json(source === "scheduled" ? { ok: true, results } : { ok: true, result: results[0] });
  });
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
  return runTranslations("scheduled", TARGET_LOCALES, DEFAULT_LIMIT);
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

  return runTranslations("manual", [locale], parseLimit(limit));
}
