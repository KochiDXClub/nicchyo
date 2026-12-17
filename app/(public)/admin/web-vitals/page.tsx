import { redirect } from "next/navigation";
import Link from "next/link";
import { authorizeAdmin, createAdminServiceClientOrNull } from "@/lib/auth/requireAdminApi";
import { AdminLayout, AdminPageHeader } from "@/components/admin";
import { Badge, Surface } from "@/components/ui";
import type { BadgeProps } from "@/components/ui";
import { formatWebVitalValue, WEB_VITAL_LABELS, WEB_VITAL_THRESHOLDS, WEB_VITAL_METRICS, type WebVitalMetric, type WebVitalRating } from "@/lib/observability/webVitals";
import {
  buildMetricSummaries,
  buildPathTable,
  recentDateRange,
  type MetricSummaryRow,
  type PathMetricRow,
} from "@/lib/observability/webVitalsSummary";
import { todayJstString } from "@/lib/time/jstDate";
import WebVitalsSamplingForm from "./components/WebVitalsSamplingForm";

export const dynamic = "force-dynamic";

const RANGE_DAYS = 7;
const PATH_LIMIT = 20;

const RATING_LABEL: Record<WebVitalRating, string> = { good: "良好", "needs-improvement": "改善が必要", poor: "不良" };
const RATING_VARIANT: Record<WebVitalRating, NonNullable<BadgeProps["variant"]>> = {
  good: "info",
  "needs-improvement": "amber",
  poor: "caution",
};

function thresholdText(metric: WebVitalMetric): string {
  const { good, poor } = WEB_VITAL_THRESHOLDS[metric];
  return `${formatWebVitalValue(metric, good)} 以下が良好、${formatWebVitalValue(metric, poor)} 超えが不良`;
}

/**
 * 表示速度（管理画面）。直近 7 日（JST）の p75 を指標ごと・パスごとに見る。
 * 認可: layout に加え、ページ自身でも確認する。データは service role の集計関数から取る。
 * 集計は web_vitals_summary / web_vitals_by_path（supabase/migrations/20261208160000_create_web_vitals_samples.sql）。
 */
