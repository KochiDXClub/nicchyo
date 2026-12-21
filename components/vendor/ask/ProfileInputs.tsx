"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, PanoramaThumbPicker, ShopImageKindField } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { STYLE_PRESETS, WEEKDAY_OPTIONS } from "@/lib/vendor/storeOptions";
import { SEASON_OPTIONS, type SeasonKey } from "@/lib/vendor/askQuestions";
import { AskForm, DraftAddRow, RemovableChip, choiceClass, fieldClass, type InputProps } from "./askFormParts";
import PhotoPickerField from "./PhotoPickerField";
import ProductPhotoButton from "./ProductPhotoButton";
import { usePhotoPicker } from "./usePhotoPicker";
import { useShopImageKind } from "@/lib/image/useShopImageKind";
import { isSupabaseStoreMainImage } from "@/lib/shopImages";

// 店舗情報の基本項目（編集画面の質問）の入力欄。トップの質問の入力欄は AskInputs にある。

export function LineTextInput({ snapshot, saving, onSubmit, onSkip, question }: InputProps) {
  const [text, setText] = useState(snapshot.shopName ?? "");
  return (
    <AskForm
      canSubmit={text.trim() !== ""}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => onSubmit({ id: "shop-name", text: text.trim() })}
    >
      <input
        type="text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={question.placeholder}
        aria-label="お店の名前"
        maxLength={40}
        className={fieldClass}
      />
    </AskForm>
  );
}

export function PhotoInput({ snapshot, saving, onSubmit, onSkip }: InputProps) {
  const picker = usePhotoPicker(snapshot.shopImageUrl);
  const { file } = picker;
  const imageKind = useShopImageKind(file);
  // 全周写真のサムネイルにする位置。新しい写真の登録と、登録済みの写真の切り直しで使う
  const [thumbCenter, setThumbCenter] = useState(0.5);
  const [recropping, setRecropping] = useState(false);
  // 切り直しは Supabase Storage の写真だけ（R2 の写真は出店者のブラウザから書き換えられない）
  const registeredPanorama =
    !file &&
    snapshot.shopImageKind === "panorama" &&
    !!snapshot.shopImageUrl &&
    isSupabaseStoreMainImage(snapshot.shopImageUrl);
  const recrop = registeredPanorama && recropping ? snapshot.shopImageUrl : undefined;
  return (
    <AskForm
      canSubmit={(!!file && !imageKind.checking) || !!recrop}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => {
        if (file) {
          onSubmit({ id: "shop-photo", imageFile: file, imageKind: imageKind.kind, thumbCenter });
        } else if (recrop) {
          onSubmit({ id: "shop-photo", imageFile: null, recrop: { sourceUrl: recrop, center: thumbCenter } });
        }
      }}
    >
      <PhotoPickerField
        picker={picker}
        alt="お店の写真"
        className="h-52"
        onPick={() => {
          setThumbCenter(0.5);
          setRecropping(false);
        }}
      />
      {/* 新しく選んだ写真にだけ付ける。今の写真の種類は、選び直すときに決め直す */}
      {file && (
        <ShopImageKindField
          value={imageKind.kind}
          onChange={imageKind.setKind}
          panoramaAvailable={imageKind.panoramaAvailable}
        />
      )}
      {file && imageKind.kind === "panorama" && picker.preview && (
        <PanoramaThumbPicker src={picker.preview} value={thumbCenter} onChange={setThumbCenter} />
      )}
      {/* 登録済みの全周写真は、写真を選び直さなくても、サムネイルの切り取り位置だけ直せる */}
      {registeredPanorama &&
        (recropping && snapshot.shopImageUrl ? (
          <PanoramaThumbPicker src={snapshot.shopImageUrl} value={thumbCenter} onChange={setThumbCenter} />
        ) : (
          <button
            type="button"
            onClick={() => setRecropping(true)}
            className="min-h-11 rounded-chip bg-white px-3 text-[13px] font-semibold text-nicchyo-ink ring-1 ring-line"
          >
            サムネイルの切り取り位置を変える
          </button>
        ))}
      <p className="text-center text-xs text-nicchyo-ink/55">
        マップの吹き出しと、お店のページのバナーに出るきね
      </p>
    </AskForm>
  );
}

