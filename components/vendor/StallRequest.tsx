"use client";

import { useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminSelect } from "@/components/admin/AdminField";
import { MeasurementForm } from "@/components/admin/MeasurementForm";

const endpoint = "/api/vendor/stall-size";

export function StallRequest() {
  const [markets,setMarkets] = useState<{id:string;name:string;width:number|null;depth:number|null;version:number}[]>();
  const [selected,setSelected] = useState("");
  const current = markets?.find(market=>market.id===selected);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function open() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(endpoint,{cache:"no-store"});
      if (!res.ok) throw new Error();
      const list = (await res.json()).markets as NonNullable<typeof markets>;
      if (list.length===0) throw new Error();
      setMarkets(list);
      setSelected(list[0].id);
    } catch { setMessage("取得できませんでした。もう一度お試しください。"); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    {markets && markets.length>1 && <AdminSelect aria-label="希望寸法の市" value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>
      {markets.map(market=><option key={market.id} value={market.id}>{market.name}</option>)}
    </AdminSelect>}
    {current ? <MeasurementForm key={current.id} endpoint={endpoint} title={`${current.name}で通常必要な広さ（任意）`}
      payload={{marketId:current.id,version:current.version}} previous={{width_mm:current.width,depth_mm:current.depth}}
      cancel={()=>{ if (confirm("入力を破棄しますか？")) setMarkets(undefined); }}
      pending={setBusy} saved={()=>{setMarkets(undefined);setMessage(current.name+"の希望を保存しました。出店予定は変わりません。");}} />
      : <AdminButton loading={busy} onClick={open}>市ごとの希望寸法を確認・変更</AdminButton>}
    {message && <p role="status">{message}</p>}
  </div>;
}
