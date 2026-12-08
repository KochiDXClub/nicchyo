/**
 * 主な商品の一覧を、products の行から作る。
 *
 * 商品の正本は products テーブル。sort_order が入っている行が「主な商品」で、その順に並べる
 * （null は一覧に出さない行。今週の商品の写真のためだけの行など）。
 * 返す形は、以前の vendors.main_products（名前の配列）/ main_product_prices（名前 → 値段）と同じ。
 * 地図・AI 案内・翻訳の原文（ハッシュ）は、切り替える前と同じ結果になる。
 */

export type ListedProductRow = {
  name: string | null;
  sort_order: number | null;
  price: number | null;
};

export type ListedProducts = {
  /** 主な商品の名前（並び順） */
  names: string[];
  /** 主な商品の値段（円）。未設定は null */
  prices: Record<string, number | null>;
};

export function listedProducts(rows: readonly ListedProductRow[]): ListedProducts {
  const listed = rows
    .filter((row): row is { name: string; sort_order: number; price: number | null } => Boolean(row.name) && row.sort_order !== null)
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order);

  const seen = new Set<string>();
  const names: string[] = [];
  const prices: Record<string, number | null> = {};
  for (const row of listed) {
    if (seen.has(row.name)) continue;
    seen.add(row.name);
    names.push(row.name);
    prices[row.name] = row.price ?? null;
  }
  return { names, prices };
}

/** 店舗ごとに products の行をまとめる（vendor_id の無い行は飛ばす） */
export function groupRowsByVendor<T extends { vendor_id: string | null }>(rows: readonly T[]): Map<string, T[]> {
  const byVendor = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.vendor_id) continue;
    const list = byVendor.get(row.vendor_id);
    if (list) list.push(row);
    else byVendor.set(row.vendor_id, [row]);
  }
  return byVendor;
}
