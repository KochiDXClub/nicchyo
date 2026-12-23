"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AdminButton, AdminSelect, adminButtonClass } from "@/components/admin";
import { ConsolePageFrame } from "@/components/admin/ConsolePageFrame";
import { addDaysToDateString, nextSundayJstString } from "@/lib/time/jstDate";
import { sundaysBetween } from "@/lib/market-schedule/calendar";
import MapEditClientV3 from "../../map-edit/v3/MapEditClientV3";
import { SchedulePointPicker } from "../market-schedule/components/SchedulePointPicker";
import { readPlan, planFor, type Schedule } from "@/lib/market-schedule/dayPlan";
import { DayEditor } from "./DayEditor";

export const dynamic = "force-dynamic";

export default function AdminMapEditPage() {
  const params = useSearchParams();
  if (params.get("layout") === "1") return <MapEditClientV3 />;
  return <Overview />;
}

function Overview() {
  const [data, setData] = useState<Schedule>();
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const start = useRef<HTMLButtonElement>(null);
  const exit = useCallback(() => { setEditing(false); requestAnimationFrame(() => start.current?.focus()); }, []);
  const [date, setDate] = useState("");
  const next = nextSundayJstString();
  const dates = sundaysBetween(next, addDaysToDateString(next, 41));
  useEffect(() => {
    let active = true;
    void readPlan().then(result => {
      if (active) { setData(result); setDate(nextSundayJstString()); }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  const plan = useMemo(() => data && planFor(data, date), [data, date]);
  const closed = (day: string) => data?.marketDays?.some(d => d.market_date === day && ["closed", "cancelled"].includes(d.status));
  const scope = data?.enabled
    ? "公開地図は対象日になると掲載条件を満たす店舗の予定を反映します。"
    : "公開地図は旧配置を使用中です。予定を保存しても公開されません。";

  return <ConsolePageFrame title="マップ編集" eyebrow="日曜市" description="開催日ごとに、区画の出店予定を変更します。" width="wide">
    {error ? <p role="alert">公開設定・予定を確認できません。<AdminButton onClick={() => location.reload()}>再読み込み</AdminButton></p>
      : data && plan ? <section className="space-y-3">
        <p className="text-sm"><strong>公開対象　日曜市 {next} {closed(next) && "休市・中止"}</strong>　{scope}</p>
        <AdminSelect aria-label="編集する開催回" value={date} onChange={e => setDate(e.target.value)}>
          {dates.map(day => <option key={day} value={day}>日曜市　{day} {closed(day) && "休市・中止"}</option>)}
        </AdminSelect>
        <p className="text-sm">予定の概略位置（実寸ではありません）　■ 出店　□ 休み・未設定・競合</p>
        {editing ? <DayEditor {...{ data, date, plan, scope }} update={setData} exit={exit} />
          : <SchedulePointPicker plan={plan.byId} selected="" onSelect={() => {}} className="flex h-60 md:h-[32dvh] overflow-hidden rounded-btn" />}
        <AdminButton ref={start} block variant="primary" disabled={closed(date)} onClick={() => {
          window.history.pushState({ dayEditor: true }, "", location.href);
          setEditing(true);
        }}>{closed(date) ? "休市・中止のため編集できません" : "全画面で編集"}</AdminButton>
      </section> : <p role="status">出店予定を確認中…</p>}
    <div className="flex flex-wrap gap-3">
      <Link className={adminButtonClass()} href="/admin/market-schedule">店舗の登録・繰り返し・公開設定</Link>
      <Link className={adminButtonClass()} href="/admin/map-edit?layout=1">区画・道の編集と保存履歴（全開催共通）</Link>
    </div>
  </ConsolePageFrame>;
}
