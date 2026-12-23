"use client";

import { useEffect, useRef, useState } from "react";
import { AdminButton, AdminInput, AdminSelect, adminButtonClass } from "@/components/admin";
import { FullscreenDialog } from "@/components/overlay/FullscreenDialog";
import { nextSundayJstString } from "@/lib/time/jstDate";
import { SchedulePointPicker } from "../market-schedule/components/SchedulePointPicker";
import { placeName, planFor, readPlan, type Schedule } from "@/lib/market-schedule/dayPlan";

type Props = {
  data: Schedule; date: string; scope: string; plan: ReturnType<typeof planFor>;
  update: (data: Schedule) => void; exit: () => void;
};

export function DayEditor({ data, date, scope, plan, update, exit }: Props) {
  const picker = useRef<HTMLSelectElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lock = useRef(false);
  const [selected, setSelected] = useState("");
  const [choice, setChoice] = useState("");
  const [query, setQuery] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const place = data.places.find(p => p.id === selected);
  const edit = place && plan.edit(selected, choice);
  useEffect(() => { heading.current?.focus(); }, [selected, review]);
  useEffect(() => {
    if (!busy && notice) picker.current?.focus();
  }, [busy, notice]);
  const dirty = !!choice;
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = ""; }
    function back() {
      if (lock.current || (dirty && !confirm("未保存の変更を破棄して終了しますか？"))) {
        history.pushState({ dayEditor: true }, "", location.href);
      } else exit();
    }
    if (dirty) window.addEventListener("beforeunload", warn);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, exit]);

  function select(id: string, saved = false) {
    if (id === selected || (!saved && (lock.current || (dirty && !confirm("未保存の変更を破棄しますか？"))))) return;
    setSelected(id);
    setQuery("");
    setChoice("");
    setReview(false);
    setNotice("");
    setError("");
    if (!id) picker.current?.focus();
  }

  async function save() {
    if (!edit?.valid || !place || lock.current || stale) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      // 版番号だけでは、休市・繰り返し・他区画の変更を検出できない。
      const fresh = await readPlan();
      const target = fresh.places.find(p => p.id === selected);
      if (!target || placeName(target) !== placeName(place) || nextSundayJstString() > date ||
          fresh.enabled !== data.enabled ||
          JSON.stringify(planFor(fresh, date).edit(selected, choice)) !== JSON.stringify(edit)) {
        setStale(true);
        return;
      }
      const response = await fetch("/api/admin/market-schedule", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit.change),
      });
      if (response.status === 409) { setStale(true); return; }
      if (!response.ok || !(await response.json()).ok) throw new Error();
      select("", true);
      setNotice(placeName(place) + " の予定を保存しました");
      try { update(await readPlan()); }
      catch { setStale(true); }
    } catch {
      setError("保存を確認できませんでした。接続を確認して再試行してください。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function cancel() {
    if (lock.current) return;
    if (review) setReview(false);
    else if (selected) select("");
    else history.back();
  }
  return <FullscreenDialog title="日曜市の出店予定を編集" onCancel={cancel}>
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2">
      <div><strong className="text-sm">{date} 日曜市</strong><p className="text-xs">概略位置・実寸ではありません</p></div>
      <AdminButton size="sm" disabled={busy} onClick={() => history.back()}>編集終了</AdminButton>
    </header>
    {notice && <p role="status" className="px-3 py-1 text-sm">{notice}</p>}
    {stale && <p role="alert" className="px-3 text-sm">最新の予定を確認してください。再読み込みで選択は解除されます。<AdminButton onClick={() => location.reload()}>再読み込み</AdminButton></p>}
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <SchedulePointPicker plan={plan.byId} selected={selected} onSelect={select}
          className="flex min-h-0 flex-1 overflow-hidden [&_button]:min-h-tap [&_button]:min-w-11" />
        <AdminSelect ref={picker} aria-label="区画を選ぶ" className="!absolute top-3 left-3 w-40 max-w-[55%]" value={selected}
          disabled={busy || stale} onChange={e => select(e.target.value)}>
          <option value="">区画を選ぶ</option>
          {data.places.map(p => <option key={p.id} value={p.id}>{placeName(p)}　{plan.describe(plan.byId.get(p.id)!)}</option>)}
        </AdminSelect>
      </div>
      {place && edit && <section aria-labelledby="slot" className="max-h-[56%] shrink-0 space-y-3 overflow-auto overscroll-contain border-t border-line bg-white p-4 md:max-h-full md:w-[22rem] md:border-l md:border-t-0">
        <div className="flex items-center justify-between">
          <h2 ref={heading} tabIndex={-1} id="slot" className="font-bold">{placeName(place)}</h2>
          <AdminButton size="sm" variant="ghost" disabled={busy} onClick={() => select("")}>閉じる</AdminButton>
        </div>
        <p className="text-sm">変更前　{edit.before}</p>
        {review ? <>
          <h3 className="font-bold">この変更を保存しますか？</h3>
          <p>{date} 日曜市のみ<br />{edit.action} → {edit.after}</p>
          <p className="text-sm">他の日や区画の位置は変わりません。{scope}</p>
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-2">
            <AdminButton disabled={busy} onClick={cancel}>戻る</AdminButton>
            <AdminButton variant="primary" loading={busy} disabled={stale} onClick={save}>保存する</AdminButton>
          </div>
        </> : <>
          <AdminInput type="search" aria-label="登録店舗を検索" placeholder="登録店舗を検索" value={query} onChange={e => { setQuery(e.target.value); setChoice(""); }} />
          <div className="space-y-1">
            {edit.options.filter(o => o.label.includes(query.trim())).map(o => <AdminButton key={o.id} block
              disabled={o.id === edit.current} aria-pressed={choice === o.id}
              className="!whitespace-normal aria-pressed:bg-nicchyo-soft-green"
              onClick={() => setChoice(choice === o.id ? "" : o.id)}>{choice === o.id && "✓ "}{o.label}</AdminButton>)}
          </div>
          {!edit.options.some(o => !["closed","clear"].includes(o.id)) &&
            <p className="text-sm">この日に有効な登録店舗がありません。</p>}
          {query.trim() && !edit.options.some(o => o.label.includes(query.trim())) && <p role="status">該当する登録店舗がありません。</p>}
          {edit.conflict && <p role="alert">他の区画や出店予定と重複します。先に出店予定管理で確認してください。</p>}
          <AdminButton block variant="primary" disabled={!edit.valid || stale} onClick={() => setReview(true)}>変更を確認</AdminButton>
          {!dirty && <a className={adminButtonClass({ variant: "ghost" })} href={`/admin/market-schedule?location=${encodeURIComponent(place.id)}`}>出店予定管理で登録・確認</a>}
        </>}
      </section>}
    </div>
  </FullscreenDialog>;
}
