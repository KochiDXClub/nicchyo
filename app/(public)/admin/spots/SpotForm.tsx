"use client";

/**
 * スポット（map_landmarks）1件の入力欄。イラスト管理画面（page.tsx）の追加と、一覧の行の編集で使う。
 * 入力値の形（FormState）と、API とのやり取りの形への変換もここに置く。
 */

import {
  AdminActions,
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminSelect,
  AdminTextarea,
} from "@/components/admin";
import { Languages } from "lucide-react";
import { SPOT_CATEGORIES, type AdminSpot, type SpotCategory } from "@/lib/spots/adminSpot";
import { SPOT_DESCRIPTION_MAX, SPOT_NAME_EN_MAX, SPOT_NAME_MAX } from "@/lib/spots/translate";

export const CATEGORY_LABEL: Record<SpotCategory, string> = {
  transit: "のりもの",
  landmark: "目印（建物など）",
  restroom: "お手洗い",
  rest: "休けい",
};

export type FormState = {
  key: string;
  name: string;
  name_en: string;
  description: string;
  description_en: string;
  category: SpotCategory;
  transit_mode: "" | "tram" | "jr";
  latitude: string;
  longitude: string;
  image_url: string;
  lines: string;
  tags: string;
  notes: string;
  external_url: string;
  photo_url: string;
  photo_credit: string;
  open_from: string;
  open_until: string;
  show_on_map: boolean;
  verified: boolean;
};

export const EMPTY_FORM: FormState = {
  key: "",
  name: "",
  name_en: "",
  description: "",
  description_en: "",
  category: "landmark",
  transit_mode: "",
  latitude: "33.5614",
  longitude: "133.5380",
  image_url: "/images/maps/elements/facilities/rest.svg",
  lines: "",
  tags: "",
  notes: "",
  external_url: "",
  photo_url: "",
  photo_credit: "",
  open_from: "",
  open_until: "",
  show_on_map: false,
  verified: false,
};

const splitList = (value: string) =>
  value
    .split(/[、,]/)
    .map((v) => v.trim())
    .filter(Boolean);

export function toForm(spot: AdminSpot): FormState {
  return {
    key: spot.key,
    name: spot.name,
    name_en: spot.name_en ?? "",
    description: spot.description,
    description_en: spot.description_en ?? "",
    category: spot.category,
    transit_mode: spot.transit_mode ?? "",
    latitude: String(spot.latitude),
    longitude: String(spot.longitude),
    image_url: spot.image_url,
    lines: spot.lines.join("、"),
    tags: spot.tags.join("、"),
    notes: spot.notes ?? "",
    external_url: spot.external_url ?? "",
    photo_url: spot.photo_url ?? "",
    photo_credit: spot.photo_credit ?? "",
    open_from: spot.open_from ?? "",
    open_until: spot.open_until ?? "",
    show_on_map: spot.show_on_map,
    verified: spot.verified,
  };
}

export function toPayload(form: FormState) {
  return {
    key: form.key.trim(),
    name: form.name,
    name_en: form.name_en.trim() || null,
    description: form.description,
    description_en: form.description_en.trim() || null,
    category: form.category,
    transit_mode: form.category === "transit" && form.transit_mode ? form.transit_mode : null,
    latitude: Number(form.latitude),
    longitude: Number(form.longitude),
    image_url: form.image_url,
    lines: splitList(form.lines),
    tags: splitList(form.tags),
    notes: form.notes.trim() || null,
    external_url: form.external_url.trim() || null,
    photo_url: form.photo_url.trim() || null,
    photo_credit: form.photo_credit.trim() || null,
    open_from: form.open_from.trim() || null,
    open_until: form.open_until.trim() || null,
    show_on_map: form.show_on_map,
    verified: form.verified,
  };
}

