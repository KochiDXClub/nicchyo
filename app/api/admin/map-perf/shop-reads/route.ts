import { NextResponse } from "next/server";
import { fetchVendorShopBaseRows } from "@/app/(public)/map/services/shopDb";
import { guardAdminWrite } from "@/lib/admin/shopApiGuard";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { createAnonClient } from "@/lib/supabase/anonClient";
import type { TableRead } from "@/lib/supabase/fetchAllRows";

export type ShopReadReport = {
  durationMs: number;
  tables: TableRead[];
};

/** 明示操作だけで実行。公開地図の基本データ再取得と同じ匿名権限・並列度で測る。 */
export async function POST(request: Request) {
  const guard = await guardAdminWrite(request, { bucket: "map-perf-shop-reads", limit: 6 });
  if ("error" in guard) return guard.error;

  const headers = privateNoStoreHeaders();
  try {
    const db = createAnonClient();
    if (!db) return NextResponse.json({ error: "接続設定を確認してください" }, { status: 503, headers });
    const tables: TableRead[] = [];
    const start = performance.now();
    await fetchVendorShopBaseRows(db, (table) => tables.push(table));
    const durationMs = performance.now() - start;
    tables.sort((a, b) => b.durationMs - a.durationMs);
    return NextResponse.json({ durationMs, tables } satisfies ShopReadReport, { headers });
  } catch {
    return NextResponse.json({ error: "店舗データの計測に失敗しました" }, { status: 500, headers });
  }
}
