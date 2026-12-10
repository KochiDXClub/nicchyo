import { revalidateCategories } from "@/lib/categories/server";
import { NextResponse } from "next/server";
import { createAdminClient, authorizeAdmin } from "./_helpers";
import { guardAdminWrite } from "@/lib/admin/shopApiGuard";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { revalidatePublicShops } from "@/app/(public)/map/services/shopCache";
import { revalidateShopTranslations } from "@/lib/i18n/shopTranslation.server";
import { parseCategoryInput } from "@/lib/categories/input";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Category } from "@/lib/categories/catalog";
export type { Category } from "@/lib/categories/catalog";

export async function GET() {
  const { error } = await authorizeAdmin();
  if (error) return NextResponse.json({ error }, { status: 403 });

  const dc = createAdminClient();
  if (!dc) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const { data, error: dbError } = await dc
    .from("categories")
    .select("id, name, name_en, created_at")
    .order("name", { ascending: true });

  if (dbError) {
    return NextResponse.json({ error: "データ取得に失敗しました" }, { status: 500 });
  }

  return NextResponse.json({ categories: data as Category[] });
}

export async function POST(req: Request) {
  // 同一オリジン → 管理者の認可 → 管理者ごとの回数制限 → JSON の読み取り（ほかの管理 API の書き込みと同じ入口）
  const guard = await guardAdminWrite(req, { bucket: "admin-categories-create", limit: 30, json: true });
  if ("error" in guard) return guard.error;
  const { user, role, adminClient: dc, ip } = guard.ctx;

  const body = (guard.body ?? {}) as { name?: string; nameEn?: unknown };
  const parsed = parseCategoryInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { name, nameEn } = parsed;

  // 重複チェック
  const { data: existing } = await dc
    .from("categories")
    .select("id")
    .eq("name", name)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ error: "同じ名前のカテゴリがすでに存在します" }, { status: 409 });
  }

  const { data, error: dbError } = await dc
    .from("categories")
    .insert({ name, name_en: nameEn })
    .select("id, name, name_en, created_at")
    .single();

  if (dbError) {
    return NextResponse.json({ error: "作成に失敗しました" }, { status: 500 });
  }

  await logAdminAudit(
    dc,
    { id: user.id, email: user.email, role },
    {
      action: "category_created",
      targetType: "category",
      targetId: (data as Category).id,
      details: JSON.stringify({ name, nameEn }),
      ipAddress: ip,
    }
  );

  revalidateCategories();
  revalidatePublicShops();
  revalidateShopTranslations();
  return NextResponse.json({ category: data as Category }, { status: 201 });
}
