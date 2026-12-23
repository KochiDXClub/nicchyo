"use client";

import { useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { MeasurementForm } from "@/components/admin/MeasurementForm";

const endpoint = "/api/vendor/stall-size";

export function StallRequest() {
  const [current,setCurrent] = useState<{width:number|null;depth:number|null;version:number}>();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function open() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(endpoint,{cache:"no-store"});
      if (!res.ok) throw new Error();
      setCurrent(await res.json());
    } catch { setMessage("取得できませんでした。もう一度お試しください。"); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    {current ? <MeasurementForm endpoint={endpoint} title="日曜市で通常必要な広さ（任意）"
      payload={{version:current.version}} previous={{width_mm:current.width,depth_mm:current.depth}}
      cancel={()=>{ if (confirm("入力を破棄しますか？")) setCurrent(undefined); }}
      pending={setBusy} saved={()=>{setCurrent(undefined);setMessage("希望を保存しました。出店予定は変わりません。");}} />
      : <AdminButton loading={busy} onClick={open}>日曜市の希望寸法を確認・変更</AdminButton>}
    {message && <p role="status">{message}</p>}
  </div>;
}
