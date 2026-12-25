import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/adminClient";
import { createClient } from "@/utils/supabase/server";
import { AdminNotice, AdminPage, AdminPanel, AdminSection, adminButtonClass } from "@/components/admin";
import { getRole, isAdmin } from "@/lib/auth/permissions";
import { addDaysToDateString, monthStartJstString, todayJstString } from "@/lib/time/jstDate";
import AnalyticsExportButton from "./AnalyticsExportButton";
import { TrafficOverview } from "@/components/admin/TrafficOverview";

export const dynamic = "force-dynamic";

// ---- format helpers ----
function fmtMinutes(sec: number) {
  if (!Number.isFinite(sec) || sec <= 0) return "0分0秒";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}分${s}秒`;
}

// パスを人間が読みやすいラベルに変換
const PATH_LABELS: Record<string, string> = {
  "/": "トップページ",
  "/map": "マップ",
  "/consult": "AIばあちゃん相談",
  "/my-shop": "マイショップ（出店者）",
  "/vendor/account": "出店者アカウント",
  "/vendor/menu": "出店者メニュー",
  "/login": "ログイン",
};

function pathLabel(path: string): { label: string; sub: string } {
  if (PATH_LABELS[path]) return { label: PATH_LABELS[path], sub: path };

  // /shop/[id] 系
  if (/^\/shop\//.test(path)) return { label: "店舗詳細ページ", sub: path };
  // /vendor/ 系
  if (/^\/vendor\//.test(path)) return { label: `出店者ページ（${path.replace("/vendor/", "")})`, sub: path };
  // /admin/ 系
  if (/^\/admin\//.test(path)) return { label: `管理画面（${path.replace("/admin/", "")})`, sub: path };
  // /moderator/ 系
  if (/^\/moderator/.test(path)) return { label: `モデレーター（${path.replace("/moderator/", "") || "ダッシュボード"})`, sub: path };

  return { label: path, sub: "" };
}

// ---- types ----
type PageAnalyticsRow = { visit_date: string; visitor_key: string; path: string; duration_seconds: number | null; user_role: string | null };
type ShopViewRow = { vendor_id: string; source: string | null; vendors: { shop_name: string | null } | null };
type SearchLogRow = { keyword: string; searched_at: string };
type ConsultLogRow = { intent_category: string | null; consulted_at: string };
type VendorCatRow = { categories: { name: string } | null };
type ConsultFeedbackRow = { question_text: string | null; comment: string | null; created_at: string; turn_text: string | null };
type GuideEventRow = { event_type: string; kinds: string[] | null; spot_key: string | null; origin_type: string | null };
type SpotNameRow = { key: string; name: string | null };

export default async function AdminAnalyticsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data: { user } } = await supabase.auth.getUser();
  const role = getRole(user);
  if (!user || !isAdmin(role)) redirect("/login");

  const dc = createAdminClient() ?? supabase;

  const now = new Date();
  // visit_date は JST で記録されるため、集計の基準日も JST に揃える
  const todayIso = todayJstString(now);
  const weekStartIso = addDaysToDateString(todayIso, -6);
  const monthStartIso = monthStartJstString(now);
  const thirtyDaysAgoIso = addDaysToDateString(todayIso, -29);
  const monthStartTs = new Date(`${monthStartIso}T00:00:00+09:00`).toISOString();

  const [
    pageAnalyticsResult,
    shopViewsResult,
    searchLogsResult,
    consultLogsResult,
    vendorCatsResult,
    lowRatingResult,
    guideEventsResult,
    spotNamesResult,
  ] = await Promise.all([
    // web_page_analytics: 過去30日分
    dc.from("web_page_analytics")
      .select("visit_date, visitor_key, path, duration_seconds, user_role")
      .gte("visit_date", thirtyDaysAgoIso)
      .lte("visit_date", todayIso),
    // shop_page_views: 今月分（vendors join）
    dc.from("shop_page_views")
      .select("vendor_id, source, vendors(shop_name)")
      .gte("viewed_at", monthStartTs),
    // product_search_logs: 過去7日分
    dc.from("product_search_logs")
      .select("keyword, searched_at")
      .gte("searched_at", `${weekStartIso}T00:00:00`),
    // ai_consult_logs: 今月分
    dc.from("ai_consult_logs")
      .select("intent_category, consulted_at")
      .gte("consulted_at", monthStartTs),
    // vendors + categories
    dc.from("vendors")
      .select("categories(name)"),
    // ai_consult_feedback: 最近の低評価（型未生成のためキャスト）
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (dc as any).from("ai_consult_feedback")
      .select("question_text, comment, created_at, turn_text")
      .eq("rating", -1)
      .order("created_at", { ascending: false })
      .limit(20),
    // guide_events: おでかけサポートの利用（今月）
    dc.from("guide_events")
      .select("event_type, kinds, spot_key, origin_type")
      .gte("created_at", monthStartTs),
    // スポット名（案内先の表示用）
    dc.from("map_landmarks").select("key, name"),
  ]);

  const pageRows = (pageAnalyticsResult.data ?? []) as PageAnalyticsRow[];
  const shopViews = (shopViewsResult.data ?? []) as unknown as ShopViewRow[];
  const searchLogs = (searchLogsResult.data ?? []) as SearchLogRow[];
  const consultLogs = (consultLogsResult.data ?? []) as ConsultLogRow[];
  const vendorCats = (vendorCatsResult.data ?? []) as unknown as VendorCatRow[];
  const lowRatingFeedback = (lowRatingResult.data ?? []) as ConsultFeedbackRow[];
  const guideEvents = (guideEventsResult.data ?? []) as unknown as GuideEventRow[];
  const spotNameByKey = new Map(((spotNamesResult.data ?? []) as SpotNameRow[]).map((r) => [r.key, r.name ?? r.key]));

  // ---- おでかけサポート（今月） ----
  const guideCounts = { open: 0, navigation_start: 0, arrived: 0, navigation_stop: 0 } as Record<string, number>;
  const guideSpotMap = new Map<string, number>();
  const guidePresetMap = new Map<string, number>();
  const guideOriginMap = new Map<string, number>();
  for (const e of guideEvents) {
    guideCounts[e.event_type] = (guideCounts[e.event_type] ?? 0) + 1;
    if (e.event_type === "navigation_start" && e.spot_key) guideSpotMap.set(e.spot_key, (guideSpotMap.get(e.spot_key) ?? 0) + 1);
    if (e.event_type === "open") {
      const label = e.kinds && e.kinds.length > 0 ? e.kinds.join("+") : "menu";
      guidePresetMap.set(label, (guidePresetMap.get(label) ?? 0) + 1);
      if (e.origin_type) guideOriginMap.set(e.origin_type, (guideOriginMap.get(e.origin_type) ?? 0) + 1);
    }
  }
  const guideTopSpots = Array.from(guideSpotMap.entries())
    .map(([key, count]) => ({ key, name: spotNameByKey.get(key) ?? key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const guideTopPresets = Array.from(guidePresetMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const guideArrivalRate = guideCounts.navigation_start > 0 ? Math.round((guideCounts.arrived / guideCounts.navigation_start) * 100) : null;
  const guideGeoRate = guideCounts.open > 0 ? Math.round(((guideOriginMap.get("geolocation") ?? 0) / guideCounts.open) * 100) : null;

  // 管理者アクセスを除外
  const userRows = pageRows.filter((r) => !isAdmin(r.user_role));

  // ---- アクセス統計 ----
  function uniqueVisitors(rows: typeof userRows, fromDate: string) {
    return new Set(rows.filter((r) => r.visit_date >= fromDate).map((r) => r.visitor_key)).size;
  }
  function avgStaySec(rows: typeof userRows, fromDate: string) {
    const byVisitor = new Map<string, number>();
    for (const r of rows) {
      if (r.visit_date < fromDate) continue;
      byVisitor.set(r.visitor_key, (byVisitor.get(r.visitor_key) ?? 0) + (r.duration_seconds ?? 0));
    }
    const vals = Array.from(byVisitor.values());
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }

  const todayVisitors = uniqueVisitors(userRows, todayIso);
  const weekVisitors = uniqueVisitors(userRows, weekStartIso);
  const monthVisitors = uniqueVisitors(userRows, monthStartIso);
  const todayAvgSec = avgStaySec(userRows, todayIso);
  const weekAvgSec = avgStaySec(userRows, weekStartIso);
  const monthAvgSec = avgStaySec(userRows, monthStartIso);
  const todayPageViews = userRows.filter((r) => r.visit_date === todayIso).length;
  const weekPageViews = userRows.filter((r) => r.visit_date >= weekStartIso).length;
  const monthPageViews = userRows.filter((r) => r.visit_date >= monthStartIso).length;

  // ---- 人気ページ（過去30日） ----
  const pathMap = new Map<string, Set<string>>();
  for (const r of userRows) {
    const set = pathMap.get(r.path) ?? new Set();
    set.add(r.visitor_key);
    pathMap.set(r.path, set);
  }
  const topPages = Array.from(pathMap.entries())
    .map(([path, visitors]) => ({ path, visitors: visitors.size }))
    .sort((a, b) => b.visitors - a.visitors)
    .slice(0, 8);
  const maxPageVisitors = topPages[0]?.visitors ?? 1;

  // ---- 人気店舗（今月） ----
  const shopMap = new Map<string, { name: string; views: number; sourceMap: Record<string, number> }>();
  for (const r of shopViews) {
    const name = r.vendors?.shop_name ?? r.vendor_id;
    const entry = shopMap.get(r.vendor_id) ?? { name, views: 0, sourceMap: {} };
    entry.views++;
    if (r.source) entry.sourceMap[r.source] = (entry.sourceMap[r.source] ?? 0) + 1;
    shopMap.set(r.vendor_id, entry);
  }
  const topShops = Array.from(shopMap.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  // ---- 検索キーワード（過去7日） ----
  const kwMap = new Map<string, number>();
  for (const r of searchLogs) {
    kwMap.set(r.keyword, (kwMap.get(r.keyword) ?? 0) + 1);
  }
  const topKeywords = Array.from(kwMap.entries())
    .map(([kw, count]) => ({ kw, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  const maxKwCount = topKeywords[0]?.count ?? 1;

  // ---- AI相談統計（今月） ----
  const totalConsults = consultLogs.length;
  const catMap = new Map<string, number>();
  for (const r of consultLogs) {
    const c = r.intent_category ?? "未分類";
    catMap.set(c, (catMap.get(c) ?? 0) + 1);
  }
  const topCategories = Array.from(catMap.entries())
    .map(([cat, count]) => ({ cat, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // ---- カテゴリー別店舗数 ----
  const catCountMap = new Map<string, number>();
  for (const r of vendorCats) {
    const name = r.categories?.name ?? "未分類";
    catCountMap.set(name, (catCountMap.get(name) ?? 0) + 1);
  }
  const categoryStats = Array.from(catCountMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const totalVendors = categoryStats.reduce((s, c) => s + c.count, 0);

  return (
    <AdminPage
      title="アクセス分析"
      width="wide"
      actions={
        <a href="#analytics-export" className={adminButtonClass({ size: "sm" })}>
          CSV の書き出し
        </a>
      }
    >
      <p className="text-sm text-nicchyo-ink/80">
        計測の取得を止めたり再開したりする設定は、
        <a className="font-bold underline" href="/admin/settings?tab=collection">設定の「計測」タブ</a>
        にあります。
      </p>

      {/* 訪問者の推移・滞在時間・URL別集計（旧ダッシュボードから集約） */}
      <TrafficOverview />

      {/* アクセス概要 */}
      <AdminSection title="アクセス概要">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { label: "今日", visitors: todayVisitors, pageViews: todayPageViews, avgSec: todayAvgSec },
            { label: "今週（7日間）", visitors: weekVisitors, pageViews: weekPageViews, avgSec: weekAvgSec },
            { label: "今月", visitors: monthVisitors, pageViews: monthPageViews, avgSec: monthAvgSec },
          ].map((s) => (
            <AdminPanel key={s.label} as="section" title={s.label}>
              <MetricRows
                rows={[
                  { label: "ユニーク訪問者", value: s.visitors.toLocaleString() },
                  { label: "ページビュー", value: s.pageViews.toLocaleString() },
                  { label: "平均滞在時間", value: fmtMinutes(s.avgSec), small: true },
                ]}
              />
            </AdminPanel>
          ))}
        </div>
      </AdminSection>

      {/* おでかけサポート（今月） */}
      <AdminPanel as="section" title="おでかけサポート" description="今月の利用（お手洗い・休けい・のりものの案内）">
        {guideEvents.length === 0 ? (
          <AdminNotice>データがありません</AdminNotice>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="space-y-3">
              <MetricRows
                rows={[
                  { label: "案内を開いた", value: guideCounts.open.toLocaleString() },
                  { label: "案内をはじめた", value: guideCounts.navigation_start.toLocaleString() },
                  { label: "到着", value: guideCounts.arrived.toLocaleString() },
                  { label: "途中でやめた", value: guideCounts.navigation_stop.toLocaleString() },
                ]}
              />
              <div className="border-t border-line pt-3">
                <MetricRows
                  rows={[
                    { label: "到着率", value: guideArrivalRate === null ? "—" : `${guideArrivalRate}%`, small: true },
                    { label: "現在地から案内できた割合", value: guideGeoRate === null ? "—" : `${guideGeoRate}%`, small: true },
                  ]}
                />
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-nicchyo-ink/70">よく案内した場所</p>
              {guideTopSpots.length === 0 ? (
                <p className="text-sm text-nicchyo-ink/70">まだありません</p>
              ) : (
                <CountList items={guideTopSpots.map((s) => ({ key: s.key, label: s.name, count: s.count }))} />
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-nicchyo-ink/70">入口（種類）</p>
              <CountList items={guideTopPresets.map((p) => ({ key: p.label, label: p.label, count: p.count }))} />
            </div>
          </div>
        )}
      </AdminPanel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 人気ページ（過去30日） */}
        <AdminPanel as="section" title="人気ページ" description="過去30日・ユニーク訪問者数">
          {topPages.length === 0 ? (
            <AdminNotice>データがありません</AdminNotice>
          ) : (
            <ol className="space-y-3">
              {topPages.map((p, i) => {
                const { label, sub } = pathLabel(p.path);
                return (
                  <li key={p.path}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-6 shrink-0 text-xs font-semibold tabular-nums text-nicchyo-ink/70">{i + 1}.</span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-nicchyo-ink">{label}</p>
                          {sub && sub !== label && (
                            <p className="truncate text-xs text-nicchyo-ink/70">{sub}</p>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-sm tabular-nums text-nicchyo-ink/80">{p.visitors.toLocaleString()}</span>
                    </div>
                    <ShareBar percent={(p.visitors / maxPageVisitors) * 100} />
                  </li>
                );
              })}
            </ol>
          )}
        </AdminPanel>

        {/* 人気店舗（今月） */}
        <AdminPanel
          as="section"
          title="人気店舗"
          description="今月の閲覧数"
          padding={topShops.length === 0 ? "md" : "none"}
        >
          {topShops.length === 0 ? (
            <AdminNotice>データがありません</AdminNotice>
          ) : (
            <table className="w-full table-fixed text-left text-sm">
              <thead className="border-b border-line text-xs text-nicchyo-ink/70">
                <tr>
                  <th scope="col" className="px-3 sm:px-5 py-3 font-medium">店舗名</th>
                  <th scope="col" className="w-20 sm:w-24 whitespace-nowrap px-3 sm:px-5 py-3 text-right font-medium">閲覧数</th>
                  <th scope="col" className="w-28 sm:w-32 whitespace-nowrap px-3 sm:px-5 py-3 text-right font-medium">マップ流入</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-nicchyo-ink/80">
                {topShops.map((s, i) => (
                  <tr key={i}>
                    <th scope="row" title={s.name} className="truncate px-3 sm:px-5 py-3 font-medium text-nicchyo-ink">{s.name}</th>
                    <td className="px-3 sm:px-5 py-3 text-right tabular-nums">{s.views}</td>
                    <td className="px-3 sm:px-5 py-3 text-right tabular-nums">{s.sourceMap["map"] ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>

        {/* 検索キーワード（過去7日） */}
        <AdminPanel as="section" title="検索キーワード" description="過去7日間の検索回数">
          {topKeywords.length === 0 ? (
            <AdminNotice>データがありません</AdminNotice>
          ) : (
            <ol className="space-y-3">
              {topKeywords.map((k, i) => (
                <li key={k.kw}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-6 shrink-0 text-xs font-semibold tabular-nums text-nicchyo-ink/70">{i + 1}.</span>
                      <span className="truncate text-sm font-medium text-nicchyo-ink">{k.kw}</span>
                    </div>
                    <span className="shrink-0 text-sm tabular-nums text-nicchyo-ink/80">{k.count}回</span>
                  </div>
                  <ShareBar percent={(k.count / maxKwCount) * 100} barClassName="bg-leaf-deep" />
                </li>
              ))}
            </ol>
          )}
        </AdminPanel>

        {/* AI相談統計（今月） */}
        <AdminPanel as="section" title="AIばあちゃん相談統計" description="今月の相談ログ">
          <div className="space-y-4">
            <p className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-nicchyo-ink">{totalConsults.toLocaleString()}</span>
              <span className="text-sm text-nicchyo-ink/70">件の相談</span>
            </p>
            {topCategories.length === 0 ? (
              <p className="text-sm text-nicchyo-ink/70">カテゴリーデータがありません</p>
            ) : (
              <div>
                <p className="mb-2 text-xs font-semibold text-nicchyo-ink/70">カテゴリー別</p>
                <ul className="divide-y divide-line">
                  {topCategories.map((c) => (
                    <li key={c.cat} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0 truncate text-nicchyo-ink">{c.cat}</span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="font-semibold tabular-nums text-nicchyo-ink">{c.count}</span>
                        <span className="text-xs tabular-nums text-nicchyo-ink/70">
                          ({totalConsults > 0 ? Math.round((c.count / totalConsults) * 100) : 0}%)
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </AdminPanel>
      </div>

      {/* カテゴリー別店舗数 */}
      <AdminPanel as="section" title="カテゴリー別店舗数" description={`登録店舗 ${totalVendors} 店`}>
        {categoryStats.length === 0 ? (
          <AdminNotice>データがありません</AdminNotice>
        ) : (
          <ul className="space-y-3">
            {categoryStats.map((c) => {
              const pct = totalVendors > 0 ? Math.round((c.count / totalVendors) * 100) : 0;
              return (
                <li key={c.name}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium text-nicchyo-ink">{c.name}</span>
                    <span className="shrink-0 text-sm tabular-nums text-nicchyo-ink/80">{c.count}店舗（{pct}%）</span>
                  </div>
                  <ShareBar percent={pct} />
                </li>
              );
            })}
          </ul>
        )}
      </AdminPanel>

      {/* 最近の低評価フィードバック */}
      <AdminPanel
        as="section"
        title="最近の低評価"
        description="AIばあちゃんへの低評価フィードバック（直近20件）"
        padding={lowRatingFeedback.length === 0 ? "md" : "none"}
      >
        {lowRatingFeedback.length === 0 ? (
          <AdminNotice>低評価はありません</AdminNotice>
        ) : (
          <ul className="divide-y divide-line">
            {lowRatingFeedback.map((row, i) => (
              <li key={i} className="space-y-1 px-5 py-3 text-sm">
                <p className="text-xs text-nicchyo-ink/70">{new Date(row.created_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</p>
                {row.question_text && (
                  <p className="text-nicchyo-ink"><span className="font-semibold text-nicchyo-ink/70">質問: </span>{row.question_text}</p>
                )}
                {row.comment && (
                  <p className="text-status-critical-fg"><span className="font-semibold">コメント: </span>{row.comment}</p>
                )}
                {!row.comment && (
                  <p className="italic text-nicchyo-ink/70">コメントなし</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </AdminPanel>

      <div id="analytics-export" className="scroll-mt-6">
        <AnalyticsExportButton />
      </div>
    </AdminPage>
  );
}

/** 「項目名 … 数字」の縦の並び（アクセス概要・おでかけサポート） */
function MetricRows({ rows }: { rows: { label: string; value: string; small?: boolean }[] }) {
  return (
    <dl className="space-y-3">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-3">
          <dt className="text-sm text-nicchyo-ink/70">{row.label}</dt>
          <dd className={`shrink-0 tabular-nums text-nicchyo-ink ${row.small ? "text-base font-semibold" : "text-xl font-bold"}`}>
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 名前と件数の短い一覧（おでかけサポートの案内先・入口） */
function CountList({ items }: { items: { key: string; label: string; count: number }[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.key} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate text-nicchyo-ink">{item.label}</span>
          <span className="shrink-0 tabular-nums text-nicchyo-ink/80">{item.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** 割合の横棒。幅はデータで決まるのでインラインで渡す */
function ShareBar({ percent, barClassName = "bg-nicchyo-ink" }: { percent: number; barClassName?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-nicchyo-ink/10" aria-hidden="true">
      <div className={`h-full rounded-full ${barClassName}`} style={{ width: `${percent}%` }} />
    </div>
  );
}
