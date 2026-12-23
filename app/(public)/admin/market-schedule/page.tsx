"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Map as MapIcon, Plus } from "lucide-react";
import {
  AdminActions,
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSelect,
  adminButtonClass,
} from "@/components/admin";
import { Badge } from "@/components/ui";
import { MarketScope } from "@/components/admin/MarketScope";
import { useAuth } from "@/lib/auth/AuthContext";
import { ShopPreview } from "@/components/admin/ShopPreview";
import { SchedulePointPicker } from "./components/SchedulePointPicker";
import { Combobox } from "@/components/ui/combobox";
import { comparePlaceNumbers, formatMarketAddress } from "@/lib/market-schedule/address";
import { nextWeekdayJstString, todayJstString } from "@/lib/time/jstDate";
import { WEEKDAY_JA } from "@/lib/market/marketPick";
import { isHeld, occurrenceLabel, publicationText, upcomingOccurrences, weekdayOf } from "@/lib/market-schedule/occurrences";
import { readPlan, type Schedule } from "@/lib/market-schedule/dayPlan";
import { resolveSchedule } from "@/lib/market-schedule/resolve";
import type { ScheduleAdminData } from "@/lib/market-schedule/adminTypes";

function placeLabel(place: ScheduleAdminData["places"][number]) {
  const address = place.official_number == null ? `住所未設定（区画 ${place.marker_code ?? place.store_number}）` : `住所 ${formatMarketAddress({ main: place.official_number, branch: place.branch_number })}`;
  return [place.district, place.place_name, address].filter(Boolean).join(" / ");
}

function ScheduleOverrideField({ date, value, busy, children, onSave }: {
  date: string;
  value: string;
  busy: boolean;
  children: ReactNode;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <div className="space-y-2">
      <AdminField label={`${date} の出店変更`} hint="選んだだけでは保存されません。">
        <AdminSelect value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy}>
          <option value="rule">繰り返しに従う</option>
          <option value="closed">休み</option>
          {children}
        </AdminSelect>
      </AdminField>
      <AdminButton
        size="sm"
        disabled={busy || draft === value}
        aria-label={`${date} の出店変更を保存`}
        onClick={() => onSave(draft)}
      >
        この日の変更を保存
      </AdminButton>
    </div>
  );
}

export default function MarketSchedulePage() {
  const { permissions, isLoading } = useAuth();
  if (isLoading || !permissions.isAdmin) return null;
  return <AdminPage title="出店予定管理">
    <MarketScope>{(scope) => <ScheduleEditor {...scope} />}</MarketScope>
  </AdminPage>;
}

