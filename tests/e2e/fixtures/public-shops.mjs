// 地図と店舗ページはサーバーでもデータを読むため、ブラウザとNext.jsが同じ固定データを使う。
import { createServer } from "node:http";

const vendors = [
  { id: "vendor-a", public_shop_id: 1001, shop_name: "空色農園" },
  { id: "vendor-b", public_shop_id: 1002, shop_name: "若葉青果" },
  // 出店確認専用の配置。検索テストの2店は未配置のままにする。
  { id: "vendor-attendance", public_shop_id: 1003, shop_name: "出店確認テスト店" },
];
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
const sunday = new Date(`${today}T00:00:00Z`);
sunday.setUTCDate(sunday.getUTCDate() + (7 - sunday.getUTCDay()) % 7);
const marketDate = sunday.toISOString().slice(0, 10);

const tables = {
  markets: [{ id: "market-a", slug: "nichiyo", name: "日曜市", weekday: 0 }],
  map_landmarks: [
    { key: "restroom-a", name: "試験用のお手洗い", category: "restroom", latitude: 33.56145, longitude: 133.53485 },
    { key: "rest-a", name: "試験用の休憩所", category: "rest", latitude: 33.56139, longitude: 133.53498 },
    { key: "tram-a", name: "試験用の電停", category: "transit", latitude: 33.56136, longitude: 133.53499 },
    { key: "landmark-a", name: "試験用の観光地", category: "landmark", latitude: 33.56130, longitude: 133.53483 },
  ].map((row) => ({ ...row, image_url: "/favicon.ico", width_px: 24, height_px: 24, show_at_min_zoom: true })),
  vendors,
  market_locations: [{
    id: "location-a", market_id: "market-a", store_number: 1, marker_no: 1,
    latitude: 33.56155, longitude: 133.53480, district: null,
  }],
  location_assignments: [{ vendor_id: "vendor-attendance", location_id: "location-a", market_date: marketDate }],
  categories: [{ id: "category-a", name: "生活雑貨と手づくりの道具・アクセサリー", created_at: "2026-01-01" }],
  products: [
    { id: "product-a", vendor_id: "vendor-a", name: "青空小なす", sort_order: 1, price: 350 },
    { id: "product-b", vendor_id: "vendor-b", name: "春キャベツ", sort_order: 1, price: 200 },
  ],
};

createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  // 隔離されたブラウザテスト専用の管理者。実際のSupabaseには接続しない。
  if (url.pathname === "/auth/v1/user") {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    const token = req.headers.authorization;
    if (req.method === "OPTIONS") return res.end();
    if (token?.endsWith(".fixture-admin")) {
      return res.end(JSON.stringify({
        id: "00000000-0000-4000-8000-000000000001",
        aud: "authenticated",
        role: "authenticated",
        app_metadata: { role: "admin", provider: "email" },
        user_metadata: { name: "テスト管理者" },
        email: "admin@example.test",
        created_at: "2026-01-01T00:00:00Z",
      }));
    }
    res.statusCode = 401;
    return res.end(JSON.stringify({ message: "Auth session missing" }));
  }
  const table = url.pathname.split("/").pop();
  const rows = tables[table] ?? [];
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Content-Range", `*/${rows.length}`);
  const data = table === "public_schedule_rollout" ? { enabled: true } : rows;
  res.end(JSON.stringify(data));
}).listen(3115, "127.0.0.1");
