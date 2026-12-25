import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { authorizeAdmin, createAdminServiceClientOrNull } from "@/lib/auth/requireAdminApi";
import { AdminNotice, AdminPage, AdminPanel, AdminSection } from "@/components/admin";
import { Badge } from "@/components/ui";
import type { BadgeProps } from "@/components/ui";
import { collectHealthReport } from "@/lib/observability/healthReport";
import { listClientErrorGroups } from "@/lib/observability/clientErrorStore";
import type { CheckStatus } from "@/lib/observability/healthChecks";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<CheckStatus, string> = { ok: "正常", warn: "注意", fail: "要対応" };
/** 良否の3段（docs/ADMIN_UI.md） */
const STATUS_VARIANT: Record<CheckStatus, NonNullable<BadgeProps["variant"]>> = {
  ok: "good",
  warn: "warning",
  fail: "critical",
};

function StatusBadge({ status }: { status: CheckStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
}

/** 札・名前・補足を1行に並べる（スマホでは補足が下に折り返す） */
function CheckRow({ badge, name, detail }: { badge: ReactNode; name: ReactNode; detail: ReactNode }) {
  return (
    <li className="flex min-h-tap flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
      {badge}
      <span className="min-w-0 break-all text-sm font-medium text-nicchyo-ink">{name}</span>
      <span className="min-w-0 text-xs text-nicchyo-ink/70">{detail}</span>
    </li>
  );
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

  const adminClient = createAdminServiceClientOrNull();
  const [report, clientErrors] = await Promise.all([
    collectHealthReport(adminClient),
    listClientErrorGroups(adminClient),
  ]);
  const eventCounts = Object.entries(report.events.counts).sort((a, b) => b[1] - a[1]);

  return (
    <AdminPage title="システム状態">
      <AdminPanel>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={report.status} />
          <p className="text-sm text-nicchyo-ink/70">
            {formatTime(report.checkedAt)} 時点 ／ {report.build.environment}
            {report.build.region ? ` ／ ${report.build.region}` : ""}
            {report.build.commit ? ` ／ ${report.build.commit}` : ""}
          </p>
          <p className="w-full text-xs text-nicchyo-ink/70">
            このページを開いた時点の結果です（自動では更新しません）。再読み込みで取り直します。
          </p>
        </div>
      </AdminPanel>

      <AdminSection title="接続とデータ">
        <AdminPanel padding="none">
          <ul className="divide-y divide-line">
            {report.dependencies.map((dep) => (
              <CheckRow
                key={dep.name}
                badge={<StatusBadge status={dep.status} />}
                name={dep.name}
                detail={`${dep.latencyMs !== undefined ? `${dep.latencyMs}ms` : ""} ${dep.detail ?? ""}`}
              />
            ))}
            {report.freshness.map((item) => (
              <CheckRow
                key={item.name}
                badge={<StatusBadge status={item.status} />}
                name={item.name}
                detail={
                  item.lastUpdatedAt
                    ? `最終更新 ${formatTime(item.lastUpdatedAt)}（${item.ageHours} 時間前）`
                    : (item.detail ?? "不明")
                }
              />
            ))}
          </ul>
        </AdminPanel>
      </AdminSection>

      <AdminSection title="環境変数（設定の有無だけ）">
        <AdminPanel padding="none">
          <ul className="divide-y divide-line">
            {report.env.map((item) => (
              <CheckRow
                key={item.name}
                badge={
                  <Badge variant={item.present ? "good" : item.importance === "critical" ? "critical" : "warning"}>
                    {item.present ? "あり" : "なし"}
                  </Badge>
                }
                name={<code className="text-xs">{item.name}</code>}
                detail={`${item.purpose}（${item.importance === "critical" ? "必須" : "推奨"}）`}
              />
            ))}
          </ul>
        </AdminPanel>
      </AdminSection>

      <AdminSection
        title="ブラウザのエラー（保存・直近14日）"
        description="来訪者のブラウザで起きた JS エラーを、同じエラーごとにまとめて件数の多い順に並べています（90日で自動削除）。各行を開くと、スタック・直前の操作・ブラウザの種類が見られます。メール・長い数字・URLのクエリは伏せてあり、IP・端末IDは持ちません。同じエラーは約30秒に1回しか書かないので、件数は目安です。"
      >
        {clientErrors.error ? (
          <AdminNotice tone="critical">読み込めませんでした（{clientErrors.error}）。</AdminNotice>
        ) : clientErrors.groups.length === 0 ? (
          <AdminNotice>この期間に保存されたエラーはありません。</AdminNotice>
        ) : (
          <AdminPanel padding="none">
            <ul className="divide-y divide-line">
              {clientErrors.groups.map((group) => (
                <li key={group.fingerprint}>
                  <details className="group">
                    <summary className="min-h-tap cursor-pointer space-y-1 px-5 py-3 hover:bg-nicchyo-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nicchyo-ink">
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge variant="critical">× {group.count}</Badge>
                        <span className="break-all text-sm font-medium text-nicchyo-ink">{group.message}</span>
                      </span>
                      <span className="block break-all text-xs text-nicchyo-ink/70">
                        {group.source ?? "?"}{group.line ? `:${group.line}` : ""} ／ {group.path ?? "?"} ／ 最後 {formatTime(group.lastSeen)}
                        ／ {group.days} 日間
                      </span>
                    </summary>
                    <div className="space-y-2 px-5 pb-4 text-xs text-nicchyo-ink/70">
                      {group.sample.stack ? (
                        <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-btn bg-nicchyo-ink/[0.04] p-3">{group.sample.stack}</pre>
                      ) : null}
                      {Array.isArray(group.sample.breadcrumbs) && group.sample.breadcrumbs.length > 0 ? (
                        <ol className="list-decimal space-y-0.5 pl-5">
                          {(group.sample.breadcrumbs as { type?: string; target?: string | null; path?: string | null }[]).map((crumb, i) => (
                            <li key={i} className="break-all">
                              {crumb.type === "nav" ? "ページ移動" : "押した"}：{crumb.target ?? ""} <span className="text-nicchyo-ink/70">{crumb.path ?? ""}</span>
                            </li>
                          ))}
                        </ol>
                      ) : null}
                      {group.sample.env ? (
                        <p className="break-all">環境: {Object.entries(group.sample.env).filter(([, v]) => v).map(([k, v]) => `${k}=${String(v)}`).join(" ／ ")}</p>
                      ) : null}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </AdminPanel>
        )}
      </AdminSection>

      <AdminSection
        title="最近の警告・エラー"
        description={
          <>
            このサーバーインスタンスで起動以降に起きたものです（サーバーレスではインスタンスごとに別で、再起動で消えます）。
            詳しい履歴は Vercel のログを event 名で検索してください。<code>security.*</code> は回数だけ数えます。
          </>
        }
      >
        {eventCounts.length > 0 && (
          <AdminPanel>
            <div className="flex flex-wrap gap-2">
              {eventCounts.map(([event, count]) => (
                <Badge key={event} variant="neutral">{event} × {count}</Badge>
              ))}
            </div>
          </AdminPanel>
        )}
        {report.events.recent.length === 0 ? (
          <AdminNotice tone="success">最近の警告・エラーはありません。</AdminNotice>
        ) : (
          <AdminPanel padding="none">
            <ul className="divide-y divide-line">
              {report.events.recent.map((record, index) => (
                <li key={`${record.ts}-${index}`} className="space-y-1 px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={record.level === "error" ? "critical" : "warning"}>{record.level}</Badge>
                    <code className="break-all text-xs font-bold text-nicchyo-ink">{record.event}</code>
                    <span className="text-xs text-nicchyo-ink/70">{formatTime(record.ts)}</span>
                  </div>
                  {Object.keys(record.fields).length > 0 && (
                    <p className="break-all text-xs text-nicchyo-ink/70">
                      {Object.entries(record.fields).map(([k, v]) => `${k}: ${String(v)}`).join(" ／ ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </AdminPanel>
        )}
      </AdminSection>
    </AdminPage>
  );
}