export function CategoryInput({ snapshot, saving, onSubmit, onSkip }: InputProps) {
  const [selected, setSelected] = useState(snapshot.categoryId ?? "");
  return (
    <AskForm
      canSubmit={selected !== ""}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => onSubmit({ id: "category", categoryId: selected })}
    >
      {snapshot.categoryOptions.length === 0 ? (
        <p className="text-sm text-nicchyo-ink/55">読み込みよるよ…</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {snapshot.categoryOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected === option.id}
              onClick={() => setSelected(option.id)}
              className={choiceClass(selected === option.id)}
            >
              {option.name}
            </button>
          ))}
        </div>
      )}
    </AskForm>
  );
}

/** 文字を足していくタグの入力。出店スタイルと出店日で使う */
function TagEditor({
  items,
  onChange,
  presets,
  placeholder,
  label,
}: {
  items: string[];
  onChange: (next: string[]) => void;
  presets: readonly string[];
  placeholder: string;
  label: string;
}) {
  const [draft, setDraft] = useState("");

  const toggle = (value: string) =>
    onChange(items.includes(value) ? items.filter((item) => item !== value) : [...items, value]);

  const addDraft = () => {
    const value = draft.trim();
    if (!value || items.includes(value)) return;
    onChange([...items, value]);
    setDraft("");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={items.includes(preset)}
            onClick={() => toggle(preset)}
            className={cn(
              "min-h-9 rounded-chip px-3.5 text-sm font-semibold transition",
              items.includes(preset)
                ? "bg-amber-50 text-amber-900 ring-2 ring-amber-500"
                : "bg-white text-nicchyo-ink ring-1 ring-line"
            )}
          >
            {preset}
          </button>
        ))}
        {items
          .filter((item) => !presets.includes(item))
          .map((item) => (
            <RemovableChip key={item} label={item} tone="selected" onRemove={() => toggle(item)} />
          ))}
      </div>
      <DraftAddRow value={draft} onChange={setDraft} onAdd={addDraft} placeholder={placeholder} label={label} />
    </div>
  );
}

export function StyleInput({ snapshot, saving, onSubmit, onSkip }: InputProps) {
  const [tags, setTags] = useState(snapshot.styleTags);
  const [note, setNote] = useState(snapshot.style ?? "");
  return (
    <AskForm
      canSubmit={tags.length > 0 || note.trim() !== ""}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => onSubmit({ id: "style", tags, note })}
    >
      <TagEditor
        items={tags}
        onChange={setTags}
        presets={STYLE_PRESETS}
        placeholder="ほかのスタイル（例：朝市限定）"
        label="ほかのスタイル"
      />
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="ひとこと（例：試食あり・数量限定）"
        aria-label="お店のひとこと"
        rows={2}
        maxLength={80}
        className={cn(fieldClass, "resize-none leading-relaxed")}
      />
    </AskForm>
  );
}

export function ScheduleInput({ snapshot, saving, onSubmit, onSkip }: InputProps) {
  const [items, setItems] = useState(snapshot.schedule);
  return (
    <AskForm
      canSubmit={items.length > 0}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => onSubmit({ id: "schedule", items })}
    >
      <TagEditor
        items={items}
        onChange={setItems}
        presets={WEEKDAY_OPTIONS}
        placeholder="ほかの日程（例：年末のみ）"
        label="ほかの日程"
      />
    </AskForm>
  );
}

export function OwnerInput({ snapshot, saving, onSubmit, onSkip }: InputProps) {
  const [name, setName] = useState(snapshot.ownerName ?? "");
  const [isPublic, setIsPublic] = useState(snapshot.ownerNamePublic);
  return (
    <AskForm
      canSubmit={name.trim() !== ""}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => onSubmit({ id: "owner", name: name.trim(), isPublic })}
    >
      <input
        type="text"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="（例）山田 太郎"
        aria-label="店主さんのお名前"
        maxLength={40}
        className={fieldClass}
      />
      <button
        type="button"
        role="switch"
        aria-checked={isPublic}
        onClick={() => setIsPublic((value) => !value)}
        className={choiceClass(isPublic)}
      >
        <span
          className={cn(
            "flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition",
            isPublic ? "justify-end bg-amber-500" : "justify-start bg-nicchyo-ink/20"
          )}
          aria-hidden="true"
        >
          <span className="h-4 w-4 rounded-full bg-white shadow-chip" />
        </span>
        お店のページにお名前を出す
      </button>
      <p className="text-xs leading-relaxed text-nicchyo-ink/55">
        オフのあいだは、お客さんには見えん。お名前がAIの答えに使われることもないきね。
      </p>
    </AskForm>
  );
}

