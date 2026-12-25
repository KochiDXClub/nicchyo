import { AdminField, AdminInput } from "./AdminField";
import { toMm, validSize, labelSize, type Size } from "@/lib/market-schedule/stalls";

export type Draft = { frontage: string; depth: string };
export const toDraft = (size: Size): Draft => ({
  frontage:size.width ? String(size.width/1000) : "", depth:size.depth ? String(size.depth/1000) : "",
});
export const parseDraft = (d: Draft): Size => ({width:toMm(d.frontage),depth:toMm(d.depth)});

export function StallInputs({value,change}: {value:Draft; change:(d:Draft)=>void}) {
  const size = parseDraft(value);
  return <div className="space-y-2">
    <div className="grid grid-cols-2 gap-2">
      <AdminField label="間口（m）"><AdminInput inputMode="decimal" value={value.frontage} onChange={e=>change({...value,frontage:e.target.value})} /></AdminField>
      <AdminField label="奥行（m）"><AdminInput inputMode="decimal" value={value.depth} onChange={e=>change({...value,depth:e.target.value})} /></AdminField>
    </div>
    <p className="text-xs" role="status">{validSize(size) ? labelSize(size) : "両方を0.1〜30m、小数第3位までで入力してください。"}</p>
  </div>;
}
