import { publicCacheHeaders } from "@/lib/http/cacheHeaders";
import { NextResponse } from "next/server";
import { fetchCategories } from "@/lib/categories/server";
// 表示のたびに作り直さない。カテゴリはめったに変わらないので、60 秒ごとに作り直す（データは fetchCategories でもキャッシュ済み）
export const revalidate = 60;
export async function GET() {
  try { return NextResponse.json({ categories: await fetchCategories() }, { headers: publicCacheHeaders({ maxAgeSeconds: 0, sMaxAgeSeconds: 30 }) }); }
  catch { return NextResponse.json({ error: "カテゴリの取得に失敗しました" }, { status: 503 }); }
}
