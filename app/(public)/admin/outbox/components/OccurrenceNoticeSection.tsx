"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AdminActions, AdminButton, AdminField, AdminInput, AdminLoadingState, AdminNotice,
  AdminPanel, AdminSelect, AdminTextarea, adminButtonClass,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { formatEventDate } from "@/lib/market/calendar";
import { storyOccurrenceStatus, type StoryOccurrence } from "@/lib/story/occurrences";
import { todayJstString } from "@/lib/time/jstDate";

type Occurrence = Omit<StoryOccurrence, "note">;
type Notice = { id: string; marketId: string; date: string; title: string; body: string | null; published: boolean };
type NoticeList = { occurrences: Occurrence[]; notices: Notice[] };

const ENDPOINT = "/api/city/story-notices";
const EMPTY_FORM = { marketId: "", date: "", title: "", body: "" };

export function OccurrenceNoticeSection() {
  const [result, setResult] = useState<NoticeList | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadKey, setLoadKey] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(ENDPOINT, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("failed");
        const data = await r.json() as NoticeList;
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [loadKey]);

  const markets = [...new Map((result?.occurrences ?? []).map((day) => [day.marketId, day])).values()];
  const days = (result?.occurrences ?? []).filter((day) => day.marketId === form.marketId);
  const chosen = days.find((day) => day.date === form.date);
  const marketName = (id: string) => markets.find((market) => market.marketId === id)?.marketName ?? "現在は選べない市";
  const dateLabel = (date: string, id: string) => `${formatEventDate(date)} ${marketName(id)}`;
  const ready = Boolean((editing || chosen) && form.title.trim() && form.body.trim());

  function reload() {
    setLoadError(false);
    setResult(null);
    setLoadKey((value) => value + 1);
  }

  async function save(published: boolean) {
    if (!ready || pending.current) return;
    pending.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch(editing ? `${ENDPOINT}/${editing.id}` : ENDPOINT, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(!editing && chosen ? { marketId: chosen.marketId, date: chosen.date } : {}),
          title: form.title.trim(),
          body: form.body.trim(),
          published,
        }),
      });
      const data = await response.json().catch(() => null) as { error?: unknown } | null;
      if (!response.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "保存できませんでした");
      }
      const target = dateLabel(form.date, form.marketId);
      setFeedback({
        ok: true,
        message: published ? `${target}のお知らせを公開しました。` : editing?.published ? "お知らせを非公開にしました。" : "下書きを保存しました。",
      });
      setEditing(null);
      setForm(EMPTY_FORM);
      reload();
    } catch (error) {
      setFeedback({ ok: false, message: error instanceof Error ? error.message : "保存できませんでした" });
    } finally {
      setSaving(false);
      pending.current = false;
    }
  }

  return (
    <div className="space-y-6">
      {feedback && <AdminNotice tone={feedback.ok ? "success" : "critical"} announce={feedback.ok ? "polite" : "assertive"}>
        {feedback.message}
      </AdminNotice>}
      {loadError ? (
        <AdminNotice tone="critical" announce="assertive" title="開催回とお知らせを読み込めませんでした"
          action={<AdminButton onClick={reload}>再読み込み</AdminButton>} />
      ) : !result ? <AdminLoadingState label="開催回とお知らせを読み込んでいます…" /> : (
        <>
          <AdminPanel
            title={editing ? "開催回のお知らせを編集" : "開催回のお知らせを作る"}
            description="公開すると、選んだ市・日付の近況と開催カレンダーに表示されます。開催後も近況の同じ開催回から読めます。"
          >
            <form id="occurrence-notice-form" tabIndex={-1} className="space-y-4" onSubmit={(event) => event.preventDefault()}>
              {editing ? (
                <AdminNotice title={dateLabel(editing.date, editing.marketId)}>
                  このお知らせの開催回は変更できません。別の開催回には新しく作成してください。
                </AdminNotice>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <AdminField label="市を選ぶ" required>
                    <AdminSelect disabled={saving} value={form.marketId}
                      onChange={(e) => setForm((prev) => ({ ...prev, marketId: e.target.value, date: "" }))}>
                      <option value="">市を選んでください</option>
                      {markets.map((market) => <option key={market.marketId} value={market.marketId}>{market.marketName}</option>)}
                    </AdminSelect>
                  </AdminField>
                  <AdminField label="開催日を選ぶ" required>
                    <AdminSelect disabled={!form.marketId || saving} value={form.date} onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}>
                      <option value="">開催日を選んでください</option>
                      {days.map((day) => <option key={day.date} value={day.date}>
                        {formatEventDate(day.date)}・{storyOccurrenceStatus(day.status, day.date > todayJstString())}
                      </option>)}
                    </AdminSelect>
                  </AdminField>
                </div>
              )}
              {!editing && !markets.length && <AdminNotice>今後4週間に選べる開催回はありません。</AdminNotice>}
              {!editing && chosen && (
                <AdminNotice title={dateLabel(chosen.date, chosen.marketId)}>
                  <Link href={`/story/${encodeURIComponent(chosen.marketSlug)}/${chosen.date}`} prefetch={false} target="_blank" rel="noopener">
                    近況の掲載先を開く（別タブ）
                  </Link>
                </AdminNotice>
              )}
              <AdminField label="タイトル" required>
                <AdminInput disabled={saving} value={form.title} maxLength={100} onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))} />
              </AdminField>
              <AdminField label="本文" required hint={`${form.body.length} / 1000`}>
                <AdminTextarea disabled={saving} rows={5} value={form.body} maxLength={1000}
                  onChange={(e) => setForm((prev) => ({ ...prev, body: e.target.value }))} />
              </AdminField>
              <AdminActions>
                {editing && <AdminButton disabled={saving} onClick={() => { setEditing(null); setForm(EMPTY_FORM); }}>編集をやめる</AdminButton>}
                {editing?.published ? (
                  <AdminButton variant="dangerSecondary" disabled={!ready || saving} onClick={() => void save(false)}>公開を取り下げる</AdminButton>
                ) : (
                  <AdminButton disabled={!ready || saving} onClick={() => void save(false)}>下書き保存</AdminButton>
                )}
                <AdminButton variant="primary" disabled={!ready} loading={saving} onClick={() => void save(true)}>
                  {editing?.published ? "公開内容を更新" : "この開催回に公開"}
                </AdminButton>
              </AdminActions>
            </form>
          </AdminPanel>

          <AdminPanel title="これまでのお知らせ" description="公開中の内容は編集・取り下げができます。">
            {!result.notices.length ? <p className="text-sm text-nicchyo-ink/70">まだ投稿はありません。</p> : (
              <ul className="divide-y divide-line">
                {result.notices.map((notice) => (
                  <li key={notice.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-nicchyo-ink/75">{dateLabel(notice.date, notice.marketId)}</p>
                      <p className="break-words font-bold">{notice.title}</p>
                      <Badge variant={notice.published ? "good" : "neutral"}>{notice.published ? "公開設定" : "非公開"}</Badge>
                    </div>
                    <button type="button" disabled={saving} className={adminButtonClass({ size: "sm" })}
                      aria-label={`${notice.title}を編集`}
                      onClick={() => {
                        setFeedback(null);
                        setEditing(notice);
                        setForm({ marketId: notice.marketId, date: notice.date, title: notice.title, body: notice.body ?? "" });
                        document.getElementById("occurrence-notice-form")?.focus();
                      }}>編集</button>
                  </li>
                ))}
              </ul>
            )}
          </AdminPanel>
        </>
      )}
    </div>
  );
}