/** 1つの市の予定。市を替えると作り直される（MarketScope）。 */
function ScheduleEditor({ market, loaded, lock }: { market: string | null; loaded: (data: Schedule) => void; lock: (busy: boolean) => void }) {
  const [data, setData] = useState<Schedule | null>(null);
  const [rollout, setRollout] = useState<{ enabled: boolean; revision: number; conflicts: number } | null>(null);
  const [location, setLocation] = useState("");
  const [vendor, setVendor] = useState("");
  const [membership, setMembership] = useState("");
  const [viewStart, setViewStart] = useState(todayJstString);
  const [memberStart, setMemberStart] = useState(todayJstString);
  const [ruleStartInput, setRuleStart] = useState<string | null>(null);
  const [cadence, setCadence] = useState<"weekly" | "fortnightly" | "monthly">("weekly");
  const [weeks, setWeeks] = useState<number[]>([1, 3]);
  const [busy, setBusyState] = useState(false);
  const setBusy = (value: boolean) => { setBusyState(value); lock(value); };
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [endDates, setEndDates] = useState<Record<string, string>>({});
  const [previewVendor, setPreviewVendor] = useState<string | null>(null);

  const active = useRef(true);
  const report = useRef(loaded);
  const load = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("location");
    const requestedVendor = params.get("vendor");
    const next = await readPlan({ market, location: requested }).catch(() => { throw new Error("出店予定を取得できませんでした"); });
    if (!active.current) return;
    setData(next);
    report.current(next);
    const vendorPlace = next.memberships.find((item) => item.vendor_id === requestedVendor)?.location_id;
    setLocation((current) => current || (requested && next.places.some((place) => place.id === requested) ? requested : "") || vendorPlace || next.places[0]?.id || "");
    setVendor((current) => current || requestedVendor || "");
  }, [market]);
  useEffect(() => {
    active.current = true;
    void load().catch((e) => { if (active.current) setError(e instanceof Error ? e.message : "読み込めませんでした"); });
    return () => { active.current = false; };
  }, [load]);

  // 旧配置からの公開切り替えが残っている市だけ、切り替え設定を読む
  const awaitingRollout = !!data?.market.is_public && !data.enabled;
  useEffect(() => {
    if (!awaitingRollout) return;
    let current = true;
    void fetch("/api/admin/public-schedule", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("公開設定を取得できませんでした");
      const value = await response.json() as { enabled?: unknown; revision?: unknown; summary?: { conflicts?: unknown } };
      if (current) setRollout(typeof value.enabled === "boolean" && typeof value.revision === "number"
        ? { enabled: value.enabled, revision: value.revision, conflicts: typeof value.summary?.conflicts === "number" ? value.summary.conflicts : 0 }
        : null);
    }).catch(() => { if (current) setRollout(null); });
    return () => { current = false; };
  }, [awaitingRollout]);

  const weekday = data?.market.weekday ?? 0;
  const dayName = `${WEEKDAY_JA[weekday]}曜日`;
  const ruleStart = ruleStartInput ?? nextWeekdayJstString(weekday);
  const ruleStartValid = !!ruleStart && weekdayOf(ruleStart) === weekday;
  const locations = useMemo(() => [...(data?.places ?? [])].sort(comparePlaceNumbers), [data]);
  const vendorOptions = useMemo(() => [...(data?.vendors ?? [])].sort((a, b) => (a.shop_name ?? "").localeCompare(b.shop_name ?? "", "ja")).map((item) => ({ value: item.id, label: item.shop_name || "名称未設定" })), [data]);
  const locationMembers = useMemo(() => (data?.memberships ?? []).filter((item) => item.location_id === location), [data, location]);
  const vendorName = useCallback((id: string) => data?.vendors.find((item) => item.id === id)?.shop_name || "名称未設定", [data]);
  const placeIds = useMemo(() => new Set((data?.places ?? []).map((place) => place.id)), [data]);
  const days = useMemo(() => data && viewStart ? upcomingOccurrences(data, viewStart) : [], [data, viewStart]);
  const plan = useMemo(() => {
    if (!data) return [];
    return days.flatMap((day) => resolveSchedule(data, day.date).filter((item) => item.locationId === location).map((item) => ({ ...item, day })));
  }, [data, days, location]);
  const vendorPlan = useMemo(() => {
    if (!data || !vendor) return [];
    return days.map((day) => ({ date: day.date, label: occurrenceLabel(day), marketClosed: !isHeld(day), places: resolveSchedule(data, day.date).filter((item) => item.vendorIds.includes(vendor)) }));
  }, [data, days, vendor]);
  const legacyPlaces = useMemo(() => {
    if (!data || !vendor) return [];
    const latest = new Map<string, string>();
    for (const item of data.legacyAssignments ?? []) {
      if (item.vendor_id !== vendor || data.memberships.some((member) => member.vendor_id === vendor && member.location_id === item.location_id)) continue;
      if (!latest.has(item.location_id) || item.market_date > latest.get(item.location_id)!) latest.set(item.location_id, item.market_date);
    }
    const oldLocation = data.vendors.find((item) => item.id === vendor)?.market_place_id;
    if (oldLocation && !data.memberships.some((member) => member.vendor_id === vendor && member.location_id === oldLocation) && !latest.has(oldLocation)) latest.set(oldLocation, "");
    return [...latest.entries()];
  }, [data, vendor]);

  const selectLocation = useCallback((id: string) => { setLocation(id); setMembership(""); setPreviewVendor(null); }, []);

  async function mutate(body: Record<string, unknown>, allowConfirmation = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      const send = (payload: Record<string, unknown>) => fetch("/api/admin/market-schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, marketId: data?.market.id }) });
      let response = await send(body);
      let result = await response.json() as { error?: string; needsConfirmation?: boolean; count?: number };
      if (allowConfirmation && result.needsConfirmation) {
        if (!window.confirm(`${result.error}\n（ほかに ${result.count ?? 0} 店舗）`)) return;
        response = await send({ ...body, confirmed: true, seenCount: result.count });
        result = await response.json();
      }
      if (!response.ok) throw new Error(result.error ?? "保存できませんでした");
      await load();
      setNotice("保存しました。予定に競合がないか確認してください。");
    } catch (e) { setError(e instanceof Error ? e.message : "保存できませんでした"); }
    finally { setBusy(false); }
  }

  async function publishRollout() {
    if (!rollout || rollout.enabled) return;
    const message = "出店予定と店舗固有 ID を公開します。公開後は公開前の表示に戻せません。未確認の旧番号は自動で結び付きません。予定の競合は確認しましたか？";
    if (!window.confirm(message)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/public-schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true, revision: rollout.revision, confirmed: true }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "公開設定を保存できませんでした");
      setRollout(null);
      await load();
      setNotice("出店予定の公開を開始しました。");
    } catch (e) { setError(e instanceof Error ? e.message : "公開設定を保存できませんでした"); }
    finally { setBusy(false); }
  }

  const selectedPlace = locations.find((place) => place.id === location);
  return <>
    {data && <AdminNotice
      tone={data.enabled ? "warning" : "info"}
      action={rollout && !rollout.enabled ? <AdminButton variant="primary" disabled={busy || rollout.conflicts > 0} onClick={() => void publishRollout()}>出店予定を公開</AdminButton> : undefined}
    >
      {publicationText(data)}{data.enabled && " 変更前に競合と公開日を確認してください。"}
      {rollout && !rollout.enabled && rollout.conflicts > 0 && <span className="mt-1 block font-semibold">予定に競合があるため、先に解消してください。</span>}
    </AdminNotice>}
    {error && <AdminNotice tone="critical" announce="assertive">{error}</AdminNotice>}
    {notice && <AdminNotice tone="success" announce="polite">{notice}</AdminNotice>}
    {!data ? !error && <AdminLoadingState /> : data.places.length === 0 ? <AdminNotice tone="info" action={<a className={adminButtonClass({ size: "sm" })} href="/admin/map-edit?layout=1">区画・道を編集</a>}>{data.market.name}にはまだ区画がありません。区画・道の編集で、{data.market.name}に所属する道の上に区画を作ってください。</AdminNotice> : <>
      <AdminPanel as="section" title="出店場所">
        <div className="space-y-4">
          <Combobox label="場所を選ぶ" placeholder="場所名や住所で探す" emptyText="一致する場所がありません" options={locations.map((place) => ({ value: place.id, label: placeLabel(place) }))} value={location} onChange={selectLocation} />
          <div className="space-y-2">
            <p className="text-xs font-semibold text-nicchyo-ink/80">地図から選ぶ</p>
            <SchedulePointPicker only={placeIds} selected={location} onSelect={selectLocation} />
            <p className="text-sm text-nicchyo-ink/70">地図の区画を押すと場所を選べます。店舗情報の編集は現場登録、住所や地図上の位置はマップ編集で行います。</p>
            <a className={adminButtonClass({ size: "sm" })} href={`/admin/map-edit?market=${data.market.id}`}><MapIcon className="h-4 w-4" aria-hidden="true" />マップ編集を開く</a>
          </div>
        </div>
      </AdminPanel>
      <AdminPanel
        as="section"
        title="直近の予定"
        description={`${selectedPlace ? placeLabel(selectedPlace) : "場所を選択してください"} · 約１か月分`}
        actions={<AdminField label="表示開始日"><AdminInput type="date" value={viewStart} onChange={(event) => setViewStart(event.target.value)} /></AdminField>}
      >
        <p className="text-sm text-nicchyo-ink/70">特定の日だけ、出店する店舗や休みを変更できます。</p>
        <ul className="mt-2 divide-y divide-line" aria-label="直近の予定">
          {plan.map((item) => { const override = data.overrides.find((entry) => entry.location_id === location && entry.market_date === item.date); return <li key={item.date} className="grid items-center gap-2 py-3 sm:grid-cols-[130px_1fr_220px]">
            <strong className="text-sm text-nicchyo-ink">{occurrenceLabel(item.day)}</strong>
            <span className={item.state === "conflict" ? "text-sm font-bold text-status-warning-fg" : item.state === "scheduled" ? "text-sm font-bold text-nicchyo-ink" : "text-sm text-nicchyo-ink/70"}>{item.state === "conflict" ? "予定が競合しています" : item.state === "market_closed" ? `${data.market.name}は中止・休み` : item.state === "closed" ? "休み" : item.state === "unplanned" ? "未設定" : item.vendorIds.map(vendorName).join("、")} {item.source === "override" ? "（この日だけ）" : ""}</span>
            <ScheduleOverrideField
              key={`${location}:${item.date}:${override?.revision ?? "none"}`}
              date={item.date}
              busy={busy}
              value={override && !override.is_cleared ? override.membership_id ?? "closed" : "rule"}
              onSave={(value) => void mutate({
                action: "override", locationId: location, date: item.date,
                membershipId: value === "closed" || value === "rule" ? null : value,
                mode: value === "rule" ? "clear" : "set", expected: override?.revision ?? null,
              })}
            >
              {locationMembers.map((member) => <option key={member.id} value={member.id}>店舗{member.vendor_number}：{vendorName(member.vendor_id)}</option>)}
            </ScheduleOverrideField>
          </li>; })}
        </ul>
      </AdminPanel>
      <AdminPanel as="section" title="この場所に店舗を登録">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2"><Combobox label="店舗" placeholder="店舗名で探す" emptyText="一致する店舗がありません" options={vendorOptions} value={vendor} onChange={setVendor} />
            <AdminField label="登録開始日"><AdminInput type="date" value={memberStart} onChange={(e) => setMemberStart(e.target.value)} /></AdminField></div>
          <AdminActions align="start"><AdminButton icon={<Plus className="h-4 w-4" aria-hidden="true" />} disabled={busy || !location || !vendor || !memberStart} onClick={() => void mutate({ action: "addMembership", locationId: location, vendorId: vendor, start: memberStart, confirmed: false, seenCount: null }, true)}>場所に登録</AdminButton></AdminActions>
          {legacyPlaces.length > 0 && <AdminNotice tone="warning"><p>旧データに未移行の場所があります。日付や場所を確認してから登録してください。旧データだけで予定は自動作成しません。</p><ul className="mt-2 space-y-1">{legacyPlaces.map(([id, date]) => { const place = locations.find((item) => item.id === id); return <li key={id} className="flex flex-wrap items-center gap-2"><AdminButton size="sm" onClick={() => selectLocation(id)}>{place ? placeLabel(place) : "場所不明"}</AdminButton><span className="text-xs">{date ? `（記録日 ${date}）` : "（旧形式の登録）"}</span></li>; })}</ul></AdminNotice>}
          <ul className="divide-y divide-line text-sm text-nicchyo-ink" aria-label="この場所の店舗">{locationMembers.map((item) => { const open = data.periods.find((period) => period.membership_id === item.id && period.ends_on === null); return <li key={item.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center gap-3"><AdminButton size="sm" className="font-bold" onClick={() => setPreviewVendor(item.vendor_id)}>店舗{item.vendor_number}：{vendorName(item.vendor_id)}</AdminButton><span className="text-nicchyo-ink/70">{data.periods.filter((period) => period.membership_id === item.id).map((period) => `${period.starts_on}〜${period.ends_on ?? "継続中"}`).join("、") || "期間未設定"}</span><a className={adminButtonClass({ variant: "ghost", size: "sm" })} href={`/admin/field/${item.vendor_id}`}>店舗情報</a></div>
            {open && <div className="flex flex-wrap items-end gap-2"><AdminField label="終了日"><AdminInput type="date" aria-label={`${vendorName(item.vendor_id)}の登録終了日`} value={endDates[`member:${item.id}`] ?? ""} onChange={(event) => setEndDates((current) => ({ ...current, [`member:${item.id}`]: event.target.value }))} /></AdminField><AdminButton size="sm" variant="dangerSecondary" disabled={busy || !endDates[`member:${item.id}`]} onClick={() => { if (window.confirm("この日で場所への登録を終了しますか？ 過去の履歴と店舗番号は残ります。")) void mutate({ action: "endMembership", membershipId: item.id, end: endDates[`member:${item.id}`], expectedStart: open.starts_on }); }}>出店終了</AdminButton></div>}
          </li>; })}</ul>
          {previewVendor && <ShopPreview vendorId={previewVendor} position={locations.find((item) => item.id === location)?.store_number ?? 1} onClose={() => setPreviewVendor(null)} />}
        </div>
      </AdminPanel>
      <AdminPanel as="section" title="繰り返し予定">
        <div className="space-y-4">
          <AdminField label={`繰り返しの開始日（${dayName}）`} hint={`開始日は${dayName}を指定します。予定が重なる日は競合として表示し、自動では店舗を選びません。`}><AdminInput type="date" value={ruleStart} onChange={(e) => setRuleStart(e.target.value)} /></AdminField>
          <div className="grid gap-3 sm:grid-cols-2"><Combobox label="店舗" placeholder="店舗名で探す" emptyText="この場所に登録された店舗がありません" options={locationMembers.map((item) => ({ value: item.id, label: `店舗${item.vendor_number}：${vendorName(item.vendor_id)}` }))} value={membership} onChange={setMembership} />
          <AdminField label="繰り返し"><AdminSelect value={cadence} onChange={(e) => setCadence(e.target.value as typeof cadence)}><option value="weekly">毎週</option><option value="fortnightly">開始日から隔週</option><option value="monthly">第○{dayName}</option></AdminSelect></AdminField></div>
          {cadence === "monthly" && <fieldset><legend className="text-xs font-semibold text-nicchyo-ink/80">出店する週</legend><div className="flex flex-wrap gap-x-5">{[1,2,3,4,5].map((week) => <AdminCheckbox key={week} label={`第${week}`} checked={weeks.includes(week)} onChange={(e) => setWeeks((current) => e.target.checked ? [...current, week].sort() : current.filter((item) => item !== week))} />)}</div></fieldset>}
          {ruleStart && !ruleStartValid && <AdminNotice tone="warning" announce="polite">繰り返しの開始日には{dayName}を選んでください。</AdminNotice>}
          <AdminActions align="start"><AdminButton icon={<Plus className="h-4 w-4" aria-hidden="true" />} disabled={busy || !locationMembers.some((item) => item.id === membership) || !ruleStartValid || (cadence === "monthly" && !weeks.length)} onClick={() => void mutate({ action: "addRule", membershipId: membership, cadence, start: ruleStart, end: null, anchor: cadence === "fortnightly" ? ruleStart : null, weeks: cadence === "monthly" ? weeks : null })}>繰り返しを追加</AdminButton></AdminActions>
          <ul className="divide-y divide-line text-sm text-nicchyo-ink" aria-label="この場所の繰り返し予定">{data.rules.filter((rule) => locationMembers.some((item) => item.id === rule.membership_id)).map((rule) => { const item = locationMembers.find((entry) => entry.id === rule.membership_id); return <li key={rule.id} className="space-y-2 py-3">
            <p className="flex flex-wrap items-center gap-2">{item ? vendorName(item.vendor_id) : "店舗不明"}：{rule.cadence === "weekly" ? "毎週" : rule.cadence === "fortnightly" ? "隔週" : `第${rule.month_weeks?.join("・")}${dayName}`}（{rule.starts_on}〜{rule.ends_on ?? "終了日なし"}）{rule.voided_at ? <Badge variant="neutral">取消済み</Badge> : null}</p>
            {!rule.voided_at && <div className="flex flex-wrap items-end gap-2">{rule.ends_on === null && <><AdminField label="最後の出店日"><AdminInput type="date" aria-label={`${item ? vendorName(item.vendor_id) : "店舗"}の最後の出店日`} value={endDates[`rule:${rule.id}`] ?? ""} onChange={(event) => setEndDates((current) => ({ ...current, [`rule:${rule.id}`]: event.target.value }))} /></AdminField><AdminButton size="sm" disabled={busy || !endDates[`rule:${rule.id}`]} onClick={() => void mutate({ action: "endRule", ruleId: rule.id, end: endDates[`rule:${rule.id}`], expectedEnd: null })}>終了日を設定</AdminButton></>}<AdminButton size="sm" variant="dangerSecondary" disabled={busy} onClick={() => { if (window.confirm("この繰り返しを誤登録として取り消します。過去も含め予定から除外されます。続けますか？")) void mutate({ action: "voidRule", ruleId: rule.id, expectedEnd: rule.ends_on }); }}>誤登録を取り消す</AdminButton></div>}
          </li>; })}</ul>
        </div>
      </AdminPanel>

      {vendor && <AdminPanel as="section" title={`${vendorName(vendor)}の出店先`} description={`${data.market.name}の予定を店舗を基準に並べ、同じ日付の全場所を確認できます。場所名を押すと、その場所の予定を編集できます。`}>
        <ul className="divide-y divide-line" aria-label={`${vendorName(vendor)}の出店先`}>{vendorPlan.map((day) => <li key={day.date} className="flex flex-wrap items-center gap-2 py-2 text-sm text-nicchyo-ink"><strong>{day.label}</strong>{day.places.length ? day.places.map((item) => {
          const place = locations.find((entry) => entry.id === item.locationId);
          return <AdminButton size="sm" key={item.locationId} onClick={() => selectLocation(item.locationId)}>{place ? placeLabel(place) : "場所不明"}{item.state === "conflict" ? "（競合）" : ""}</AdminButton>;
        }) : <span className="text-nicchyo-ink/70">{day.marketClosed ? `${data.market.name}は中止・休み` : "予定なし・未設定"}</span>}</li>)}</ul>
      </AdminPanel>}
    </>}
  </>;
}
