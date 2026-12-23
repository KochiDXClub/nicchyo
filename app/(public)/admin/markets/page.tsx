"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  AdminSelect,
  adminInputClass,
} from "@/components/admin";
import { DEFAULT_MARKET_MARKER_COLOR, resolveMarkerColor } from "@/lib/market/markerColor";
import { Badge } from "@/components/ui";
import MarketAreasEditor from "./components/MarketAreasEditor";

type Market = {
  id: string;
  slug: string;
  name: string;
  weekday: number;
  is_public: boolean;
  marker_color?: string;
};

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const EMPTY_FORM = { name: "", slug: "", weekday: 0, isPublic: false, markerColor: DEFAULT_MARKET_MARKER_COLOR };

/** 市の一覧・登録・編集（コードを変えずに市を増やすための管理画面） */
export default function AdminMarketsPage() {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** 丁目を編集する市（未選択なら丁目の欄は出さない） */
  const [areaMarketId, setAreaMarketId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/markets", { cache: "no-store" });
    const body = (await response.json().catch(() => ({}))) as { markets?: Market[]; error?: string };
    if (!response.ok) {
      setError(body.error ?? "市の一覧を読み込めません");
      return;
    }
    setMarkets(body.markets ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (market: Market) => {
    setEditingId(market.id);
    setForm({ name: market.name, slug: market.slug, weekday: market.weekday, isPublic: market.is_public, markerColor: resolveMarkerColor(market.marker_color) });
    setNotice("");
    setError("");
  };

  const reset = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/markets", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingId ? { id: editingId, ...form } : form),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "保存に失敗しました");
        return;
      }
      setNotice(editingId ? "市を更新しました" : "市を登録しました");
      reset();
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminPage
      title="市の管理"
      width="form"
      description="市の名前・公開URL・開催曜日・マーカーの色・公開の有無を登録・編集します"
    >
      {(error || notice) && (
        <div className="space-y-3">
          {error && (
            <AdminNotice tone="critical" announce="assertive">
              {error}
            </AdminNotice>
          )}
          {notice && (
            <AdminNotice tone="success" announce="polite">
              {notice}
            </AdminNotice>
          )}
        </div>
      )}

      <AdminSection title="登録されている市">
        <AdminPanel padding="none">
          <ul className="divide-y divide-line" aria-label="登録されている市">
            {markets.map((market) => (
              <li key={market.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-bold text-nicchyo-ink">
                    <span aria-hidden className="inline-block h-4 w-4 shrink-0 rounded-chip ring-1 ring-nicchyo-ink/15" style={{ backgroundColor: resolveMarkerColor(market.marker_color) }} />
                    {market.name}
                  </p>
                  <p className="text-xs text-nicchyo-ink/70">
                    /{market.slug} ・ 毎週{WEEKDAYS[market.weekday]}曜
                  </p>
                  <Badge variant={market.is_public ? "good" : "neutral"} className="mt-1">{market.is_public ? "公開中" : "非公開"}</Badge>
                </div>
                <AdminButton size="sm" onClick={() => startEdit(market)}>
                  編集
                </AdminButton>
              </li>
            ))}
          </ul>
        </AdminPanel>
      </AdminSection>

      <AdminPanel
        as="section"
        title={editingId ? "市を編集" : "市を登録"}
        footer={
          <>
            {editingId && <AdminButton onClick={reset}>編集をやめる</AdminButton>}
            <AdminButton variant="primary" disabled={busy} onClick={() => void submit()}>
              {editingId ? "更新する" : "登録する"}
            </AdminButton>
          </>
        }
      >
        <div className="space-y-4">
          <AdminField label="市の名前（例: 火曜市）">
            <AdminInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={40} />
          </AdminField>
          <AdminField label="公開URLの名前（英小文字。例: kayo）">
            <AdminInput value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} maxLength={32} />
          </AdminField>
          <AdminField label="開催曜日">
            <AdminSelect value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>
              {WEEKDAYS.map((label, index) => (
                <option key={label} value={index}>{label}曜</option>
              ))}
            </AdminSelect>
          </AdminField>
          <AdminField
            label="地図のマーカーの色"
            hint={
              <>
                <span className="block">{form.markerColor}（マップ編集で、この市の出店位置がこの色で表示されます）</span>
                <span className="mt-1 block">
                  {form.slug === "nichiyo"
                    ? "日曜市は従来の色で表示するため、変更できません。"
                    : "赤系（空き区画）と、青（保存していない変更の印）は見分けにくくなるため避けてください。"}
                </span>
              </>
            }
          >
            <input
              type="color"
              aria-label="地図のマーカーの色"
              disabled={form.slug === "nichiyo"}
              className={adminInputClass("w-16 cursor-pointer px-1 py-1 disabled:cursor-not-allowed disabled:opacity-50")}
              value={form.markerColor}
              onChange={(e) => setForm({ ...form, markerColor: e.target.value.toUpperCase() })}
            />
          </AdminField>
          <AdminCheckbox
            label="一般の利用者に公開する"
            checked={form.isPublic}
            onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
          />
        </div>
      </AdminPanel>

      <AdminPanel
        as="section"
        title="丁目（区画のエリア）"
        description="市ごとの丁目を登録します。マップ編集で区画の丁目を選ぶときの選択肢になります。"
      >
        <div className="space-y-4">
          <AdminField label="丁目を編集する市">
            <AdminSelect value={areaMarketId} onChange={(e) => setAreaMarketId(e.target.value)}>
              <option value="">選んでください</option>
              {markets.map((market) => (
                <option key={market.id} value={market.id}>{market.name}</option>
              ))}
            </AdminSelect>
          </AdminField>
          {areaMarketId && (
            <MarketAreasEditor
              marketId={areaMarketId}
              marketName={markets.find((market) => market.id === areaMarketId)?.name ?? ""}
            />
          )}
        </div>
      </AdminPanel>
    </AdminPage>
  );
}