export default async function AdminWebVitalsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const { user } = await authorizeAdmin();
  if (!user) redirect("/login");

  const admin = createAdminServiceClientOrNull();
  const todayOnly = (await searchParams).period === "today";
  const { from, to } = recentDateRange(todayJstString(), todayOnly ? 1 : RANGE_DAYS);

  let metricRows: MetricSummaryRow[] = [];
  let pathRows: PathMetricRow[] = [];
  let loadError: string | null = null;
  if (!admin) {
    loadError = "Supabase の service role が設定されていないため、表示できません。";
  } else {
    const [summary, byPath] = await Promise.all([
      admin.rpc("web_vitals_summary", { p_from: from, p_to: to }),
      admin.rpc("web_vitals_by_path", { p_from: from, p_to: to, p_limit: PATH_LIMIT }),
    ]);
    if (summary.error || byPath.error) {
      loadError = summary.error?.message ?? byPath.error?.message ?? "取得に失敗しました。";
    } else {
      metricRows = (summary.data ?? []) as MetricSummaryRow[];
      pathRows = (byPath.data ?? []) as PathMetricRow[];
    }
  }

  const metrics = buildMetricSummaries(metricRows);
  const paths = buildPathTable(pathRows);
  const topSamples = Math.max(0, ...metrics.map((metric) => metric.samples));
  const topEstimated = Math.max(0, ...metrics.map((metric) => metric.estimated));

  return (
    <AdminLayout>
      <AdminPageHeader
        eyebrow="Web Vitals"
        title="表示速度"
        description="来訪者の端末で自動計測した表示の速さ（日本時間）"
      />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 pb-20">
        {loadError ? (
          <Surface>
            <p className="text-sm text-nicchyo-ink/80">{loadError}</p>
          </Surface>
        ) : null}

        <Surface className="space-y-2">
          <nav aria-label="集計期間" className="flex flex-wrap gap-2">
            {([["/admin/web-vitals", "直近7日", !todayOnly], ["/admin/web-vitals?period=today", "今日", todayOnly]] as const).map(([href, label, selected]) => (
              <Link key={href} href={href} prefetch={false} aria-current={selected ? "page" : undefined}
                className="inline-flex min-h-tap items-center rounded-chip border border-line px-3 text-sm aria-[current=page]:bg-sun-soft aria-[current=page]:font-bold">
                {label}
              </Link>
            ))}
          </nav>
          <p className="text-sm text-nicchyo-ink/80">
            期間: {from} 〜 {to} ／ 記録数（最も多い指標）: {topSamples.toLocaleString("ja-JP")} 件（全来訪者の推定 約{" "}
            {Math.round(topEstimated).toLocaleString("ja-JP")} 件）
          </p>
          <p className="text-xs text-nicchyo-ink/60">
            これは来訪者の自動計測の集計です。画面を開き直しても再テストは行いません。期間内の複数のリリースが混ざる場合があります。
            計測は一部の来訪者（抽出の割合）だけが対象で、推定件数は記録数を抽出の割合で割った値です。
            各指標は 75% 点（p75）です。INP は最も遅い操作の近似値です。実測が少ない場合、目安として見てください。
            端末の計測を拒否した来訪者の表示は含みません。
          </p>
        </Surface>

        <WebVitalsSamplingForm />

        <section aria-labelledby="metrics" className="space-y-3">
          <h2 id="metrics" className="text-lg font-semibold text-nicchyo-ink">指標ごとの p75</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {metrics.map((metric) => (
              <Surface key={metric.metric} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-nicchyo-ink">{WEB_VITAL_LABELS[metric.metric].name}</p>
                  {metric.rating ? (
                    <Badge variant={RATING_VARIANT[metric.rating]}>{RATING_LABEL[metric.rating]}</Badge>
                  ) : (
                    <Badge variant="info">データなし</Badge>
                  )}
                </div>
                <p className="text-2xl font-semibold text-nicchyo-ink">
                  {metric.p75 === null ? "—" : formatWebVitalValue(metric.metric, metric.p75)}
                </p>
                <p className="text-xs text-nicchyo-ink/65">
                  {WEB_VITAL_LABELS[metric.metric].description}（{metric.samples.toLocaleString("ja-JP")} 件・推定 約{" "}
                  {Math.round(metric.estimated).toLocaleString("ja-JP")} 件）
                </p>
                <p className="text-xs text-nicchyo-ink/55">{thresholdText(metric.metric)}</p>
              </Surface>
            ))}
          </div>
        </section>

        <section aria-labelledby="paths" className="space-y-3">
          <h2 id="paths" className="text-lg font-semibold text-nicchyo-ink">
            ページごとの p75（表示の多い順 {PATH_LIMIT} 件）
          </h2>
          {paths.length === 0 ? (
            <Surface>
              <p className="text-sm text-nicchyo-ink/70">この期間の記録はまだありません。</p>
            </Surface>
          ) : (
            <Surface className="overflow-x-auto p-0">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-nicchyo-ink/10 text-xs text-nicchyo-ink/65">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">パス</th>
                    <th scope="col" className="whitespace-nowrap px-4 py-3 font-medium">推定件数</th>
                    {WEB_VITAL_METRICS.map((metric) => (
                      <th key={metric} scope="col" className="px-4 py-3 font-medium">{metric}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paths.map((row) => (
                    <tr key={row.path} className="border-b border-nicchyo-ink/5 last:border-0">
                      <th scope="row" className="px-4 py-3 font-mono text-xs font-normal text-nicchyo-ink">{row.path}</th>
                      <td className="px-4 py-3 text-nicchyo-ink/80">
                        {Math.round(row.estimated).toLocaleString("ja-JP")}
                        <span className="ml-1 text-xs text-nicchyo-ink/55">（実測 {row.samples.toLocaleString("ja-JP")}）</span>
                      </td>
                      {WEB_VITAL_METRICS.map((metric) => {
                        const value = row.values[metric];
                        return (
                          <td key={metric} className="px-4 py-3 text-nicchyo-ink/80">
                            {value ? (
                              <span className="inline-flex flex-col items-start gap-1 whitespace-nowrap">
                                <span className="inline-flex items-center gap-2">
                                  {formatWebVitalValue(metric, value.p75)}
                                  <Badge variant={RATING_VARIANT[value.rating]}>{RATING_LABEL[value.rating]}</Badge>
                                </span>
                                <span className="text-xs text-nicchyo-ink/70">実測 {value.samples.toLocaleString("ja-JP")} 件</span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Surface>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
