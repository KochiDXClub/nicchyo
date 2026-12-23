"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AdminButton, AdminNotice, AdminSelect, adminButtonClass } from "@/components/admin";
import { ConsolePageFrame } from "@/components/admin/ConsolePageFrame";
import { MarketScope } from "@/components/admin/MarketScope";
import { isHeld, nextPublicDate, occurrenceLabel, publicationText, upcomingOccurrences } from "@/lib/market-schedule/occurrences";
import MapEditClientV3 from "../../map-edit/v3/MapEditClientV3";
import { SchedulePointPicker } from "../market-schedule/components/SchedulePointPicker";
import { readPlan, planFor, type Schedule } from "@/lib/market-schedule/dayPlan";
import { DayEditor } from "./DayEditor";

export const dynamic = "force-dynamic";

const LAYOUT_EDITOR = "/admin/map-edit?layout=1";

export default function AdminMapEditPage() {
  const params = useSearchParams();
  if (params.get("layout") === "1") return <MapEditClientV3 />;
  return <ConsolePageFrame title="マップ編集" eyebrow="開催日ごとの編集" description="市と開催日を選び、区画の出店予定を変更します。" width="wide">
    <MarketScope>{scope => <Overview {...scope} />}</MarketScope>
  </ConsolePageFrame>;
}

function Overview({ market, loaded }: { market: string | null; loaded: (data: Schedule) => void }) {
  const [data, setData] = useState<Schedule>();
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const start = useRef<HTMLButtonElement>(null);
  const exit = useCallback(() => { setEditing(false); requestAnimationFrame(() => start.current?.focus()); }, []);
  const [date, setDate] = useState("");
  const report = useRef(loaded);
  useEffect(() => {
    let active = true;
    void readPlan({ market }).then(result => {
      if (!active) return;
      setData(result);
      setDate(upcomingOccurrences(result)[0].date);
      report.current(result);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [market]);
  const plan = useMemo(() => data && planFor(data, date), [data, date]);
  const days = data ? upcomingOccurrences(data) : [];
  const day = days.find(item => item.date === date);
  const target = data && nextPublicDate(data.market);
  const targetDay = days.find(item => item.date === target);
  const empty = data?.places.length === 0;
  const held = !!day && isHeld(day);

  return <>
    {error ? <AdminNotice tone="critical" announce="assertive" action={<AdminButton onClick={() => location.reload()}>再読み込み</AdminButton>}>公開設定・予定を確認できません。</AdminNotice>
      : data && plan && day ? <section className="space-y-3" aria-label={`${data.market.name}の開催日ごとの編集`}>
        <p className="text-sm"><strong>{data.market.is_public ? "公開対象" : "次回の開催"}　{data.market.name} {targetDay && occurrenceLabel(targetDay)}</strong>　{publicationText(data, date)}</p>
        <AdminSelect aria-label="編集する開催回" value={date} onChange={e => setDate(e.target.value)}>
          {days.map(item => <option key={item.date} value={item.date}>{data.market.name}　{occurrenceLabel(item)}</option>)}
        </AdminSelect>
        {empty ? <AdminNotice tone="info">{data.market.name}にはまだ区画がありません。区画・道の編集で、{data.market.name}に所属する道の上に区画を作ってください。</AdminNotice> : <>
          <p className="text-sm">予定の概略位置（実寸ではありません）　■ 出店　□ 休み・未設定・競合</p>
          {editing ? <DayEditor {...{ data, date, plan }} dayLabel={occurrenceLabel(day)} scope={publicationText(data, date)} update={setData} exit={exit} />
            : <SchedulePointPicker plan={plan.byId} selected="" onSelect={() => {}} className="flex h-60 md:h-[32dvh] overflow-hidden rounded-btn" />}
          <AdminButton ref={start} block variant="primary" disabled={!held} onClick={() => {
            window.history.pushState({ dayEditor: true }, "", location.href);
            setEditing(true);
          }}>{held ? "全画面で編集" : "休市・中止のため編集できません"}</AdminButton>
        </>}
      </section> : <p role="status">出店予定を確認中…</p>}
    <div className="flex flex-wrap gap-3">
      <Link className={adminButtonClass()} href={`/admin/market-schedule${data ? `?market=${data.market.id}` : ""}`}>店舗の登録・繰り返し・公開設定</Link>
      <Link className={adminButtonClass()} href={LAYOUT_EDITOR}>区画・道の編集と保存履歴（全開催共通）</Link>
    </div>
  </>;
}
