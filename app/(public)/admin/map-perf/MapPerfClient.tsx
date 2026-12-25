"use client";

import { useState } from "react";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { METRIC_DEFS, formatMetric, improvementRatio, type MetricKey } from "@/lib/perf/metrics";
import type { BuildInfo } from "@/lib/perf/buildInfo";
import {
  DEFAULT_MAP_FEATURE_FLAGS,
  MAP_FEATURE_FLAG_DEFS,
  type MapFeatureFlagKey,
} from "@/lib/mapFeatureFlags";
import { useMapPerfState, REPEATS, SHOP_COUNTS, VIEWPORTS, type ShopCountKey, type ViewportKey } from "./useMapPerfState";
import {
  AdminActions,
  AdminButton,
  AdminCheckbox,
  AdminInput,
  AdminNotice,
  AdminPanel,
} from "@/components/admin";
import {
  AbComparisonTable,
  Badge,
  CHART_FALLBACK,
  CHART_GRID,
  FrameStatsCells,
  RunSelect,
  Select,
  Stat,
  envLabel,
  flagsSummary,
  fmt,
  fmtDate,
  formatImprovement,
  improvementTone,
  shortSha,
} from "./MapPerfPieces";

/** 計測結果の表（横に長いので、狭い幅では表の中だけ横に流す） */
const tableClass = "min-w-full text-sm";
const headRowClass = "border-b border-line text-left text-xs text-nicchyo-ink/70";
const thClass = "px-3 py-2 font-semibold";
const tdClass = "px-3 py-2";
const numClass = "px-3 py-2 text-right tabular-nums";

/** 計測結果に名前を付けて保存する入力欄と保存ボタン（今回の結果・A/B 比較で共通） */
function SaveLabelForm({
  label,
  onLabelChange,
  placeholder,
  saving,
  disabled,
  onSave,
  saveText,
  savedNote,
  inputLabel,
}: {
  label: string;
  onLabelChange: (v: string) => void;
  placeholder: string;
  saving: boolean;
  disabled?: boolean;
  onSave: () => void;
  saveText: string;
  savedNote: string | null;
  /** 入力欄の読み上げ名。2つの面で同じ名前にならないように面ごとに渡す */
  inputLabel: string;
}) {
  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      {savedNote ? (
        <span role="status" className="text-sm text-status-good-fg">
          {savedNote}
        </span>
      ) : null}
      <AdminInput
        value={label}
        onChange={(e) => onLabelChange(e.target.value)}
        placeholder={placeholder}
        aria-label={inputLabel}
        className="w-full sm:w-56"
      />
      <AdminButton variant="primary" loading={saving} loadingText="保存中…" disabled={disabled} onClick={onSave}>
        {saveText}
      </AdminButton>
    </div>
  );
}

