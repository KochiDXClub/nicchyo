"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { MapPinPlus, Plus, UserRound } from "lucide-react";
import {
  AdminActions,
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminNotice,
  AdminPanel,
  AdminSection,
  AdminSelect,
  EmptyState,
} from "@/components/admin";
import { ILLUSTRATION_WEEKDAYS, isIllustrationImageUrl, type PeopleIllustration } from "@/lib/map/illustrations/people";
import type { FieldLocation } from "../field/components/LocationPicker";

const LocationPicker = dynamic(() => import("../field/components/LocationPicker").then((module) => module.LocationPicker), {
  ssr: false,
});
const NO_LOCATIONS: FieldLocation[] = [];
const API = "/api/admin/illustrations/people";
type Market = { id: string; name: string; weekday: number; is_public: boolean };
type List = { people: PeopleIllustration[]; markets: Market[] };
type Editor = Omit<PeopleIllustration, "latitude" | "longitude" | "width_px"> & {
  latitude: string; longitude: string; width_px: string;
};

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "処理に失敗しました");
  return data as T;
}

export default function PeopleIllustrationsPanel() {
  const [list, setList] = useState<List | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void request<List>(API, { signal: controller.signal }).then(setList).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "取得に失敗しました");
    });
    return () => controller.abort();
  }, []);

  const latitude = Number(editor?.latitude);
  const longitude = Number(editor?.longitude);
  const location = useMemo(() => latitude >= 33.4 && latitude <= 33.7 && longitude >= 133.4 && longitude <= 133.7
    ? { lat: latitude, lng: longitude }
    : null, [latitude, longitude]);
  const marketById = new Map(list?.markets.map((market) => [market.id, market]));

  function update<K extends keyof Editor>(key: K, value: Editor[K]) {
    setEditor((current) => current ? { ...current, [key]: value } : current);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !location || editor.weekdays.length === 0 || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { illustration } = await request<{ illustration: PeopleIllustration }>(API, {
        method: editor.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editor, latitude, longitude, width_px: Number(editor.width_px) }),
      });
      setList((current) => current && ({
        ...current,
        people: [...current.people.filter(({ id }) => id !== illustration.id), illustration]
          .sort((a, b) => a.name.localeCompare(b.name, "ja") || a.id.localeCompare(b.id)),
      }));
      setEditor(null);
      setNotice("イラストを保存しました");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  function startEditor(person: PeopleIllustration, copyToNewLocation = false) {
    setError("");
    setNotice("");
    setEditor({
      ...person,
      id: copyToNewLocation ? "" : person.id,
      latitude: copyToNewLocation ? "" : String(person.latitude),
      longitude: copyToNewLocation ? "" : String(person.longitude),
      width_px: String(person.width_px),
    });
  }

  async function remove(person: PeopleIllustration) {
    if (busy || !window.confirm(`「${person.name}」を削除しますか？`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`${API}?id=${encodeURIComponent(person.id)}`, { method: "DELETE" });
      setList((current) => current && ({ ...current, people: current.people.filter(({ id }) => id !== person.id) }));
      if (editor?.id === person.id) setEditor(null);
      setNotice("イラストを削除しました");
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminSection
      title="人のイラスト"
      description="配置ごとに場所と表示曜日を設定します。"
      actions={
        <AdminButton
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          disabled={busy || !list?.markets.length}
          onClick={() => {
            setError("");
            setNotice("");
            const market = list?.markets[0];
            if (!market) return;
            setEditor({
              id: "", name: "", market_id: market.id, image_url: "",
              latitude: "", longitude: "", width_px: "92", enabled: true, weekdays: [market.weekday],
            });
          }}
        >
          人を追加
        </AdminButton>
      }
    >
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
      {editor && (
        <AdminPanel title={editor.id ? "人のイラストを編集" : "人のイラストを追加"}>
          <form onSubmit={(event) => void save(event)} className="space-y-4">
            <fieldset disabled={busy} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <AdminField label="管理用の名前" required>
                  <AdminInput maxLength={80} value={editor.name} onChange={(event) => update("name", event.target.value)} />
                </AdminField>
                <AdminField label="表示する市" required>
                  <AdminSelect value={editor.market_id} onChange={(event) => update("market_id", event.target.value)}>
                    {list?.markets.map((market) => (
                      <option key={market.id} value={market.id}>{market.name}（{ILLUSTRATION_WEEKDAYS[market.weekday]}曜{market.is_public ? "" : "・非公開"}）</option>
                    ))}
                  </AdminSelect>
                </AdminField>
                <AdminField label="透過画像のURL" required>
                  <AdminInput maxLength={500} value={editor.image_url} onChange={(event) => update("image_url", event.target.value)} />
                </AdminField>
                <AdminField label="幅（px）" required>
                  <AdminInput type="number" min={16} max={200} step={1} value={editor.width_px} onChange={(event) => update("width_px", event.target.value)} />
                </AdminField>
              </div>
              {isIllustrationImageUrl(editor.image_url) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img alt="イラストのプレビュー" src={editor.image_url} referrerPolicy="no-referrer" className="h-20 w-24 object-contain" />
              )}
              <fieldset className="space-y-3 rounded-btn border border-line p-4">
                <legend className="px-1 text-sm font-semibold text-nicchyo-ink">配置場所と表示曜日</legend>
                <p className="text-sm text-nicchyo-ink/70">地図をタップするか、ピンをドラッグして位置を決めます。</p>
                <LocationPicker key={editor.id} locations={NO_LOCATIONS} value={location} onChange={({ lat, lng }) => {
                  setEditor((current) => current ? { ...current, latitude: lat.toFixed(6), longitude: lng.toFixed(6) } : current);
                }} />
                <div className="grid grid-cols-2 gap-4">
                  <AdminField label="緯度" required>
                    <AdminInput type="number" min={33.4} max={33.7} step="any" value={editor.latitude} onChange={(event) => update("latitude", event.target.value)} />
                  </AdminField>
                  <AdminField label="経度" required>
                    <AdminInput type="number" min={133.4} max={133.7} step="any" value={editor.longitude} onChange={(event) => update("longitude", event.target.value)} />
                  </AdminField>
                </div>
                <fieldset className="space-y-1">
                  <legend className="text-xs font-semibold text-nicchyo-ink/80">表示する曜日</legend>
                  <div className="flex flex-wrap gap-2">
                    {ILLUSTRATION_WEEKDAYS.map((label, day) => (
                      <AdminCheckbox
                        key={label}
                        label={`${label}曜`}
                        className="rounded-btn px-3 ring-1 ring-inset ring-line"
                        checked={editor.weekdays.includes(day)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setEditor((current) => current && ({
                            ...current,
                            weekdays: checked ? [...current.weekdays, day] : current.weekdays.filter((value) => value !== day),
                          }));
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-nicchyo-ink/70">複数選択できます。日本時間の曜日で表示し、中止・休市の日は隠します。</p>
                </fieldset>
              </fieldset>
              <AdminCheckbox
                label="地図に表示する"
                checked={editor.enabled}
                onChange={(event) => update("enabled", event.target.checked)}
              />
            </fieldset>
            <AdminActions align="start">
              <AdminButton type="submit" variant="primary" disabled={busy || !location || editor.weekdays.length === 0}>保存</AdminButton>
              <AdminButton disabled={busy} onClick={() => setEditor(null)}>キャンセル</AdminButton>
            </AdminActions>
          </form>
        </AdminPanel>
      )}
      {!list && !error && (
        <AdminPanel>
          <AdminLoadingState />
        </AdminPanel>
      )}
      {list?.people.length === 0 && (
        <AdminPanel>
          <EmptyState icon={UserRound} title="人のイラストはまだありません。" />
        </AdminPanel>
      )}
      {list?.people && list.people.length > 0 && (
        <AdminPanel padding="none">
          <ul className="divide-y divide-line" aria-label="人のイラストの一覧">
            {list.people.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" src={person.image_url} referrerPolicy="no-referrer" className="h-12 w-12 object-contain" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-nicchyo-ink">{person.name}</p>
                  <p className="text-xs text-nicchyo-ink/70">
                    {marketById.get(person.market_id)?.name} ・ {person.weekdays.map((day) => `${ILLUSTRATION_WEEKDAYS[day]}曜`).join("・")}
                    {!person.enabled && " ・ 非表示"}
                  </p>
                  <p className="text-xs tabular-nums text-nicchyo-ink/70">
                    {person.latitude.toFixed(5)}, {person.longitude.toFixed(5)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <AdminButton size="sm" disabled={busy} onClick={() => startEditor(person)}>編集</AdminButton>
                  <AdminButton
                    size="sm"
                    variant="ghost"
                    icon={<MapPinPlus className="h-4 w-4" aria-hidden="true" />}
                    disabled={busy}
                    onClick={() => startEditor(person, true)}
                  >
                    別の場所に配置
                  </AdminButton>
                  <AdminButton size="sm" variant="dangerSecondary" disabled={busy} onClick={() => void remove(person)}>削除</AdminButton>
                </div>
              </li>
            ))}
          </ul>
        </AdminPanel>
      )}
    </AdminSection>
  );
}