export function SpotForm({
  form,
  setForm,
  isNew,
  saving,
  translating,
  onTranslate,
  onSave,
  onCancel,
}: {
  form: FormState;
  setForm: (next: FormState) => void;
  isNew: boolean;
  saving: boolean;
  /** 翻訳中かどうか（このフォームが翻訳を走らせている間は、他の翻訳・保存を止める） */
  translating: boolean;
  /** 日本語の名前・説明から英語の案を作る（サーバーで AI を呼ぶ。保存はしない） */
  onTranslate: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const update = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    setForm({ ...form, [field]: value });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="キー" hint="英小文字・数字・ハイフン。作成後は変更できません">
          <AdminInput
            value={form.key}
            disabled={!isNew}
            onChange={(e) => update("key", e.target.value)}
            placeholder="restroom-otepia"
          />
        </AdminField>
        <AdminField label="名前">
          <AdminInput value={form.name} onChange={(e) => update("name", e.target.value)} maxLength={SPOT_NAME_MAX} />
        </AdminField>
        <AdminField label="種別">
          <AdminSelect value={form.category} onChange={(e) => update("category", e.target.value as SpotCategory)}>
            {SPOT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
        {form.category === "transit" && (
          <AdminField label="交通機関">
            <AdminSelect
              value={form.transit_mode}
              onChange={(e) => update("transit_mode", e.target.value as FormState["transit_mode"])}
            >
              <option value="">未設定</option>
              <option value="tram">路面電車</option>
              <option value="jr">JR</option>
            </AdminSelect>
          </AdminField>
        )}
        <AdminField label="緯度">
          <AdminInput value={form.latitude} onChange={(e) => update("latitude", e.target.value)} inputMode="decimal" />
        </AdminField>
        <AdminField label="経度">
          <AdminInput value={form.longitude} onChange={(e) => update("longitude", e.target.value)} inputMode="decimal" />
        </AdminField>
      </div>
      <AdminField label="説明" hint="カードの本文。施設は「会場から見た位置」を書く">
        <AdminTextarea
          rows={2}
          value={form.description}
          onChange={(e) => update("description", e.target.value)}
          maxLength={SPOT_DESCRIPTION_MAX}
        />
      </AdminField>
      <div className="space-y-4 rounded-btn p-4 ring-1 ring-inset ring-line">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-nicchyo-ink/80">英語版（英語の画面で使う）</p>
          <AdminButton
            size="sm"
            icon={<Languages className="h-4 w-4" aria-hidden="true" />}
            onClick={onTranslate}
            disabled={!form.name.trim() || translating || saving}
            loading={translating}
            loadingText="翻訳中..."
          >
            AIで英訳
          </AdminButton>
        </div>
        <AdminField label="English name（英語名）" hint="空のあいだは、英語の画面でも日本語名のまま出ます">
          <AdminInput
            value={form.name_en}
            onChange={(e) => update("name_en", e.target.value)}
            maxLength={SPOT_NAME_EN_MAX}
            aria-label="English name（英語名）"
          />
        </AdminField>
        <AdminField label="English description（英語の説明）" hint="空のあいだは、英語の画面でも日本語の説明のまま出ます">
          <AdminTextarea
            rows={2}
            value={form.description_en}
            onChange={(e) => update("description_en", e.target.value)}
            maxLength={SPOT_DESCRIPTION_MAX}
            aria-label="English description（英語の説明）"
          />
        </AdminField>
        <p className="text-xs text-nicchyo-ink/70">
          AIの案は入力欄に入るだけです。確認・手直ししてから「保存」を押してください。
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="アイコン画像URL" hint="/images/… または https://…">
          <AdminInput value={form.image_url} onChange={(e) => update("image_url", e.target.value)} />
        </AdminField>
        <AdminField label="外部リンク" hint="時刻表・公式サイトなど">
          <AdminInput
            value={form.external_url}
            onChange={(e) => update("external_url", e.target.value)}
            placeholder="https://"
          />
        </AdminField>
        <AdminField label="乗り入れ路線" hint="「、」区切り（のりもののみ）">
          <AdminInput value={form.lines} onChange={(e) => update("lines", e.target.value)} placeholder="伊野線、後免線" />
        </AdminField>
        <AdminField label="条件タグ" hint="「、」区切り。例: 屋根あり、多目的あり、ベンチあり">
          <AdminInput value={form.tags} onChange={(e) => update("tags", e.target.value)} />
        </AdminField>
        <AdminField label="写真URL" hint="https://… （Wikimedia Commons 等の再利用可能な画像）">
          <AdminInput value={form.photo_url} onChange={(e) => update("photo_url", e.target.value)} />
        </AdminField>
        <AdminField label="写真の出典" hint="ライセンス上必要な表記。例: 写真: 撮影者 / CC BY 2.0（Wikimedia Commons）">
          <AdminInput value={form.photo_credit} onChange={(e) => update("photo_credit", e.target.value)} />
        </AdminField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="利用できる時間（から）" hint="HH:MM。未設定なら終日">
          <AdminInput value={form.open_from} onChange={(e) => update("open_from", e.target.value)} placeholder="10:00" />
        </AdminField>
        <AdminField label="利用できる時間（まで）">
          <AdminInput value={form.open_until} onChange={(e) => update("open_until", e.target.value)} placeholder="18:00" />
        </AdminField>
      </div>
      <AdminField label="補足" hint="設備・混雑・注意など">
        <AdminTextarea rows={2} value={form.notes} onChange={(e) => update("notes", e.target.value)} maxLength={600} />
      </AdminField>
      <div className="flex flex-wrap gap-x-6">
        <AdminCheckbox
          label="マップに常時表示する（お手洗い・休けいは通常オフ）"
          checked={form.show_on_map}
          onChange={(e) => update("show_on_map", e.target.checked)}
        />
        <AdminCheckbox
          label="座標を実測・確認済み"
          checked={form.verified}
          onChange={(e) => update("verified", e.target.checked)}
        />
      </div>
      <AdminActions align="start">
        <AdminButton
          variant="primary"
          onClick={onSave}
          disabled={saving || !form.name.trim() || !form.key.trim()}
          loading={saving}
          loadingText="保存中..."
        >
          {isNew ? "作成" : "保存"}
        </AdminButton>
        <AdminButton onClick={onCancel}>キャンセル</AdminButton>
      </AdminActions>
    </div>
  );
}
