import { redirect } from "next/navigation";
import { authorizeAdmin, createAdminServiceClientOrNull } from "@/lib/auth/requireAdminApi";
import { AdminLayout, AdminPageHeader } from "@/components/admin";
import { Badge, Surface } from "@/components/ui";
import type { BadgeProps } from "@/components/ui";
import { collectHealthReport } from "@/lib/observability/healthReport";
import type { CheckStatus } from "@/lib/observability/healthChecks";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<CheckStatus, string> = { ok: "正常", warn: "注意", fail: "要対応" };
const STATUS_VARIANT: Record<CheckStatus, NonNullable<BadgeProps["variant"]>> = {
  ok: "info",
  warn: "amber",
  fail: "caution",
};

function StatusBadge({ status }: { status: CheckStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
}

/**
 * システム状態（管理画面）。/api/admin/health と同じ中身を表示する。
 * 認可: app/(public)/admin/layout.tsx に加え、ページ自身でも確認する
 * （layout は画面遷移のたびには描き直されないため、layout だけには頼らない）。
 * 環境変数は「あるか・ないか」だけ。値は取得もしない（lib/observability/healthChecks.ts）。
 * 直近の警告・エラーは、このサーバーインスタンスのメモリ上のもの。正本は Vercel のログ。
 */
export default async function AdminStatusPage() {
  const { user } = await authorizeAdmin();
  if (!user) redirect("/login");

  const report = await collectHealthReport(createAdminServiceClientOrNull());
  const eventCounts = Object.entries(report.events.counts).sort((a, b) => b[1] - a[1]);

  return (
    <AdminLayout>
      <AdminPageHeader
        eyebrow="Status"
        title="システム状態"
        description="設定・接続・データの新しさ・最近の警告を一か所で見る"
      />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 pb-20">
        <Surface className="flex flex-wrap items-center gap-3">
          <StatusBadge status={report.status} />
          <p className="text-sm text-nicchyo-ink/70">
            {formatTime(report.checkedAt)} 時点 ／ {report.build.environment}
            {report.build.region ? ` ／ ${report.build.region}` : ""}
            {report.build.commit ? ` ／ ${report.build.commit}` : ""}
          </p>
          <p className="w-full text-xs text-nicchyo-ink/55">
            このページを開いた時点の結果です（自動では更新しません）。再読み込みで取り直します。
          </p>
        </Surface>

        <section aria-labelledby="deps">
          <h2 id="deps" className="mb-2 text-base font-bold">接続とデータ</h2>
          <Surface className="divide-y divide-line">
            {report.dependencies.map((dep) => (
              <div key={dep.name} className="flex flex-wrap items-center gap-3 py-2">
                <StatusBadge status={dep.status} />
                <span className="font-medium">{dep.name}</span>
                <span className="text-sm text-nicchyo-ink/60">
                  {dep.latencyMs !== undefined ? `${dep.latencyMs}ms` : ""} {dep.detail ?? ""}
                </span>
              </div>
            ))}
            {report.freshness.map((item) => (
              <div key={item.name} className="flex flex-wrap items-center gap-3 py-2">
                <StatusBadge status={item.status} />
                <span className="font-medium">{item.name}</span>
                <span className="text-sm text-nicchyo-ink/60">
                  {item.lastUpdatedAt
                    ? `最終更新 ${formatTime(item.lastUpdatedAt)}（${item.ageHours} 時間前）`
                    : (item.detail ?? "不明")}
                </span>
              </div>
            ))}
          </Surface>
        </section>

        <section aria-labelledby="env">
          <h2 id="env" className="mb-2 text-base font-bold">環境変数（設定の有無だけ）</h2>
          <Surface className="divide-y divide-line">
            {report.env.map((item) => (
              <div key={item.name} className="flex flex-wrap items-center gap-3 py-2">
                <Badge variant={item.present ? "info" : item.importance === "critical" ? "caution" : "amber"}>
                  {item.present ? "あり" : "なし"}
                </Badge>
                <code className="text-xs">{item.name}</code>
                <span className="text-sm text-nicchyo-ink/60">
                  {item.purpose}（{item.importance === "critical" ? "必須" : "推奨"}）
                </span>
              </div>
            ))}
          </Surface>
        </section>

        <section aria-labelledby="events">
          <h2 id="events" className="mb-2 text-base font-bold">最近の警告・エラー</h2>
          <p className="mb-2 text-xs text-nicchyo-ink/55">
            このサーバーインスタンスで起動以降に起きたものです（サーバーレスではインスタンスごとに別で、再起動で消えます）。
            詳しい履歴は Vercel のログを event 名で検索してください。<code>security.*</code> は回数だけ数えます。
          </p>
          {eventCounts.length > 0 && (
            <Surface className="mb-3 flex flex-wrap gap-2">
              {eventCounts.map(([event, count]) => (
                <Badge key={event} variant="neutral">{event} × {count}</Badge>
              ))}
            </Surface>
          )}
          {report.events.recent.length === 0 ? (
            <Surface className="text-sm text-nicchyo-ink/60">最近の警告・エラーはありません。</Surface>
          ) : (
            <Surface className="divide-y divide-line">
              {report.events.recent.map((record, index) => (
                <div key={`${record.ts}-${index}`} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={record.level === "error" ? "caution" : "amber"}>{record.level}</Badge>
                    <code className="text-xs font-bold">{record.event}</code>
                    <span className="text-xs text-nicchyo-ink/55">{formatTime(record.ts)}</span>
                  </div>
                  {Object.keys(record.fields).length > 0 && (
                    <p className="break-all text-xs text-nicchyo-ink/60">
                      {Object.entries(record.fields).map(([k, v]) => `${k}: ${String(v)}`).join(" ／ ")}
                    </p>
                  )}
                </div>
              ))}
            </Surface>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
