import { useRef, useState } from "react";
import { AdminButton, AdminField, AdminInput, AdminSelect } from "@/components/admin";
import { StallInputs, parseDraft, toDraft } from "./StallInputs";
import { sizeOf, labelSize, validSize, type RecordSize } from "@/lib/market-schedule/stalls";

export function MeasurementForm({title, endpoint, previous, payload, cancel, saved, pending}:{
  title:string; endpoint:string; previous?:Pick<RecordSize,"width_mm"|"depth_mm"> & Partial<Pick<RecordSize,"bearing"|"clearance">>; payload:Record<string,unknown>; cancel:()=>void;
  saved:()=>void; pending:(value:boolean)=>void;
}) {
  const site = payload.kind === "site";
  const [draft,setDraft] = useState(toDraft(sizeOf(previous)));
  const [bearing,setBearing] = useState(previous?.bearing?.toString() ?? "");
  const [clearance,setClearance] = useState<string>(previous?.clearance ?? "unknown");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const size = parseDraft(draft);
  const invalid = !validSize(size) || (site && ((bearing !== "" && (!/^\d{1,3}$/.test(bearing) || Number(bearing)>179))
    || (clearance === "verified" && (!size.width || bearing === "" || payload.latitude == null || payload.longitude == null))));
  async function save() {
    const status = site ? `\n方位 ${bearing || "未確認"}・${clearance==="verified"?"現地確認済み":clearance==="blocked"?"使用不可":"要確認"}` : "";
    if (lock.current || invalid || !confirm(`${title}\n${labelSize(sizeOf(previous))} → ${labelSize(size)}${status}\n出店予定や確定済み寸法は変更しません。保存しますか？`)) return;
    lock.current = true;
    setBusy(true);
    pending(true);
    try {
      const res = await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...payload,...size,...(site ? {bearing:bearing===""?null:Number(bearing),clearance} : {})})});
      if (!res.ok || !(await res.json()).ok) {
        setError(res.status===409?"更新があります。再読み込みして確認してください。":"保存できませんでした。");
        return;
      }
      saved();
    } catch { setError("保存を確認できません。通信状況を確認してください。"); }
    finally { lock.current=false; setBusy(false); pending(false); }
  }
  return <div className="space-y-3 text-sm">
    <strong>{title}</strong>
    <p>{site ? "地図の点が実測範囲の中心であることを確認してください。道路・出入口・隣接・通行帯を除いた有効寸法です。" : "希望寸法です。占用許可ではありません。"}</p>
    <StallInputs value={draft} change={setDraft}/>
    {site && <>
      <AdminField label="間口の向き（北から時計回り 0〜179°）"><AdminInput inputMode="numeric" value={bearing} onChange={e=>setBearing(e.target.value)} /></AdminField>
      <AdminSelect aria-label="通行・隣接条件" value={clearance} onChange={e=>setClearance(e.target.value)}>
        <option value="unknown">要確認</option><option value="blocked">使用不可</option><option value="verified">中心・寸法・通行条件を確認済み</option>
      </AdminSelect>
    </>}
    <p>両方空欄で未設定に戻します。</p>
    {error && <p role="alert">{error}</p>}
    <AdminButton disabled={busy} onClick={cancel}>戻る</AdminButton>
    <AdminButton variant="primary" loading={busy} disabled={invalid} onClick={save}>寸法を保存</AdminButton>
  </div>;
}
