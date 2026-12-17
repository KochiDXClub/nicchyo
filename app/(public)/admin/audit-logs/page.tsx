"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { ChevronRight, ScrollText } from "lucide-react";
import {
  AdminDataTable,
  AdminLoadingState,
  AdminPage,
  EmptyState,
  ExportActions,
  FilterChip,
  ReviewStats,
  ReviewToolbar,
  SecuritySignalsCard,
  adminChipRowClass,
  useListExport,
  type DataColumn,
} from "@/components/admin";
import { useSortableData } from "@/components/admin/desktop/SortableTableHeader";
import { showToast } from "@/lib/admin/toast";
import { excelText } from "@/lib/admin/exportUtils";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import type { AuditLogPeriod, AuditLogRoleFilter } from "@/app/api/admin/audit-logs/route";
import { describeAuditLog, roleLabel, type AuditFact, type AuditLogView } from "@/lib/audit/auditLogDisplay";

type AuditLog = {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_name: string | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
};

/** 画面に出す1行。読める形（view）と、並べ替え用の札の名前を添える */
type AuditLogRow = AuditLog & { view: AuditLogView; actionLabel: string };

/** 操作の札。消す・止める＝注意、作る・承認＝良い、変える＝情報、それ以外は無地 */
function ActionBadge({ view }: { view: AuditLogView }) {
  if (view.tone === "caution") return <Badge variant="critical">{view.actionLabel}</Badge>;
  if (view.tone === "good") return <Badge variant="good">{view.actionLabel}</Badge>;
  if (view.tone === "info") return <Badge variant="info">{view.actionLabel}</Badge>;
  return <Badge>{view.actionLabel}</Badge>;
}

type AuditLogStats = { total: number; today: number; admin: number; moderator: number };
const EMPTY_STATS: AuditLogStats = { total: 0, today: 0, admin: 0, moderator: 0 };

const DATE_FILTERS: { key: AuditLogPeriod; label: string }[] = [
  { key: "all", label: "すべて" },
  { key: "today", label: "今日" },
  { key: "week", label: "7日間" },
  { key: "month", label: "30日間" },
];