/**
 * 1行ぶんの商品。file は写真を触っていなければ undefined（今の写真のまま）、外したなら null、選んだなら新しい写真。
 * preview は画面に出す写真の URL（保存済みの URL か、選んだ写真の blob URL）
 */
type PriceRow = { name: string; price: string; preview: string | null; file?: File | null; seasons?: SeasonKey[] };

/** 商品の旬（季節）を選ぶ。週の商品（weekly-products）では出さない */
function SeasonToggles({
  label,
  selected,
  onChange,
  className,
}: {
  label: string;
  selected: SeasonKey[];
  onChange: (seasons: SeasonKey[]) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label={`${label}の旬`}>
      <span className="text-xs text-nicchyo-ink/55">旬</span>
      {SEASON_OPTIONS.map((option) => {
        const on = selected.includes(option.key);
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((key) => key !== option.key) : [...selected, option.key])}
            className={cn(
              "rounded-chip px-2.5 py-1 text-xs font-semibold ring-1 transition",
              on ? "bg-nicchyo-primary text-white ring-nicchyo-primary" : "bg-white text-nicchyo-ink/70 ring-line"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function ProductRowsInput({ snapshot, saving, onSubmit, onSkip, question }: InputProps) {
  const weekly = question.id === "weekly-products";
  const savedPhoto = (name: string) => {
    const url = snapshot.productPhotos?.[name];
    return typeof url === "string" ? url : null;
  };
  const [rows, setRows] = useState<PriceRow[]>(
    () => weekly ? (snapshot.weekly?.products ?? []).map((name) => ({
      name, price: "", preview: savedPhoto(name),
    })) : snapshot.products.map((product) => ({
      name: product.name,
      price: product.price == null ? "" : String(product.price),
      preview: product.imageUrl ?? null,
      seasons: product.seasons ?? [],
    }))
  );
  const [draftName, setDraftName] = useState("");
  const [draftSeasons, setDraftSeasons] = useState<SeasonKey[]>([]);
  const [draftPrice, setDraftPrice] = useState("");
  const [checkingPhoto, setCheckingPhoto] = useState(false);
  const [draftPhoto, setDraftPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // 選んだ写真のプレビュー用 URL。行を足したあとも使うので、画面を閉じるときにまとめて片付ける
  const blobUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = blobUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  const makePreview = (file: File) => {
    const url = URL.createObjectURL(file);
    blobUrls.current.add(url);
    return url;
  };
  const releasePreview = (url: string | null | undefined) => {
    if (url && blobUrls.current.delete(url)) URL.revokeObjectURL(url);
  };

  const updateRow = (index: number, patch: Partial<PriceRow>) =>
    setRows((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const draftPreview = draftPhoto?.preview ?? (weekly ? savedPhoto(draftName.trim()) : null);
  const draftRow = (): PriceRow => ({
    name: draftName.trim(),
    price: draftPrice.trim(),
    preview: draftPreview,
    file: draftPhoto?.file,
    ...(weekly ? {} : { seasons: draftSeasons }),
  });

  const addDraft = () => {
    const name = draftName.trim();
    if (!name || rows.some((row) => row.name === name)) return;
    setRows((prev) => [...prev, draftRow()]);
    setDraftName("");
    setDraftPrice("");
    setDraftPhoto(null);
    setDraftSeasons([]);
  };

  const toItems = (list: PriceRow[]) =>
    list.map((row) => {
      const price = row.price.trim() === "" ? null : Number.parseInt(row.price, 10);
      return {
        name: row.name,
        price: price === null || Number.isNaN(price) || price < 0 ? null : price,
        // 触っていない写真は undefined のまま渡す（今の写真を残す）
        ...(row.file !== undefined ? { imageFile: row.file } : {}),
        ...(row.seasons !== undefined ? { seasons: row.seasons } : {}),
      };
    });

  const draftPhotoNeedsName = !!draftPhoto && (!draftName.trim() || rows.some((row) => row.name === draftName.trim()));

  return (
    <AskForm
      canSubmit={!checkingPhoto && !draftPhotoNeedsName && (rows.length > 0 || draftName.trim() !== "")}
      saving={saving}
      onSkip={onSkip}
      onSubmit={() => {
        // 入力欄に書いたまま「これでええ」を押しても、その商品を落とさない
        const name = draftName.trim();
        const all = name && !rows.some((row) => row.name === name) ? [...rows, draftRow()] : rows;
        if (weekly) {
          const photos = all.flatMap(({ name, file }) => file === undefined ? [] : [{ name, imageFile: file }]);
          onSubmit({ id: "weekly-products", products: all.map((row) => row.name), ...(photos.length ? { photos } : {}) });
        } else {
          onSubmit({ id: "products", items: toItems(all) });
        }
      }}
    >
      <fieldset disabled={saving || checkingPhoto} className="flex min-w-0 flex-col gap-4">
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2">
            {rows.map((row, index) => (
              <li key={row.name} className="flex flex-wrap items-center gap-2">
                <ProductPhotoButton
                  preview={row.preview}
                  label={row.name}
                  onPick={(file) => {
                    releasePreview(row.preview);
                    updateRow(index, { file, preview: makePreview(file) });
                  }}
                  onClear={() => {
                    releasePreview(row.preview);
                    updateRow(index, { file: null, preview: null });
                  }}
                  onChecking={setCheckingPhoto}
                  onError={setPhotoError}
                />
                <span className="min-w-0 flex-1 truncate rounded-btn bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
                  {row.name}
                </span>
                {!weekly && <label className="flex w-24 shrink-0 items-center gap-1 rounded-btn bg-nicchyo-base px-3 py-2.5 ring-1 ring-line">
                  <span className="text-xs text-nicchyo-ink/55">¥</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={row.price}
                    onChange={(event) => updateRow(index, { price: event.target.value })}
                    placeholder="未設定"
                    aria-label={`${row.name}の値段`}
                    className="w-full min-w-0 bg-transparent text-right text-sm outline-none"
                  />
                </label>}
                <button
                  type="button"
                  onClick={() => {
                    releasePreview(row.preview);
                    setRows((prev) => prev.filter((_, i) => i !== index));
                  }}
                  aria-label={`${row.name}を外す`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-nicchyo-ink/55"
                >
                  <X size={16} aria-hidden="true" />
                </button>
                {!weekly && row.seasons !== undefined && (
                  <SeasonToggles
                    label={row.name}
                    selected={row.seasons}
                    onChange={(seasons) => updateRow(index, { seasons })}
                    className="basis-full pl-14"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <ProductPhotoButton
            preview={draftPreview}
            label="追加する商品"
            onPick={(file) => {
              releasePreview(draftPhoto?.preview);
              setDraftPhoto({ file, preview: makePreview(file) });
            }}
            onClear={draftPhoto ? () => {
              releasePreview(draftPhoto.preview);
              setDraftPhoto(null);
            } : undefined}
            onChecking={setCheckingPhoto}
            onError={setPhotoError}
          />
          <input
            type="text"
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              addDraft();
            }}
            placeholder={weekly ? question.placeholder : "商品名（例：トマト）"}
            aria-label="商品名"
            enterKeyHint="next"
            className={cn(fieldClass, "min-w-0")}
          />
          {!weekly && <input
            type="number"
            inputMode="numeric"
            min={0}
            value={draftPrice}
            onChange={(event) => setDraftPrice(event.target.value)}
            placeholder="¥"
            aria-label="値段"
            className={cn(fieldClass, "w-20 shrink-0 text-right")}
          />}
          <Button type="button" variant="secondary" size="icon" onClick={addDraft} aria-label="追加する">
            <Plus size={18} aria-hidden="true" />
          </Button>
        </div>
      </fieldset>
      {!weekly && draftName.trim() !== "" && (
        <SeasonToggles label={draftName.trim()} selected={draftSeasons} onChange={setDraftSeasons} className="pl-14" />
      )}
      {draftPhotoNeedsName && <p className="text-sm text-amber-900">写真を付ける商品の名前を入力してください。追加済みの商品の写真は、その商品の行で変更できます。</p>}
      {photoError && <p className="text-sm text-rose-600">{photoError}</p>}
      <p className="text-xs text-nicchyo-ink/55">{weekly ? "写真は任意です。同じ商品の写真はほかの週や店舗ページでも共通です。" : "写真と値段は、空のままでもええよ。商品の名前を変えるときは、外して入れ直してや（写真は付け直しになるきね）"}</p>
    </AskForm>
  );
}
