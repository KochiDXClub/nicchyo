import { NextResponse } from "next/server";
import { guardAdminWrite, guardAdminWriteById, UUID_RE } from "@/lib/admin/shopApiGuard";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { requireCityApi, type CityApiContext } from "@/lib/auth/requireCityApi";
import { isAdmin } from "@/lib/auth/permissions";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { fetchAllRows } from "@/lib/supabase/fetchAllRows";
import { loadStoryOccurrences } from "./occurrences.server";

const writeGuard = { authorize: requireCityApi, bucket: "city-story-notices-write", limit: 30, json: true };
const noticeFields = "id,market_id,event_date,title,description,is_published";
const allowedPublishKeys = ["title", "body", "published"];

function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: privateNoStoreHeaders() });
}

function parseContent(body: unknown, create: boolean) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  const keys = create ? [...allowedPublishKeys, "marketId", "date"] : allowedPublishKeys;
  if (Object.keys(fields).some((key) => !keys.includes(key))) return null;
  const title = typeof fields.title === "string" ? fields.title.trim() : "";
  const description = typeof fields.body === "string" ? fields.body.trim() : "";
  if (!title || title.length > 100 || !description || description.length > 1000 || typeof fields.published !== "boolean") {
    return null;
  }
  return { title, description, is_published: fields.published };
}

async function publicMarketIds({ adminClient }: CityApiContext) {
  const { data, error } = await adminClient.from("markets").select("id").eq("is_public", true);
  if (error) throw new Error("公開する市を取得できませんでした");
  return data.map(({ id }) => id);
}

async function listNotices(ctx: CityApiContext, marketIds: string[]) {
  if (marketIds.length === 0) return [];
  let query = ctx.adminClient.from("market_events").select(noticeFields)
    .eq("category", "notice").is("end_date", null).in("market_id", marketIds)
    .order("event_date", { ascending: false }).order("id");
  if (!isAdmin(ctx.role)) query = query.eq("created_by", ctx.user.id);
  const { data, error, truncated } = await fetchAllRows(
    (from, to) => query.range(from, to), { label: "staff_story_notices" },
  );
  if (error || truncated) throw new Error("お知らせを取得できませんでした");
  return data.map((row) => ({
    id: row.id, marketId: row.market_id, date: row.event_date,
    title: row.title, body: row.description ?? "", published: row.is_published,
  }));
}

export async function listStaffStoryNotices() {
  const ctx = await requireCityApi();
  if ("error" in ctx) return ctx.error;
  try {
    const [{ occurrences }, marketIds] = await Promise.all([
      loadStoryOccurrences({ futureOnly: true }), publicMarketIds(ctx),
    ]);
    const notices = await listNotices(ctx, marketIds);
    return json({
      occurrences: occurrences.map(({ marketId, marketSlug, marketName, date, status }) => ({
        marketId, marketSlug, marketName, date, status,
      })),
      notices,
    });
  } catch {
    return json({ error: "開催回または開催回のお知らせを取得できませんでした" }, 503);
  }
}

export async function createStaffStoryNotice(request: Request) {
  const guard = await guardAdminWrite(request, writeGuard);
  if ("error" in guard) return guard.error;
  const { ctx, body } = guard;
  const content = parseContent(body, true);
  if (!content) return json({ error: "件名・本文・公開状態を入力してください" }, 400);
  const { marketId, date } = body as Record<string, unknown>;
  if (typeof marketId !== "string" || !UUID_RE.test(marketId) ||
      typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return json({ error: "市と開催日を選んでください" }, 400);
  }

  // The public story calendar is authoritative for dates, including closed/cancelled markets.
  try {
    const { occurrences } = await loadStoryOccurrences({ futureOnly: true });
    if (!occurrences.some((day) => day.marketId === marketId && day.date === date)) {
      return json({ error: "選択できる開催回ではありません" }, 400);
    }
  } catch {
    return json({ error: "開催回を確認できませんでした" }, 503);
  }

  const { data, error } = await ctx.adminClient.from("market_events")
    .insert({ ...content, market_id: marketId, event_date: date, end_date: null, category: "notice", created_by: ctx.user.id })
    .select("id").single();
  if (error) return json({ error: "お知らせを保存できませんでした" }, 500);
  await logAdminAudit(ctx.adminClient, { id: ctx.user.id, email: ctx.user.email, role: ctx.role }, {
    action: "event_created", targetType: "market_event", targetId: data.id, ipAddress: ctx.ip,
    details: JSON.stringify({ marketId, date, published: content.is_published }),
  });
  return json({ ok: true }, 201);
}

export async function updateStaffStoryNotice(request: Request, params: Promise<{ id: string }>) {
  const guard = await guardAdminWriteById(request, params, writeGuard);
  if ("error" in guard) return guard.error;
  const { ctx, body } = guard;
  const content = parseContent(body, false);
  if (!content) return json({ error: "件名・本文・公開状態を入力してください。開催回は変更できません" }, 400);

  let marketIds: string[];
  try {
    marketIds = await publicMarketIds(ctx);
  } catch {
    return json({ error: "お知らせの対象を確認できませんでした" }, 503);
  }
  const notFound = () => json({ error: "対象のお知らせが見つかりません" }, 404);
  if (marketIds.length === 0) return notFound();
  // Scope the write itself so a missing or out-of-scope row cannot be modified.
  let query = ctx.adminClient.from("market_events").update(content)
    .eq("id", ctx.id).eq("category", "notice").is("end_date", null).in("market_id", marketIds);
  if (!isAdmin(ctx.role)) query = query.eq("created_by", ctx.user.id);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return json({ error: "お知らせを保存できませんでした" }, 500);
  if (!data) return notFound();
  await logAdminAudit(ctx.adminClient, { id: ctx.user.id, email: ctx.user.email, role: ctx.role }, {
    action: "event_updated", targetType: "market_event", targetId: ctx.id, ipAddress: ctx.ip,
    details: JSON.stringify({ published: content.is_published }),
  });
  return json({ ok: true });
}