function FactList({ facts }: { facts: AuditFact[] }) {
  return (
    <dl className="space-y-0.5 text-xs">
      {facts.map((f) => (
        <div key={f.label} className="flex gap-1.5">
          <dt className="shrink-0 text-nicchyo-ink/70">{f.label}：</dt>
          <dd className="min-w-0 break-words text-nicchyo-ink/80">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const COLUMNS: DataColumn<AuditLogRow>[] = [
  {
    key: "created_at",
    header: "日時",
    sortKey: "created_at",
    className: "w-36 whitespace-nowrap text-xs",
    render: (log) => formatDate(log.created_at),
  },
  {
    key: "actor",
    header: "誰が",
    sortKey: "actor_email",
    className: "w-56",
    render: (log) => (
      <>
        <div className="break-all font-medium text-nicchyo-ink">{log.actor_email ?? "—"}</div>
        {log.actor_role && <div className="text-xs text-nicchyo-ink/70">{roleLabel(log.actor_role)}</div>}
      </>
    ),
  },
  {
    key: "action",
    header: "何をした",
    sortKey: "actionLabel",
    className: "min-w-72",
    render: (log) => (
      <div className="space-y-1">
        <ActionBadge view={log.view} />
        <p className="text-sm text-nicchyo-ink">{log.view.summary}</p>
      </div>
    ),
  },
  {
    key: "details",
    header: "くわしく",
    className: "min-w-60",
    render: (log) => <LogDetails view={log.view} />,
  },
];

/** くわしく（事実の一覧と、しまってある技術的な情報）。表のセルとスマホの行で共通 */
function LogDetails({ view }: { view: AuditLogView }) {
  return (
    <div className="space-y-1.5">
      {view.facts.length > 0 ? <FactList facts={view.facts} /> : <span className="text-xs text-nicchyo-ink/70">—</span>}
      {/* ID や元の値は、調べものをする人のためにしまっておく */}
      <details className="group text-xs">
        <summary className="inline-flex min-h-tap cursor-pointer list-none items-center gap-1 text-nicchyo-ink/70 hover:text-nicchyo-ink sm:min-h-0 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
          技術的な情報
        </summary>
        <div className="mt-1 rounded-btn bg-nicchyo-ink/[0.04] p-2">
          <FactList facts={view.technical} />
        </div>
      </details>
    </div>
  );
}

/** スマホ幅の1行。横に長い表を横スクロールさせず、縦に読む */
function AuditLogMobileRow({ log }: { log: AuditLogRow }) {
  return (
    <div className="space-y-2 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <ActionBadge view={log.view} />
        <span className="shrink-0 text-xs tabular-nums text-nicchyo-ink/70">{formatDate(log.created_at)}</span>
      </div>
      <p className="text-sm text-nicchyo-ink">{log.view.summary}</p>
      <p className="break-all text-xs text-nicchyo-ink/70">
        {log.actor_email ?? "—"}
        {log.actor_role && `（${roleLabel(log.actor_role)}）`}
      </p>
      <LogDetails view={log.view} />
    </div>
  );
}

function toCsvRow(l: AuditLogRow) {
  return {
    日時: excelText(formatDate(l.created_at)),
    実行者: l.actor_email ?? "",
    ロール: roleLabel(l.actor_role) ?? "",
    操作: l.view.actionLabel,
    内容: l.view.summary,
    くわしく: l.view.facts.map((f) => `${f.label}: ${f.value}`).join(" / "),
    操作の名前: l.action,
    対象種別: l.target_type ?? "",
    対象ID: l.target_id ?? "",
    対象名: l.target_name ?? "",
    記録された内容: l.details ?? "",
    IPアドレス: l.ip_address ?? "",
  };
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric", day: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(new Date(iso));
}

export default function AuditLogsPage() {
  const { permissions, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [stats, setStats] = useState<AuditLogStats>(EMPTY_STATS);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState<AuditLogPeriod>("all");
  const [roleFilter, setRoleFilter] = useState<AuditLogRoleFilter>("all");

  useEffect(() => {
    if (authLoading) return;
    if (!permissions.isAdmin) router.push("/");
  }, [authLoading, permissions.isAdmin, router]);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      // 期間・ロールは API が DB で絞る。読み込む上限（新しい順に500件）より古い記録も、絞り込めば出てくる
      const params = new URLSearchParams({ period: dateFilter, role: roleFilter });
      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (!res.ok) throw new Error(res.statusText);
      const json = await res.json() as { logs: AuditLog[]; total: number; stats?: AuditLogStats };
      setLogs(json.logs ?? []);
      setTotalCount(json.total ?? 0);
      setStats(json.stats ?? EMPTY_STATS);
    } catch {
      showToast.error("ログの取得に失敗しました");
    } finally {
      setIsLoading(false);
    }
  }, [dateFilter, roleFilter]);

  useEffect(() => {
    if (!authLoading && permissions.isAdmin) load();
  }, [authLoading, permissions.isAdmin, load]);

  const rows = useMemo<AuditLogRow[]>(
    () =>
      logs.map((log) => {
        const view = describeAuditLog(log);
        return { ...log, view, actionLabel: view.actionLabel };
      }),
    [logs]
  );

  // 検索だけは読み込んだ分の中で絞る。画面に出ている言葉（内容・くわしく）でも、元の値でも引ける
  const filtered = useMemo(() => {
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter((row) =>
      [
        row.actor_email,
        row.target_name,
        row.details,
        row.view.actionLabel,
        row.view.summary,
        ...row.view.facts.map((f) => f.value),
      ].some((text) => (text ?? "").toLowerCase().includes(q))
    );
  }, [rows, search]);

  // 並べ替えは見出しを押したときだけ。押すまでは API の順（新しい順）のまま
  const { sortedData, sortKey, sortDirection, handleSort } = useSortableData(filtered);

  const { isExporting, exportCsv, exportJson } = useListExport({ prefix: "audit_logs", rows: filtered, toCsvRow });

  if (authLoading || !permissions.isAdmin) return null;

  return (
    <AdminPage
      title="監査ログ"
      width="wide"
      actions={<ExportActions onCsv={exportCsv} onJson={exportJson} loading={isExporting} />}
    >
      <SecuritySignalsCard />

      <div>
        <ReviewStats
          compact
          items={[
            { label: "総ログ数", value: stats.total },
            { label: "本日のアクション", value: stats.today, tone: "info" },
            { label: "管理者操作", value: stats.admin, tone: "critical" },
            { label: "モデレーター操作", value: stats.moderator, tone: "warning" },
          ]}
        />

        <ReviewToolbar
          filters={[
            { key: "all", label: "全ロール", count: stats.total },
            { key: "admin", label: "管理者", count: stats.admin },
            { key: "moderator", label: "モデレーター", count: stats.moderator },
          ]}
          value={roleFilter}
          onChange={setRoleFilter}
          search={{ value: search, onChange: setSearch, placeholder: "誰が・何を・内容で検索..." }}
        >
          <div className="border-t border-line pt-3">
            <div role="group" aria-label="期間で絞り込む" className={cn(adminChipRowClass, "items-center")}>
              <span className="shrink-0 text-xs font-medium text-nicchyo-ink/70">期間</span>
              {DATE_FILTERS.map((f) => (
                <FilterChip size="sm" key={f.key} active={dateFilter === f.key} onClick={() => setDateFilter(f.key)}>
                  {f.label}
                </FilterChip>
              ))}
            </div>
          </div>
        </ReviewToolbar>

        {isLoading ? (
          <AdminLoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState icon={ScrollText} title="ログが見つかりません" description="条件に一致する操作ログはありません。" />
        ) : (
          <>
            <AdminDataTable
              rows={sortedData}
              getRowId={(log) => String(log.id)}
              columns={COLUMNS}
              sort={{ key: sortKey, direction: sortDirection, onSort: handleSort }}
              mobileCard={(log) => <AuditLogMobileRow log={log} />}
              mobileLayout="list"
            />
            <p className="mt-3 text-xs text-nicchyo-ink/70">
              {filtered.length} 件表示 / 条件に合う {totalCount} 件
              {totalCount > logs.length && `（新しい順に ${logs.length} 件まで読み込み。期間やロールで絞ると古い記録も出ます）`}
            </p>
          </>
        )}
      </div>
    </AdminPage>
  );
}
