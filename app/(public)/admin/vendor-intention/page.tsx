"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AdminButton,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  EmptyState,
} from "@/components/admin";
import { Badge, type BadgeProps } from "@/components/ui";
import IntentionPointMap, { type IntentionMapPoint } from "@/components/intention/IntentionPointMap";
import type { IntentionSeason } from "@/lib/vendor/intention";
import { seasonStatus, type SeasonStatus } from "@/lib/vendor/intentionSeasonAdmin";
import type { IntentionSummary } from "@/lib/vendor/intentionSummary";

type SummaryState =
  | { status: "idle" }
  | { status: "loading"; seasonYear: number }
  | { status: "error"; seasonYear: number; message: string }
  | { status: "ready"; seasonYear: number; summary: IntentionSummary };

const STATUS_LABELS: Record<SeasonStatus, string> = {
  upcoming: "受付前",
  open: "受付中",
  closed: "受付終了",
};

/** 状態の札の色（docs/ADMIN_UI.md：良否の3段＋中立） */
const STATUS_BADGE: Record<SeasonStatus, BadgeProps["variant"]> = {
  upcoming: "info",
  open: "good",
  closed: "neutral",
};

const EMPTY_FORM = { title: "", opensOn: "", closesOn: "" };

/** 出店意向調査の受付期間（季節）を作る・今すぐ開く・今すぐ閉じる */
export default function AdminVendorIntentionPage() {
  const [seasons, setSeasons] = useState<IntentionSeason[]>([]);
  const [today, setToday] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [summary, setSummary] = useState<SummaryState>({ status: "idle" });

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/vendor-intention-seasons", { cache: "no-store" });
    const body = (await response.json().catch(() => ({}))) as { seasons?: IntentionSeason[]; today?: string; error?: string };
    if (!response.ok) {
      setError(body.error ?? "季節の一覧を読み込めませんでした");
      return;
    }
    setSeasons(body.seasons ?? []);
    setToday(body.today ?? "");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 季節の集計（丁目ごと・場所ごと）。運営は伏せずに件数を見る */
  const loadSummary = async (seasonYear: number) => {
    setSummary({ status: "loading", seasonYear });
    try {
      const response = await fetch(`/api/admin/vendor-intention-seasons/${seasonYear}/summary`, { cache: "no-store" });
      const body = (await response.json().catch(() => ({}))) as { summary?: IntentionSummary; error?: string };
      if (!response.ok || !body.summary) {
        setSummary({ status: "error", seasonYear, message: body.error ?? "集計を読み込めませんでした" });
        return;
      }
      setSummary({ status: "ready", seasonYear, summary: body.summary });
    } catch {
      setSummary({ status: "error", seasonYear, message: "集計を読み込めませんでした" });
    }
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    const response = await fetch("/api/admin/vendor-intention-seasons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: form.title,
        opensOn: form.opensOn,
        closesOn: form.closesOn,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "季節を作れませんでした");
      return;
    }
    setForm(EMPTY_FORM);
    setNotice("受付期間を作りました。開始日になると、出店者の画面で回答を受け付けます。");
    await load();
  };

  const changeStatus = async (season: IntentionSeason, action: "open" | "close") => {
    setBusy(true);
    setError("");
    setNotice("");
    const response = await fetch(`/api/admin/vendor-intention-seasons/${season.seasonYear}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "受付の状態を変えられませんでした");
      return;
    }
    setNotice(action === "open" ? `${season.seasonYear}年の受付を開きました。` : `${season.seasonYear}年の受付を閉じました。`);
    await load();
  };

  return (
    <AdminPage
      title="出店意向調査"
      description="来季の出店意向を出店者から集める受付期間を作り、今すぐ開く・閉じるを切り替えます（日付は日本時間）"
    >
      {(error || notice) && (
        <div className="space-y-3">
          {error && (
            <AdminNotice tone="critical" announce="assertive">
              {error}
            </AdminNotice>
          )}
          {notice && (
            <AdminNotice tone="success" announce="polite">
              {notice}
            </AdminNotice>
          )}
        </div>
      )}

      <AdminSection title="受付期間の一覧">
        {seasons.length === 0 ? (
          <AdminPanel>
            <EmptyState title="まだ受付期間がありません" description="下のフォームから作ってください。" />
          </AdminPanel>
        ) : (
          <ul className="space-y-3" aria-label="受付期間の一覧">
            {seasons.map((season) => {
              const status = seasonStatus(season, today || season.opensOn);
              return (
                <AdminPanel
                  key={season.seasonYear}
                  as="li"
                  footer={
                    <>
                      <AdminButton size="sm" disabled={busy} onClick={() => void loadSummary(season.seasonYear)}>
                        集計を見る
                      </AdminButton>
                      {status !== "open" && (
                        <AdminButton size="sm" disabled={busy} onClick={() => void changeStatus(season, "open")}>
                          今すぐ受付を開く
                        </AdminButton>
                      )}
                      {status !== "closed" && (
                        <AdminButton size="sm" disabled={busy} onClick={() => void changeStatus(season, "close")}>
                          今すぐ受付を閉じる
                        </AdminButton>
                      )}
                    </>
                  }
                >
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-nicchyo-ink">
                    {season.seasonYear}年 {season.title}
                    <Badge variant={STATUS_BADGE[status]}>{STATUS_LABELS[status]}</Badge>
                  </p>
                  <p className="mt-1 text-xs text-nicchyo-ink/70">
                    {season.opensOn} 〜 {season.closesOn}
                  </p>
                </AdminPanel>
              );
            })}
          </ul>
        )}
      </AdminSection>

      {summary.status !== "idle" && (
        <AdminPanel as="section" title={`${summary.seasonYear}年の集計（丁目・場所）`}>
          {summary.status === "loading" && <AdminLoadingState label="読み込んでいます…" />}
          {summary.status === "error" && (
            <AdminNotice tone="critical" announce="assertive">
              {summary.message}
            </AdminNotice>
          )}
          {summary.status === "ready" && (
            <div className="space-y-4">
              <p className="text-sm text-nicchyo-ink">回答者: {summary.summary.respondents ?? 0}店</p>
              <table className="w-full text-sm text-nicchyo-ink">
                <caption className="sr-only">丁目ごとの件数</caption>
                <thead>
                  <tr className="border-b border-line text-left text-xs text-nicchyo-ink/70">
                    <th scope="col" className="py-2 font-semibold">丁目</th>
                    <th scope="col" className="py-2 font-semibold">件数</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {summary.summary.chomes.map((cell) => (
                    <tr key={cell.chome}>
                      <td className="py-2">{cell.name}</td>
                      <td className="py-2 tabular-nums">{cell.count ?? 0}店</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <IntentionPointMap
                points={summary.summary.places.map((cell): IntentionMapPoint => ({
                  id: cell.placeId,
                  label: `${cell.storeNumber}番${cell.name ? `（${cell.name}）` : ""}: ${cell.count ?? 0}店`,
                  chome: cell.chome,
                  lat: cell.lat,
                  lng: cell.lng,
                  count: cell.count,
                }))}
                selectedId={null}
                activeChome={null}
                label="場所ごとの件数の地図"
              />
              <ul className="divide-y divide-line text-sm text-nicchyo-ink">
                {summary.summary.places.map((cell) => (
                  <li key={cell.placeId} className="flex justify-between gap-3 py-2">
                    <span>{cell.storeNumber}番{cell.name ? `（${cell.name}）` : ""}</span>
                    <span className="font-bold tabular-nums">{cell.count ?? 0}店</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AdminPanel>
      )}

      <AdminPanel
        as="section"
        title="受付期間を作る"
        footer={
          <AdminButton variant="primary" disabled={busy} onClick={() => void submit()}>
            作成する
          </AdminButton>
        }
      >
        <div className="space-y-4">
          <AdminField label="名前" hint="例: 2027年 来季の出店意向">
            <AdminInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={80} />
          </AdminField>
          <AdminField label="受付の開始日">
            <AdminInput type="date" value={form.opensOn} onChange={(e) => setForm({ ...form, opensOn: e.target.value })} />
          </AdminField>
          <AdminField label="受付の締切日" hint="この日まで回答を変更できます">
            <AdminInput type="date" value={form.closesOn} onChange={(e) => setForm({ ...form, closesOn: e.target.value })} />
          </AdminField>
          <p className="text-xs text-nicchyo-ink/70">既存の受付期間と日付が重なると作れません。</p>
        </div>
      </AdminPanel>
    </AdminPage>
  );
}
