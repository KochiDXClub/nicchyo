import { cookies } from "next/headers";
import Link from "next/link";
import { Download } from "lucide-react";
import { AdminNotice, AdminPanel, AdminSection, adminButtonClass } from "@/components/admin";
import { createClient } from "@/utils/supabase/server";
import { fetchCityDataset, type CityDatasetKind } from "@/lib/city/datasets.server";
import { summariseMarketDays, summariseVisitors } from "@/lib/city/summary";
import { getStatusPresentation, type MarketDayStatus } from "@/lib/market/calendar";
import { todayJstString } from "@/lib/time/jstDate";

const STATUS_ORDER: MarketDayStatus[] = ["open", "special", "cancelled", "closed"];

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-nicchyo-ink/75">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums text-nicchyo-ink">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-nicchyo-ink/70">{note}</p> : null}
    </div>
  );
}

function CsvLink({ type, label }: { type: CityDatasetKind; label: string }) {
  return (
    <a href={`/api/city/export?type=${type}`} className={adminButtonClass({ size: "sm" })}>
      <Download className="h-4 w-4" aria-hidden="true" />
      {label}
    </a>
  );
}

const FETCH_FAILED = "読み込めませんでした。時間をおいて再度お試しください。";

/**
 * 高知市向けの閲覧用まとめ。数字は来訪者が /analysis で見られるものと同じ範囲の集計だけ
 * （本人のセッションで取得するので、RLS が許す範囲を超えない）。
 */
export async function CitySummary() {
  const supabase = createClient(await cookies());
  const today = todayJstString();
  const year = Number(today.slice(0, 4));

  const [visitors, marketDays, categories] = await Promise.allSettled([
    fetchCityDataset(supabase, "visitors", today),
    fetchCityDataset(supabase, "market-days", today),
    fetchCityDataset(supabase, "categories", today),
  ]);

  const visitorSummary = visitors.status === "fulfilled" ? summariseVisitors(visitors.value.rows, today) : null;
  const marketSummary =
    marketDays.status === "fulfilled" ? summariseMarketDays(marketDays.value.rows, year, today) : null;
  const categoryRows =
    categories.status === "fulfilled"
      ? (categories.value.rows as { category: string; count: number }[])
      : null;
  const vendorTotal = categoryRows?.reduce((sum, r) => sum + r.count, 0) ?? null;

  return (
    <div id="summary" className="scroll-mt-4">
      <AdminSection
        title="利用状況と日曜市の記録"
        description="個別の記録は含めず、集計済みの数字を表示しています。"
        actions={<Link href="/analysis" className={adminButtonClass({ size: "sm" })}>日曜市をデータで見る</Link>}
      >
        <AdminPanel title="Webの来訪者数（直近28日）" footer={<CsvLink type="visitors" label="日別の来訪者数（CSV）" />}>
          {visitorSummary ? (
            <div className="grid grid-cols-2 gap-4">
              <Stat label="合計" value={`${visitorSummary.total28.toLocaleString("ja-JP")}人`} />
              <Stat
                label="1日あたり"
                value={`${visitorSummary.average28.toLocaleString("ja-JP")}人`}
                note={`記録のある${visitorSummary.recordedDays}日の平均`}
              />
            </div>
          ) : (
            <AdminNotice tone={visitors.status === "rejected" ? "critical" : "neutral"}>
              {visitors.status === "rejected" ? FETCH_FAILED : "表示できる記録がありません。"}
            </AdminNotice>
          )}
          <p className="mt-3 text-xs text-nicchyo-ink/70">※現地の来場者数ではなく、Web を開いた人数です。</p>
        </AdminPanel>

        <AdminPanel title={`${year}年の開催実績（記録のある回）`} footer={<CsvLink type="market-days" label="開催状況（CSV・今後の予定を含む）" />}>
          {marketSummary ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {STATUS_ORDER.map((status) => (
                <Stat
                  key={status}
                  label={getStatusPresentation(status).label}
                  value={`${marketSummary[status]}回`}
                />
              ))}
            </div>
          ) : (
            <AdminNotice tone={marketDays.status === "rejected" ? "critical" : "neutral"}>
              {marketDays.status === "rejected" ? FETCH_FAILED : `${year}年の開催状況は、まだ記録がありません。`}
            </AdminNotice>
          )}
          {marketSummary ? (
            <p className="mt-3 text-xs text-nicchyo-ink/70">
              ※記録のある回だけの数です。記録のない回は含みません。
            </p>
          ) : null}
        </AdminPanel>

        <AdminPanel
          title={`カテゴリ別の出店数${vendorTotal !== null ? `（計${vendorTotal.toLocaleString("ja-JP")}店）` : ""}`}
          footer={<CsvLink type="categories" label="カテゴリ別の出店数（CSV）" />}
        >
          {categoryRows && categoryRows.length > 0 ? (
            <ul className="divide-y divide-line text-sm">
              {categoryRows.map((row) => (
                <li key={row.category} className="flex justify-between py-2">
                  <span className="text-nicchyo-ink">{row.category}</span>
                  <span className="text-nicchyo-ink/75">{row.count.toLocaleString("ja-JP")}店</span>
                </li>
              ))}
            </ul>
          ) : (
            <AdminNotice tone={categories.status === "rejected" ? "critical" : "neutral"}>
              {categories.status === "rejected" ? FETCH_FAILED : "表示できる記録がありません。"}
            </AdminNotice>
          )}
        </AdminPanel>
      </AdminSection>
    </div>
  );
}
