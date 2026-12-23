"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AdminButton, AdminInput, AdminSelect, adminButtonClass } from "@/components/admin";
import { FullscreenDialog } from "@/components/overlay/FullscreenDialog";
import { todayJstString } from "@/lib/time/jstDate";
import { SchedulePointPicker } from "../market-schedule/components/SchedulePointPicker";
import { placeName, planFor, readPlan, type Schedule } from "@/lib/market-schedule/dayPlan";

import { MeasurementForm } from "@/components/admin/MeasurementForm";
import { StallInputs, parseDraft, toDraft } from "@/components/admin/StallInputs";
import { sizeOf, labelSize, validSize, unknownSize, stallPlan, type Measurements } from "@/lib/market-schedule/stalls";

const endpoint = "/api/admin/stall-sizes";
type Props = {
  data: Schedule; date: string; dayLabel: string; scope: string; plan: ReturnType<typeof planFor>;
  update: (data: Schedule) => void; exit: () => void;
};

export function DayEditor({ data, date, dayLabel, scope, plan, update, exit }: Props) {
  const { id: marketId, name: marketName } = data.market;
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
  const [measurements,setMeasurements] = useState<Measurements>();
  const [failed,setFailed] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [form,setForm] = useState<"site"|"normal"|"exception">();
  const [draft,setDraft] = useState(toDraft(unknownSize));
  useEffect(() => {
    let active = true;
    void fetch(`${endpoint}?market=${marketId}`,{cache:"no-store"}).then(async res => {
      if (!res.ok) throw new Error();
      const state = await res.json();
      if (active) setMeasurements(state);
    }).catch(()=>{ if (active) setFailed(true); });
    return () => { active=false; };
  },[refresh,marketId]);
  const sizes = useMemo(()=>measurements && stallPlan(data,date,measurements),[data,date,measurements]);
  const place = data.places.find(p => p.id === selected);
  const edit = place && plan.edit(selected, choice);
  useEffect(() => { heading.current?.focus(); }, [selected, review]);
  useEffect(() => {
    if (!busy && notice) picker.current?.focus();
  }, [busy, notice]);
  const dirty = !!choice || !!form;
  const vendor = data.memberships.find(m=>m.id===choice)?.vendor_id;
  const actual = parseDraft(draft);
  const previous = sizeOf(sizes?.allocations.get(selected));
  const wanted = vendor && sizes ? sizes.desired(vendor) : unknownSize;
  const fit = sizes?.assess(selected,wanted) ?? "";
  const result = sizes?.assess(selected,actual) ?? "";
  const resize = !!vendor && edit?.current === choice && plan.byId.get(selected)?.state==="scheduled";
  const canSave = measurements && (edit?.valid || resize) && validSize(actual) &&
    (!vendor || (!fit.startsWith("不可") && !result.startsWith("不可") &&
    (!actual.width || (result.startsWith("候補") && actual.width >= (wanted.width ?? 0) && actual.depth! >= (wanted.depth ?? 0)))));
  const candidates = useMemo(() => {
    const hints = new Map<string,string>();
    if (!vendor || !sizes) return hints;
    const targets = new Set(data.memberships.filter(m=>m.vendor_id===vendor && data.periods.some(p=>p.membership_id===m.id && p.starts_on<=date && (!p.ends_on || p.ends_on>=date))).map(m=>m.location_id));
    for (const id of targets) {
      const row = plan.byId.get(id);
      const occupied = row?.state==="conflict" || (row?.state==="scheduled" && row.vendorIds[0]!==vendor);
      const duplicate = Array.from(plan.byId.values()).some(r=>r.locationId!==id && r.vendorIds.includes(vendor));
      hints.set(id, occupied || duplicate ? "不可：別の予定あり" : sizes.assess(id,sizes.desired(vendor)));
    }
    return hints;
  },[vendor,sizes,data,date,plan]);
  function choose(id:string) {
    setChoice(id);
    setDraft(toDraft(id && id===edit?.current ? previous : unknownSize));
  }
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
    choose("");
    setForm(undefined);
    setReview(false);
    setNotice("");
    setError("");
    if (!id) picker.current?.focus();
  }

  async function save() {
    if (!edit || !canSave || !measurements || !place || lock.current || stale) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      // 版番号だけでは、休市・繰り返し・他区画の変更を検出できない。
      const fresh = await readPlan({ market: marketId });
      const target = fresh.places.find(p => p.id === selected);
      if (!target || placeName(target) !== placeName(place) || todayJstString() > date ||
          fresh.enabled !== data.enabled || fresh.market.is_public !== data.market.is_public ||
          JSON.stringify(planFor(fresh, date).edit(selected, choice)) !== JSON.stringify(edit)) {
        setStale(true);
        return;
      }
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({...edit.change, marketId, kind:"allocation",location:selected,version:measurements.version,enabled:data.enabled,...actual}),
      });
      if (response.status === 409) { setStale(true); return; }
      if (!response.ok || !(await response.json()).ok) throw new Error();
      select("", true);
      setNotice(placeName(place) + " の予定を保存しました");
      try { update(await readPlan({ market: marketId })); setMeasurements(undefined); setRefresh(r=>r+1); }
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
    if (form) { if (confirm("寸法の入力を破棄しますか？")) setForm(undefined); }
    else if (review) setReview(false);
    else if (selected) select("");
    else history.back();
  }
  return <FullscreenDialog title={`${marketName}の出店予定を編集`} onCancel={cancel}>
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2">
      <div><strong className="text-sm">{dayLabel} {marketName}</strong><p className="text-xs">点線は概略・実線は確定寸法</p></div>
      <AdminButton size="sm" disabled={busy} onClick={() => history.back()}>編集終了</AdminButton>
    </header>
    {failed && <p role="alert">寸法取得失敗・保存停止中<AdminButton onClick={()=>{setFailed(false);setRefresh(r=>r+1);}}>再取得</AdminButton></p>}
    {notice && <p role="status" className="px-3 py-1 text-sm">{notice}</p>}
    {stale && <p role="alert" className="px-3 text-sm">最新の予定を確認してください。再読み込みで選択は解除されます。<AdminButton onClick={() => location.reload()}>再読み込み</AdminButton></p>}
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <SchedulePointPicker plan={plan.byId} shapes={sizes?.shapes} candidates={candidates} selected={selected} onSelect={select}
          className="flex min-h-0 flex-1 overflow-hidden [&_button]:min-h-tap [&_button]:min-w-11" />
        <AdminSelect ref={picker} aria-label="区画を選ぶ" className="!absolute top-3 left-3 w-40 max-w-[55%]" value={selected}
          disabled={busy || stale} onChange={e => select(e.target.value)}>
          <option value="">区画を選ぶ</option>
          {data.places.map(p => <option key={p.id} value={p.id}>{placeName(p)} {candidates.get(p.id)}　{plan.describe(plan.byId.get(p.id)!)}</option>)}
        </AdminSelect>
      </div>
      {place && edit && <section aria-labelledby="slot" className="max-h-[56%] shrink-0 space-y-3 overflow-auto overscroll-contain border-t border-line bg-white p-4 md:max-h-full md:w-[22rem] md:border-l md:border-t-0">
        <div className="flex items-center justify-between">
          <h2 ref={heading} tabIndex={-1} id="slot" className="font-bold">{placeName(place)}</h2>
          <AdminButton size="sm" variant="ghost" disabled={busy} onClick={() => select("")}>閉じる</AdminButton>
        </div>
        <p className="text-sm">変更前　{edit.before}</p>
        <p className="text-xs">割当　{labelSize(previous)}{previous.width && !sizes?.shapes.has(selected) && "　位置の変更後は未確認"}<br/>区画　{labelSize(sizeOf(sizes?.sites.get(selected)))}</p>
        {form && sizes && measurements ? <MeasurementForm
          endpoint={endpoint}
          title={form==="site" ? placeName(place)+" の実測範囲（全開催）" : edit.action+` の希望（${marketName}・`+(form==="normal"?"通常":date)+"）"}
          previous={form==="site" ? sizes.sites.get(selected) : sizes.request(vendor!,form==="normal"?null:date)}
          payload={{marketId,version:measurements.version,...(form==="site" ? {kind:"site",location:selected,latitude:place.latitude??null,longitude:place.longitude??null} :
            {kind:"request",vendor,date:form==="normal"?null:date})}}
          cancel={cancel} pending={v=>{lock.current=v;setBusy(v);}}
          saved={()=>{setForm(undefined);setMeasurements(undefined);setRefresh(r=>r+1);setNotice("寸法を保存しました。予定は変わりません。");}} />
          : review ? <>
          <h3 className="font-bold">この変更を保存しますか？</h3>
          <p>{dayLabel} {marketName}のみ<br />{edit.action} → {edit.after}</p>
          <p>変更後の割当　{labelSize(actual)}</p>
          {vendor && <p>{fit}。{!actual.width && "寸法は未確定のまま予定を保存します。"}</p>}
          <p className="text-sm">他の日や区画の位置は変わりません。{scope}</p>
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-2">
            <AdminButton disabled={busy} onClick={cancel}>戻る</AdminButton>
            <AdminButton variant="primary" loading={busy} disabled={stale} onClick={save}>保存する</AdminButton>
          </div>
        </> : <>
          <AdminInput type="search" aria-label="登録店舗を検索" placeholder="登録店舗を検索" value={query} onChange={e => { setQuery(e.target.value); choose(""); }} />
          <div className="space-y-1">
            {edit.options.filter(o => o.label.includes(query.trim())).map(o => <AdminButton key={o.id} block
              disabled={o.id === edit.current && o.id==="closed"} aria-pressed={choice === o.id}
              className="!whitespace-normal aria-pressed:bg-nicchyo-soft-green"
              onClick={() => choose(choice === o.id ? "" : o.id)}>{choice === o.id && "✓ "}{o.label}</AdminButton>)}
          </div>
          {!edit.options.some(o => !["closed","clear"].includes(o.id)) &&
            <p className="text-sm">この日に有効な登録店舗がありません。</p>}
          {query.trim() && !edit.options.some(o => o.label.includes(query.trim())) && <p role="status">該当する登録店舗がありません。</p>}
          {edit.conflict && <p role="alert">他の区画や出店予定と重複します。先に出店予定管理で確認してください。</p>}
          {vendor && sizes && <div className="space-y-2 text-sm">
            <p>希望　{labelSize(wanted)}<br/>{fit}</p>
            <p className="text-xs">有効な登録先のみ　＋ 候補　× 不可　？ 要確認</p>
            <details><summary className="min-h-tap cursor-pointer">今回の割当寸法を指定（任意）</summary>
              <StallInputs value={draft} change={setDraft} />
              {wanted.width && <AdminButton onClick={()=>setDraft(toDraft(wanted))}>希望を転記</AdminButton>}
              <p>{result}。確定には実測と通行条件の確認が必要です。希望未満は指定できません。</p>
            </details>
          </div>}
          <AdminButton block variant="primary" disabled={!canSave || stale} onClick={() => setReview(true)}>変更を確認</AdminButton>
          {measurements && <details><summary className="min-h-tap cursor-pointer">区画・店舗の寸法を管理</summary>
            <AdminButton onClick={()=>setForm("site")}>区画の実測範囲</AdminButton>
            {vendor && <>
              <AdminButton onClick={()=>setForm("normal")}>通常の希望</AdminButton>
              <AdminButton onClick={()=>setForm("exception")}>今回の希望</AdminButton>
            </>}
          </details>}
          {!dirty && <a className={adminButtonClass({ variant: "ghost" })} href={`/admin/market-schedule?location=${encodeURIComponent(place.id)}`}>出店予定管理で登録・確認</a>}
        </>}
      </section>}
    </div>
  </FullscreenDialog>;
}
