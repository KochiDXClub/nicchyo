// 地図と店舗ページはサーバーでもデータを読むため、ブラウザとNext.jsが同じ固定データを使う。
import { createServer } from "node:http";

const vendors = [
  { id: "vendor-a", public_shop_id: 1001, shop_name: "空色農園" },
  { id: "vendor-b", public_shop_id: 1002, shop_name: "若葉青果" },
];
const tables = {
  markets: [{ id: "market-a", slug: "nichiyo", name: "日曜市", weekday: 0 }],
  vendors,
  categories: [{ id: "category-a", name: "生活雑貨と手づくりの道具・アクセサリー", created_at: "2026-01-01" }],
  products: [
    { id: "product-a", vendor_id: "vendor-a", name: "青空小なす", sort_order: 1, price: 350 },
    { id: "product-b", vendor_id: "vendor-b", name: "春キャベツ", sort_order: 1, price: 200 },
  ],
};

createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const table = url.pathname.split("/").pop();
  const rows = tables[table] ?? [];
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Content-Range", `*/${rows.length}`);
  const data = table === "public_schedule_rollout" ? { enabled: true } : rows;
  res.end(JSON.stringify(data));
}).listen(3115, "127.0.0.1");