export default function MapPerfClient({ buildInfo }: { buildInfo: BuildInfo }) {
  const s = useMapPerfState(buildInfo);
  /** 「保存しました」を、保存した面だけに出すための目印（保存の処理そのものは変えない） */
  const [savedFrom, setSavedFrom] = useState<"ab" | "latest" | null>(null);

  return (
    <div className="space-y-8">
      {/* ビルド情報 */}
      <AdminPanel>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-nicchyo-ink/70">計測対象のコード</span>
          <Badge>{envLabel(buildInfo.environment)}</Badge>
          <Badge mono>{buildInfo.branch || "(ブランチ不明)"}</Badge>
          <Badge mono>{shortSha(buildInfo.commitSha)}</Badge>
          {buildInfo.deploymentUrl && <span className="truncate text-xs text-nicchyo-ink/70">{buildInfo.deploymentUrl}</span>}
        </div>
      </AdminPanel>

      {/* 操作 */}
      <AdminPanel
        as="section"
        title="描画を計測する"
        description={s.ready ? (s.running ? s.progress : "準備完了") : "マップを読み込み中…"}
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Select label="画面サイズ" value={s.viewport} disabled={s.running} onChange={(v) => { s.setViewport(v as ViewportKey); s.reload(); }}>
              {VIEWPORTS.map((v) => (
                <option key={v.key} value={v.key}>{v.label}</option>
              ))}
            </Select>
            <Select label="店舗数" value={s.shopCount} disabled={s.running} onChange={(v) => { s.setShopCount(v as ShopCountKey); s.reload(); }}>
              {SHOP_COUNTS.map((sh) => (
                <option key={sh.key} value={sh.key}>{sh.label}</option>
              ))}
            </Select>
            <Select label="回数" value={String(s.repeat)} disabled={s.running} onChange={(v) => s.setRepeat(Number(v) as (typeof REPEATS)[number])}>
              {REPEATS.map((n) => (
                <option key={n} value={n}>{n} 回</option>
              ))}
            </Select>
          </div>
          <AdminActions align="start">
            <AdminButton disabled={s.running} onClick={s.reload}>
              マップを再読込
            </AdminButton>
            {/* 計測は何も保存しないので主ボタンにしない（主ボタンは結果の面の「ログに保存」） */}
            <AdminButton
              loading={s.running && !s.abRunning}
              loadingText="計測中…"
              disabled={!s.ready || s.abRunning}
              onClick={s.run}
            >
              計測を実行
            </AdminButton>
          </AdminActions>

          {/* 実験スイッチ */}
          <div className="rounded-card border border-dashed border-line px-4 py-2">
            <AdminCheckbox
              label="実験スイッチを使う（マップ動作フラグを URL で上書き）"
              hint={s.flagOverride === null ? "オフのときは本番設定（管理画面「設定」）のまま計測します" : undefined}
              checked={s.flagOverride !== null}
              disabled={s.running}
              onChange={(e) => {
                s.setFlagOverride(e.target.checked ? { ...DEFAULT_MAP_FEATURE_FLAGS } : null);
                s.reload();
              }}
            />
            {s.flagOverride && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-2">
                {MAP_FEATURE_FLAG_DEFS.map((def) =>
                  def.options === "boolean" ? (
                    <AdminCheckbox
                      key={def.key}
                      label={def.label}
                      checked={Boolean(s.flagOverride![def.key])}
                      disabled={s.running}
                      onChange={(e) => {
                        s.setFlagOverride({ ...s.flagOverride!, [def.key]: e.target.checked });
                        s.reload();
                      }}
                    />
                  ) : (
                    <Select
                      key={def.key}
                      label={def.label}
                      value={String(s.flagOverride![def.key])}
                      disabled={s.running}
                      onChange={(v) => {
                        s.setFlagOverride({ ...s.flagOverride!, [def.key]: v });
                        s.reload();
                      }}
                    >
                      {def.options.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </Select>
                  )
                )}
              </div>
            )}
          </div>

          {/* A/B 比較 */}
          <div className="space-y-3 rounded-card border border-dashed border-line p-4">
            <h3 className="text-sm font-semibold text-nicchyo-ink">A/B 比較</h3>
            <div className="flex flex-wrap items-center gap-3">
              <Select label="比較する要素" value={s.compareKey} disabled={s.running} onChange={(v) => s.setCompareKey(v as MapFeatureFlagKey | "")}>
                <option value="">選択</option>
                {MAP_FEATURE_FLAG_DEFS.map((def) => (
                  <option key={def.key} value={def.key}>{def.label}</option>
                ))}
              </Select>
              <AdminButton
                loading={s.abRunning}
                loadingText="比較計測中…"
                disabled={!s.compareKey || (s.running && !s.abRunning)}
                onClick={s.runCompare}
              >
                全選択肢をまとめて計測
              </AdminButton>
            </div>
            <p className="text-xs text-nicchyo-ink/70">
              選んだ要素の各選択肢について、マップを読み直して {s.repeat} 回ずつ計測します。他のフラグは実験スイッチの値（未使用なら既定値）で固定します。
            </p>
          </div>

          {s.error && (
            <AdminNotice tone="critical" announce="assertive">
              {s.error}
            </AdminNotice>
          )}
          <p className="text-xs text-nicchyo-ink/70">
            計測中はこのタブを前面にしたまま触らないでください。数字は端末やブラウザの状態で揺れるので、3 回以上取って中央値で比べるのがおすすめです。
            CPU を遅くした条件（スマホ相当）で測りたいときは Chrome の DevTools で CPU throttling を有効にするか、CLI の <code className="rounded-chip bg-nicchyo-ink/10 px-1">node scripts/map-bench.mjs</code> を使ってください。
          </p>
        </div>
      </AdminPanel>

      {/* マップ本体 */}
      <section aria-label="計測用マップ" className="rounded-card border border-line bg-nicchyo-ink/[0.03] p-4">
        <div className="mx-auto overflow-hidden rounded-card border border-line bg-white" style={{ width: s.vp.width, maxWidth: "100%" }}>
          <iframe
            key={s.frameKey}
            ref={s.iframeRef}
            src={s.iframeSrc}
            title="計測用マップ"
            width={s.vp.width}
            height={s.vp.height}
            className="block"
            style={{ width: s.vp.width, height: s.vp.height, maxWidth: "100%", border: 0 }}
          />
        </div>
      </section>

      {/* A/B 比較の結果 */}
      {s.abResults.length > 0 && (
        <AdminPanel
          as="section"
          title={`A/B 比較の結果${s.repeat > 1 ? `（各 ${s.repeat} 回の中央値）` : ""}`}
          footer={
            <SaveLabelForm
              label={s.label}
              onLabelChange={s.setLabel}
              placeholder="ラベル（例: SVG vs div）"
              inputLabel="A/B 比較の結果に付けるラベル"
              saving={s.saving}
              disabled={s.abRunning}
              onSave={() => {
                setSavedFrom("ab");
                void s.saveCompare();
              }}
              saveText="全部ログに保存"
              savedNote={savedFrom === "ab" ? s.savedNote : null}
            />
          }
        >
          <AbComparisonTable results={s.abResults} />
        </AdminPanel>
      )}

      {/* 今回の結果 */}
      {s.latest.length > 0 && s.latestMedian && (
        <AdminPanel
          as="section"
          title={`今回の結果${s.latest.length > 1 ? `（${s.latest.length} 回の中央値）` : ""}`}
          footer={
            <SaveLabelForm
              label={s.label}
              onLabelChange={s.setLabel}
              placeholder="ラベル（例: SVG 化後）"
              inputLabel="今回の結果に付けるラベル"
              saving={s.saving}
              onSave={() => {
                setSavedFrom("latest");
                void s.save();
              }}
              saveText="ログに保存"
              savedNote={savedFrom === "latest" ? s.savedNote : null}
            />
          }
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {METRIC_DEFS.filter((d) => d.primary).map((d) => (
              <Stat key={d.key} label={d.label} value={formatMetric(s.latestMedian![d.key], d)} />
            ))}
          </div>

          <details className="mt-4">
            <summary className="cursor-pointer py-2 text-sm text-nicchyo-ink/70">全指標とズーム段階ごとの内訳を見る</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              {METRIC_DEFS.filter((d) => !d.primary).map((d) => (
                <Stat key={d.key} label={d.label} value={formatMetric(s.latestMedian![d.key], d)} />
              ))}
            </div>
            {s.latest.map((report, idx) => (
              <div key={idx} className="mt-4 overflow-x-auto">
                {s.latest.length > 1 && <div className="mb-1 text-xs font-semibold text-nicchyo-ink/70">{idx + 1} 回目</div>}
                <table className={tableClass}>
                  <thead>
                    <tr className={headRowClass}>
                      <th className={thClass}>場面</th>
                      <th className={`${thClass} text-right`}>フレーム数</th>
                      <th className={`${thClass} text-right`}>平均 ms</th>
                      <th className={`${thClass} text-right`}>p95 ms</th>
                      <th className={`${thClass} text-right`}>最長 ms</th>
                      <th className={`${thClass} text-right`}>コマ落ち</th>
                      <th className={`${thClass} text-right`}>ロングタスク ms</th>
                      <th className={`${thClass} text-right`}>完了まで ms</th>
                      <th className={`${thClass} text-right`}>DOM マーカー / 要素</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-line">
                      <td className={tdClass}>アイドル</td>
                      <FrameStatsCells s={report.idle} />
                      <td className="px-3 py-2 text-right">-</td>
                      <td className={numClass}>{report.dom.markerCount} / {report.dom.markerPaneElements}</td>
                    </tr>
                    {report.zoomSteps.map((z, i) => (
                      <tr key={i} className="border-b border-line">
                        <td className={tdClass}>ズーム {z.fromZoom} → {z.toZoom}</td>
                        <FrameStatsCells s={z} />
                        <td className={numClass}>{fmt(z.zoomEndMs, 0)}</td>
                        <td className={numClass}>{z.markerCount} / {z.markerPaneElements}</td>
                      </tr>
                    ))}
                    <tr className="border-b border-line">
                      <td className={tdClass}>パン</td>
                      <FrameStatsCells s={report.pan} />
                      <td className="px-3 py-2 text-right">-</td>
                      <td className="px-3 py-2 text-right">-</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </details>
        </AdminPanel>
      )}

      {/* 推移グラフ */}
      <AdminPanel as="section" title="推移グラフ">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Select label="指標" value={s.metricKey} onChange={(v) => s.setMetricKey(v as MetricKey)}>
            {METRIC_DEFS.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </Select>
          <Select label="ブランチ" value={s.branchFilter} onChange={s.setBranchFilter}>
            <option value="">すべて</option>
            {s.branches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </Select>
          <AdminCheckbox
            label={`今の条件（${s.vp.width}×${s.vp.height} / ${s.sc.count || "実データ"}）だけ`}
            checked={s.sameConditionOnly}
            onChange={(e) => s.setSameConditionOnly(e.target.checked)}
          />
        </div>
        {s.chartData.length === 0 ? (
          <p className="text-sm text-nicchyo-ink/70">該当する計測結果がありません。計測して「ログに保存」すると、ここに積み上がります。</p>
        ) : (
          <>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.chartData} margin={{ top: 8, right: 16, left: 0, bottom: 48 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" interval={0} height={60} />
                  <YAxis tick={{ fontSize: 11 }} unit={s.metricDef.unit === "ms" ? "ms" : ""} />
                  <Tooltip
                    formatter={(v) => [formatMetric(typeof v === "number" ? v : null, s.metricDef), s.metricDef.label]}
                    labelFormatter={(_, payload) => {
                      const p = payload?.[0]?.payload as (typeof s.chartData)[number] | undefined;
                      return p ? `${p.name}\n${p.branch} @ ${p.sha} (${p.env})` : "";
                    }}
                    contentStyle={{ fontSize: 12, whiteSpace: "pre-line" }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {s.chartData.map((d) => (
                      <Cell key={d.id} fill={s.branchColor.get(d.branch) ?? CHART_FALLBACK} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-nicchyo-ink/70">
              {s.branches.map((b) => (
                <span key={b} className="flex items-center gap-1">
                  <span className="inline-block h-3 w-3 rounded-sm" style={{ background: s.branchColor.get(b) }} />
                  {b}
                </span>
              ))}
              <span>小さいほど良い</span>
            </div>
          </>
        )}
      </AdminPanel>

      {/* 2 件比較 */}
      <AdminPanel as="section" title="2 件を比較">
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <RunSelect label="A（変更前）" value={s.compareA} onChange={s.setCompareA} runs={s.filteredRuns} />
          <span aria-hidden="true" className="text-nicchyo-ink/70">→</span>
          <RunSelect label="B（変更後）" value={s.compareB} onChange={s.setCompareB} runs={s.filteredRuns} />
        </div>
        {s.runA && s.runB && s.runA.metrics && s.runB.metrics ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr className={headRowClass}>
                  <th className={thClass}>指標（小さいほど良い）</th>
                  <th className={`${thClass} text-right`}>{s.runA.label} <span className="font-mono">{shortSha(s.runA.commit_sha)}</span></th>
                  <th className={`${thClass} text-right`}>{s.runB.label} <span className="font-mono">{shortSha(s.runB.commit_sha)}</span></th>
                  <th className={`${thClass} text-right`}>改善率</th>
                </tr>
              </thead>
              <tbody>
                {METRIC_DEFS.map((d) => {
                  const a = s.runA!.metrics![d.key];
                  const b = s.runB!.metrics![d.key];
                  const ratio = improvementRatio(a, b);
                  return (
                    <tr key={d.key} className="border-b border-line">
                      <td className={tdClass}>{d.label}</td>
                      <td className={numClass}>{formatMetric(a, d)}</td>
                      <td className={numClass}>{formatMetric(b, d)}</td>
                      <td className={`${numClass} ${improvementTone(ratio)}`}>{formatImprovement(ratio)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nicchyo-ink/70">比較する 2 件を選んでください。</p>
        )}
      </AdminPanel>

      {/* ログ一覧 */}
      <AdminPanel
        as="section"
        title="計測結果ログ"
        actions={
          <AdminButton variant="ghost" size="sm" loading={s.loadingRuns} loadingText="読み込み中…" onClick={() => void s.loadRuns()}>
            更新
          </AdminButton>
        }
      >
        {s.filteredRuns.length === 0 ? (
          <p className="text-sm text-nicchyo-ink/70">まだ保存された計測結果がありません。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr className={headRowClass}>
                  <th className={thClass}>日時</th>
                  <th className={thClass}>ラベル</th>
                  <th className={thClass}>ブランチ</th>
                  <th className={thClass}>コミット</th>
                  <th className={thClass}>環境</th>
                  <th className={thClass}>条件</th>
                  <th className={thClass}>フラグ</th>
                  {METRIC_DEFS.filter((d) => d.primary).map((d) => (
                    <th key={d.key} className={`${thClass} text-right`}>{d.label}</th>
                  ))}
                  <th className={thClass}>
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.filteredRuns.map((r) => (
                  <tr key={r.id} className="border-b border-line">
                    <td className="whitespace-nowrap px-3 py-2 text-nicchyo-ink/70">{fmtDate(r.created_at)}</td>
                    <td className="px-3 py-2 font-medium text-nicchyo-ink">{r.label || "-"}</td>
                    <td className={tdClass}>
                      <span className="inline-flex items-center gap-1 font-mono text-xs">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.branchColor.get(r.branch || "(不明)") }} />
                        {r.branch || "-"}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-nicchyo-ink/70">{shortSha(r.commit_sha)}</td>
                    <td className="px-3 py-2 text-xs text-nicchyo-ink/70">{envLabel(r.environment)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-nicchyo-ink/70">
                      {r.viewport_width}×{r.viewport_height} / {r.shop_count || "実"}店 / CPU×{r.cpu_throttle}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-nicchyo-ink/70">{flagsSummary(r.flags)}</td>
                    {METRIC_DEFS.filter((d) => d.primary).map((d) => (
                      <td key={d.key} className={numClass}>{formatMetric(r.metrics?.[d.key] ?? null, d)}</td>
                    ))}
                    <td className="px-3 py-1 text-right">
                      <AdminButton
                        variant="dangerSecondary"
                        size="sm"
                        aria-label={`${fmtDate(r.created_at)} ${r.label || ""}の計測結果を削除`.replace(/\s+の/, "の")}
                        onClick={() => void s.remove(r.id)}
                      >
                        削除
                      </AdminButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-nicchyo-ink/70">
          CLI からも同じログに保存できます: <code className="rounded-chip bg-nicchyo-ink/10 px-1">node scripts/map-bench.mjs --url http://localhost:3000 --label &quot;変更前&quot; --runs 3 --cpu 4 --save</code>
        </p>
      </AdminPanel>
    </div>
  );
}
