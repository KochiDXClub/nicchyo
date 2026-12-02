"use client";

/**
 * 現地で運営が、出店者から聞いた内容を店舗に登録する画面（スマホ向け）。
 * 出店者のアカウントとは独立して、運営が店舗の中身・掲載許可・写真・位置を代理で入力する。
 *
 * 保存は 3 つに分かれる（通信が不安定でも、済んだ分が残るように）:
 *   - 内容と掲載許可: 下の「保存」ボタン（PATCH /api/admin/shops/[id]）
 *   - 写真: 撮影・選択したらすぐ（POST /api/admin/shops/[id]/image）
 *   - 位置: 「この位置で保存」（PUT /api/admin/shops/[id]/location）
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { showToast } from "@/lib/admin/toast";
import { Card, Field, buttonClass, inputClass, readError } from "./fieldFormParts";
import { FieldShopPhotoCard } from "./FieldShopPhotoCard";
import { FieldProductsCard, type ProductRow } from "./FieldProductsCard";
import { FieldEnglishCard } from "./FieldEnglishCard";
import { useFieldEnglish, type StoredTranslation } from "./useFieldEnglish";
import { useProductPhotos } from "./useProductPhotos";
import { LISTING_STATUS_LABELS, LISTING_STATUSES, type AdminShopDetail, type ListingStatus } from "@/lib/admin/shopEdit";
import { PAYMENT_OPTIONS, RAIN_OPTIONS, TIME_OPTIONS } from "@/lib/vendor/storeOptions";
import { isEndAfterStart } from "@/lib/vendor/businessHours";
import { CHOMES, type ChomeId } from "@/lib/map/chomes";
import { FieldMarketPlaceCard } from "./FieldMarketPlaceCard";
import { FieldMemoCard } from "./FieldMemoCard";
import { LocationPicker, type FieldLocation, type LatLng } from "./LocationPicker";
import { CONSOLE_SIDEBAR_PANEL_LEFT_CLASS } from "@/components/navigation/ConsoleSidebar";

type Category = { id: string; name: string };

type FormState = {
  shop_name: string;
  category_id: string;
  owner_name: string;
  strength: string;
  style: string;
  products: ProductRow[];
  business_hours_start: string;
  business_hours_end: string;
  payment_methods: string[];
  rain_policy: string;
  sns_instagram: string;
  sns_x: string;
  sns_hp: string;
  listing_status: ListingStatus;
  photo_use_allowed: boolean;
  listing_consented_on: string;
  listing_consent_note: string;
  /** 日曜市の丁目（"" は選んでいない）。区画に保存する */
  chome: string;
};

function toForm(shop: AdminShopDetail): FormState {
  const prices = shop.main_product_prices ?? {};
  return {
    shop_name: shop.shop_name,
    category_id: shop.category_id ?? "",
    owner_name: shop.owner_name ?? "",
    strength: shop.strength ?? "",
    style: shop.style ?? "",
    products: (shop.main_products ?? []).map((name) => ({ name, price: prices[name] != null ? String(prices[name]) : "" })),
    business_hours_start: shop.business_hours_start ?? "",
    business_hours_end: shop.business_hours_end ?? "",
    payment_methods: shop.payment_methods ?? [],
    rain_policy: shop.rain_policy ?? "undecided",
    sns_instagram: shop.sns_instagram ?? "",
    sns_x: shop.sns_x ?? "",
    sns_hp: shop.sns_hp ?? "",
    listing_status: shop.listing_status,
    photo_use_allowed: shop.photo_use_allowed,
    listing_consented_on: shop.listing_consented_on ?? "",
    listing_consent_note: shop.listing_consent_note ?? "",
    chome: shop.chome != null ? String(shop.chome) : "",
  };
}

/** 画面の入力を、PATCH に送る形にする。価格は空欄なら null */
function toPayload(form: FormState) {
  const products = form.products.map((p) => ({ name: p.name.trim(), price: p.price.trim() })).filter((p) => p.name !== "");
  const prices: Record<string, number | null> = {};
  for (const p of products) prices[p.name] = p.price === "" ? null : Number(p.price);
  return {
    shop_name: form.shop_name,
    category_id: form.category_id || null,
    owner_name: form.owner_name,
    strength: form.strength,
    style: form.style,
    main_products: products.map((p) => p.name),
    main_product_prices: prices,
    business_hours_start: form.business_hours_start || null,
    business_hours_end: form.business_hours_end || null,
    payment_methods: form.payment_methods,
    rain_policy: form.rain_policy,
    sns_instagram: form.sns_instagram,
    sns_x: form.sns_x,
    sns_hp: form.sns_hp,
    listing_status: form.listing_status,
    photo_use_allowed: form.photo_use_allowed,
    listing_consented_on: form.listing_consented_on || null,
    listing_consent_note: form.listing_consent_note,
  };
}

export function FieldShopEditor({ shopId }: { shopId: string }) {
  const [shop, setShop] = useState<AdminShopDetail | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [englishLoadFailed, setEnglishLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  const en = useFieldEnglish(shopId, form, markDirty);
  const { applyLoaded: applyEnglish, bumpSource: bumpEnglishSource } = en;

  const { productPhotoBusy, uploadProductPhoto, removeProductPhoto } = useProductPhotos(shopId, setShop);
  const [locations, setLocations] = useState<FieldLocation[]>([]);
  /** 紐づけ先の出店位置（マーカー）の id。""は未選択（住所録に無い新しい店など） */
  const [markerId, setMarkerId] = useState("");
  const selectedMarker = locations.find((l) => l.markerId === markerId) ?? null;
  /** マーカーに紐づいていない、既存の店番（保存済みの値）。保存で消さないために持つ */
  const [legacyStoreNumber, setLegacyStoreNumber] = useState<number | null>(null);
  const storeNumber = selectedMarker ? String(selectedMarker.storeNumber ?? "") : legacyStoreNumber != null ? String(legacyStoreNumber) : "";
  const [pin, setPin] = useState<LatLng | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  // 記録した位置の取り方（現在地か、地図で指したか）と、現在地の誤差。地図は直したいときだけ開く
  const [recordedInfo, setRecordedInfo] = useState<{ source: "gps" | "pin" | null; accuracyM: number | null } | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [legacyPlacement, setLegacyPlacement] = useState<{ storeNumber: number; lat: number; lng: number; district: string | null; marketDate: string } | null>(null);
  const [hasSharedPlace, setHasSharedPlace] = useState(false);

  const applyLocationResponse = useCallback((data: { locations?: FieldLocation[]; current?: FieldLocation | null; legacyPlacement?: { storeNumber: number; lat: number; lng: number; district: string | null; marketDate: string } | null }) => {
    setLegacyPlacement(data.legacyPlacement ?? null);
    setLocations(data.locations ?? []);
    setHasSharedPlace(!!data.current?.sharedPlace);
    if (data.current) {
      if (data.current.markerId) {
        setMarkerId(data.current.markerId);
        setLegacyStoreNumber(null);
      } else {
        // 紐づけ前の店番は、同じ店番のマーカーが一つに決まるときだけ選んでおく（同じ店番が複数あれば選ばない）
        const sameNumber = (data.locations ?? []).filter((l) => l.markerId && l.storeNumber != null && l.storeNumber === data.current?.storeNumber);
        setMarkerId(sameNumber.length === 1 ? (sameNumber[0].markerId ?? "") : "");
        setLegacyStoreNumber(data.current.storeNumber ?? null);
      }
      setPin({ lat: data.current.lat, lng: data.current.lng });
      if (data.current.recorded) setRecordedInfo({ source: data.current.source ?? null, accuracyM: data.current.accuracyM ?? null });
    }
  }, []);

  /** 位置（店番・ピン・区画一覧）だけ読み直す。フォームと dirty には触らない */
  const refreshLocations = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/shops/${shopId}/location`);
      if (res.ok) applyLocationResponse((await res.json()) as { locations: FieldLocation[]; current: FieldLocation | null });
    } catch {
      // 位置は保存済み。一覧の更新に失敗しても入力は保つ
    }
  }, [shopId, applyLocationResponse]);

  const load = useCallback(async () => {
    try {
      const [shopRes, categoriesRes, locationRes, translationRes] = await Promise.all([
        fetch(`/api/admin/shops/${shopId}`),
        fetch("/api/admin/categories"),
        fetch(`/api/admin/shops/${shopId}/location`),
        // 英語版が読めなくても、店舗の編集は止めない
        fetch(`/api/admin/shops/${shopId}/translation`).catch(() => null),
      ]);
      if (shopRes.status === 404) throw new Error("店舗が見つかりません");
      if (!shopRes.ok) throw new Error("店舗の取得に失敗しました");
      const { shop: loaded } = (await shopRes.json()) as { shop: AdminShopDetail };
      setShop(loaded);
      const loadedForm = toForm(loaded);
      setForm(loadedForm);
      setDirty(false);
      setEnglishLoadFailed(!translationRes?.ok);
      const stored = translationRes?.ok ? ((await translationRes.json().catch(() => null)) as { translation?: StoredTranslation | null } | null)?.translation : null;
      applyEnglish(stored ?? null, loadedForm);
      if (categoriesRes.ok) setCategories(((await categoriesRes.json()) as { categories: Category[] }).categories ?? []);
      if (locationRes.ok) {
        applyLocationResponse((await locationRes.json()) as { locations: FieldLocation[]; current: FieldLocation | null });
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "店舗の取得に失敗しました");
    }
  }, [shopId, applyLocationResponse, applyEnglish]);

  useEffect(() => {
    void load();
  }, [load]);

  // 保存していない変更があるまま閉じる・戻るのを防ぐ
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const update = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    if (key === "shop_name" || key === "strength" || key === "style" || key === "products") bumpEnglishSource();
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  }, [bumpEnglishSource]);

  const hoursError = useMemo(() => {
    if (!form?.business_hours_start || !form.business_hours_end) return null;
    return isEndAfterStart(form.business_hours_start, form.business_hours_end) ? null : "終了時刻は開始時刻より後にしてください";
  }, [form?.business_hours_start, form?.business_hours_end]);

  const save = async () => {
    // 翻訳中は保存しない（翻訳の結果が、保存後の読み直しで消えるため）
    if (!form || !shop || hoursError || en.translating) return;
    if (form.products.some((p) => p.price.trim() !== "" && !/^\d+$/.test(p.price.trim()))) {
      showToast.error("価格は数字だけで入力してください");
      return;
    }
    // 日本語を直したのに英語版が古いまま保存すると、来訪者には日本語で出る（合っていない英語は出さない）
    if (en.state === "stale" && !window.confirm("日本語を直したあと、英語版を更新していません。このまま保存すると、来訪者にはこの店の英語版が出ず、日本語で表示されます（次の自動翻訳で、英語版は作り直されます）。保存しますか？")) return;
    setSaving(true);
    // 保存に失敗しても、画面の英語版を失わないよう控えておく
    const englishSnapshot = en.snapshot();
    try {
      const res = await fetch(`/api/admin/shops/${shopId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // 開いたあとにほかの人が更新していたら、サーバーが断る（上書きしない）
        body: JSON.stringify({
          ...toPayload(form),
          // 丁目は変えたときだけ送る（送ると手で設定した扱いになるため、開いただけの保存では送らない）
          ...(!hasSharedPlace && form.chome !== "" && Number(form.chome) !== shop.chome ? { chome: Number(form.chome) as ChomeId } : {}),
          updated_at: shop?.updated_at ?? null,
        }),
      });
      if (!res.ok) throw new Error((await readError(res, "保存できませんでした")).message);
      // 英語版は、日本語の保存のあとで保存する（原文のハッシュを、保存済みの日本語から作るため）
      let englishError: string | null = null;
      if (englishSnapshot.dirty) {
        const saved = (await res.json().catch(() => null)) as { updated_at?: string } | null;
        englishError = await en.saveToServer(englishSnapshot, saved?.updated_at ?? null);
      }
      await load();
      if (englishError) {
        // 日本語は保存済み。英語版だけ、画面に残して、もう一度保存できるようにする
        en.restore(englishSnapshot);
        showToast.error(`内容は保存しました。${englishError}。もう一度「内容を保存」を押してください`);
      } else {
        showToast.success(englishSnapshot.dirty ? "日本語と英語版を保存しました" : "保存しました");
      }
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "保存できませんでした");
    } finally {
      setSaving(false);
    }
  };

  /** 地図上の店番を押したとき（マーカーを選ぶ）。ピンはそのマーカーの位置へ */
  const pickStoreNumber = (n: number) => {
    const loc = locations.find((l) => l.storeNumber === n);
    if (!loc) return;
    setMarkerId(loc.markerId ?? "");
    setPin({ lat: loc.lat, lng: loc.lng });
  };

  const pickMarker = (id: string) => {
    setMarkerId(id);
    const loc = locations.find((l) => l.markerId === id);
    if (loc) setPin({ lat: loc.lat, lng: loc.lng });
  };

  /** 位置を記録として保存する。現在地（gps）でも地図で指した位置（pin）でも、同じ保存 */
  const saveLocation = async (position: LatLng, meta: { source: "gps" | "pin"; accuracyM: number | null }) => {
    // 紐づけ先は出店位置（マーカー）。マーカーを選んでいなければ、既存の店番をそのまま送る（消さない）
    const n = selectedMarker ? selectedMarker.storeNumber : legacyStoreNumber;
    setLocationBusy(true);
    try {
      // 記録として保存するだけで、地図のデータは変わらない
      const res = await fetch(`/api/admin/shops/${shopId}/location`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markerId: markerId || null, storeNumber: n, lat: position.lat, lng: position.lng, source: meta.source, accuracyM: meta.accuracyM }),
      });
      if (!res.ok) throw new Error((await readError(res, "位置を保存できませんでした")).message);
      showToast.success("位置を記録しました");
      setPin(position);
      setRecordedInfo(meta);
      // load() はフォームを作り直して未保存の入力を消すので、位置まわりだけ更新する
      setShop((prev) => (prev ? { ...prev, store_number: n, location_recorded: true } : prev));
      await refreshLocations();
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : "位置を保存できませんでした");
    } finally {
      setLocationBusy(false);
    }
  };

  /** いまいる場所（スマホの現在地）をそのまま記録する。この画面のメインの操作 */
  const recordCurrentPosition = () => {
    if (!navigator.geolocation) {
      showToast.error("この端末では現在地を取得できません。「地図で位置を直す」から指してください");
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const accuracyM = Math.round(pos.coords.accuracy);
        // 誤差が大きいとき（屋内・電波が悪いとき）は、そのまま記録してよいか確かめる
        if (accuracyM > 30 && !window.confirm(`現在地の誤差が約${accuracyM}mあります。この位置で記録しますか？（電波の良いところでもう一度取る方が正確です）`)) return;
        void saveLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { source: "gps", accuracyM });
      },
      () => {
        setGpsBusy(false);
        showToast.error("現在地を取得できませんでした。位置情報の許可を確かめるか、「地図で位置を直す」から指してください");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  if (loadError) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
        {loadError}
      </p>
    );
  }
  if (!shop || !form) return <p className="text-sm text-nicchyo-ink/55">読み込み中…</p>;

  return (
    <div className="space-y-4 pb-28">
      <Card title="掲載の許可" hint="出店者本人から、掲載してよいか・写真を使ってよいかを聞いて記録します。「許可済み」の店舗だけが来訪者に表示されます。">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="掲載許可">
          {LISTING_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              role="radio"
              aria-checked={form.listing_status === status}
              onClick={() => update("listing_status", status)}
              className={`${buttonClass} border ${
                form.listing_status === status
                  ? status === "allowed"
                    ? "border-green-600 bg-green-600 text-white"
                    : status === "declined"
                      ? "border-red-600 bg-red-600 text-white"
                      : "border-amber-500 bg-amber-500 text-white"
                  : "border-line bg-white text-nicchyo-ink/70"
              }`}
            >
              {LISTING_STATUS_LABELS[status]}
            </button>
          ))}
        </div>
        <label className="flex min-h-12 items-center gap-3 rounded-lg border border-line px-3">
          <input
            type="checkbox"
            checked={form.photo_use_allowed}
            onChange={(e) => update("photo_use_allowed", e.target.checked)}
            className="h-6 w-6"
          />
          <span className="text-base text-nicchyo-ink">写真の掲載も許可をもらった</span>
        </label>
        <Field label="許可をもらった日">
          <input type="date" value={form.listing_consented_on} onChange={(e) => update("listing_consented_on", e.target.value)} className={inputClass} />
        </Field>
        <Field label="許可のメモ（誰から・どう許可をもらったか）">
          <textarea
            value={form.listing_consent_note}
            onChange={(e) => update("listing_consent_note", e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="例: 店主の山田さんから口頭で許可"
            className={inputClass}
          />
        </Field>
      </Card>

      <FieldShopPhotoCard shopId={shopId} shop={shop} setShop={setShop} photoUseAllowedInForm={form.photo_use_allowed} />

      <FieldMarketPlaceCard shopId={shopId} />
      <FieldMemoCard shopId={shopId} />

      <Card title="基本の情報">
        <Field label="店名">
          <input value={form.shop_name} onChange={(e) => update("shop_name", e.target.value)} maxLength={100} className={inputClass} />
        </Field>
        <Field label="カテゴリ">
          <select value={form.category_id} onChange={(e) => update("category_id", e.target.value)} className={inputClass}>
            <option value="">未設定</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        {hasSharedPlace ? <p className="text-sm text-nicchyo-ink/70">丁目は出店場所の共通区画に従います。マップ編集で変更できます。</p> : <>
        <Field label="日曜市の丁目">
          <select
            value={form.chome}
            onChange={(e) => update("chome", e.target.value)}
            className={inputClass}
          >
            <option value="">未設定</option>
            {CHOMES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-[13px] text-nicchyo-ink/55">
          現場で聞いた丁目として記録します。地図の区画の丁目は変わりません。
        </p>
        </>}
        <Field label="店主のお名前">
          <input value={form.owner_name} onChange={(e) => update("owner_name", e.target.value)} maxLength={100} className={inputClass} />
        </Field>
        <p className="text-[13px] text-nicchyo-ink/55">店主名は、出店者本人が公開に切り替えるまで来訪者には表示されません。</p>
        <Field label="こだわり・ひとこと">
          <textarea value={form.strength} onChange={(e) => update("strength", e.target.value)} rows={3} maxLength={500} className={inputClass} />
        </Field>
        <Field label="出店スタイル">
          <input value={form.style} onChange={(e) => update("style", e.target.value)} maxLength={500} className={inputClass} />
        </Field>
      </Card>

      <FieldProductsCard
        products={form.products}
        onChange={(products) => update("products", products)}
        savedNames={shop.main_products ?? []}
        productImages={shop.product_images}
        photoUseAllowed={shop.photo_use_allowed}
        busyName={productPhotoBusy}
        onUploadPhoto={(name, file) => void uploadProductPhoto(name, file)}
        onRemovePhoto={(name) => void removeProductPhoto(name)}
      />

      {englishLoadFailed ? (
        <Card title="英語版">
          <p className="text-sm text-nicchyo-ink" role="alert">英語版を読み込めませんでした。確認済みの英語を上書きしないよう、ここでは操作できません。ページを開き直してください。</p>
        </Card>
      ) : (
      <FieldEnglishCard
        source={{ name: form.shop_name, strength: form.strength, style: form.style }}
        productNames={en.productNames}
        draft={en.english}
        status={en.status}
        state={en.state}
        translating={en.translating}
        saving={saving}
        canTranslate={en.canTranslate && !saving}
        onTranslate={() => void en.translate()}
        onChange={en.edit}
        onClear={en.clear}
        onConfirmFresh={en.confirmFresh}
      />
      )}

      <Card title="出店の情報">
        <div className="grid grid-cols-2 gap-2">
          <Field label="開店">
            <select value={form.business_hours_start} onChange={(e) => update("business_hours_start", e.target.value)} className={inputClass}>
              <option value="">未設定</option>
              {TIME_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="閉店">
            <select value={form.business_hours_end} onChange={(e) => update("business_hours_end", e.target.value)} className={inputClass}>
              <option value="">未設定</option>
              {TIME_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {hoursError ? <p role="alert" className="text-sm text-red-600">{hoursError}</p> : null}
        <fieldset>
          <legend className="mb-1 text-[13px] font-medium text-nicchyo-ink/70">使える決済</legend>
          <div className="grid grid-cols-2 gap-2">
            {PAYMENT_OPTIONS.map((o) => (
              <label key={o.key} className="flex min-h-12 items-center gap-2 rounded-lg border border-line px-3">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={form.payment_methods.includes(o.key)}
                  onChange={(e) =>
                    update("payment_methods", e.target.checked ? [...form.payment_methods, o.key] : form.payment_methods.filter((k) => k !== o.key))
                  }
                />
                <span className="text-base">{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-[13px] font-medium text-nicchyo-ink/70">雨の日</legend>
          <div className="space-y-2">
            {RAIN_OPTIONS.map((o) => (
              <label key={o.key} className="flex min-h-12 items-center gap-2 rounded-lg border border-line px-3">
                <input type="radio" name="rain" className="h-5 w-5" checked={form.rain_policy === o.key} onChange={() => update("rain_policy", o.key)} />
                <span className="text-base">{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card title="SNS・ホームページ">
        <Field label="Instagram">
          <input value={form.sns_instagram} onChange={(e) => update("sns_instagram", e.target.value)} className={inputClass} />
        </Field>
        <Field label="X">
          <input value={form.sns_x} onChange={(e) => update("sns_x", e.target.value)} className={inputClass} />
        </Field>
        <Field label="ホームページ（https:// から）">
          <input value={form.sns_hp} inputMode="url" onChange={(e) => update("sns_hp", e.target.value)} className={inputClass} />
        </Field>
      </Card>

      <Card title="お店の位置" hint={hasSharedPlace ? "出店場所に紐づく区画の位置です。変更はマップ編集で行います。" : "お店の前で現在地を記録できます。記録はマップへ自動反映されません。"}>
        {legacyPlacement && <div className="rounded-card border border-line bg-nicchyo-base p-3 text-sm"><strong>旧公開マップの配置記録（最新）</strong><p className="mt-1">店番 {legacyPlacement.storeNumber}{legacyPlacement.district ? `・${legacyPlacement.district}` : ""}（記録日 {legacyPlacement.marketDate}）</p><p className="mt-1 text-nicchyo-ink/70">現場で記録した位置とは別の履歴です。現在の公開状態はマップでも確認してください。</p><a className="mt-2 inline-block underline" href={`/map?shop=${legacyPlacement.storeNumber}`} target="_blank" rel="noopener noreferrer">公開マップを確認（新しいタブ）</a></div>}
        {hasSharedPlace ? <p className="text-sm">店番 {storeNumber} の区画を使用しています。</p> : <>
        <Field label="紐づける出店位置（マーカー）。住所録に無い新しい店は選ばなくてよい">
          <select value={markerId} onChange={(e) => pickMarker(e.target.value)} className={inputClass}>
            <option value="">（選ばない）</option>
            {!selectedMarker && legacyStoreNumber != null && <option value="" disabled>店番 {legacyStoreNumber}（マーカー未紐づけ）</option>}
            {locations.filter((l) => l.markerId).map((l) => (
              <option key={l.markerId} value={l.markerId ?? ""}>
                店番 {l.storeNumber}{l.vendorName && l.vendorId !== shopId ? `（${l.vendorName}）` : ""}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          onClick={recordCurrentPosition}
          disabled={gpsBusy || locationBusy}
          className={`${buttonClass} w-full bg-nicchyo-ink text-white`}
        >
          {gpsBusy ? "現在地を取得中…" : locationBusy ? "記録しています…" : "いまの場所を記録する"}
        </button>
        <p className="text-[13px] text-nicchyo-ink/55">
          {shop.location_recorded || shop.store_number != null
            ? `記録済み: ${shop.store_number != null ? `店番 ${shop.store_number}` : "店番なし"}${
                recordedInfo?.source === "gps"
                  ? `・現在地${recordedInfo.accuracyM != null ? `（誤差 約${Math.round(recordedInfo.accuracyM)}m）` : ""}`
                  : recordedInfo?.source === "pin"
                    ? "・地図で指定"
                    : ""
              }`
            : "位置は未記録です"}
          。地図への反映は、地図編集で確かめてから行います。
        </p>
        <button
          type="button"
          onClick={() => setShowMap((v) => !v)}
          aria-expanded={showMap}
          className={`${buttonClass} w-full border border-line bg-white text-nicchyo-ink/80`}
        >
          {showMap ? "地図を閉じる" : "地図で位置を直す（任意）"}
        </button>
        {showMap ? (
          <>
            <p className="text-[13px] text-nicchyo-ink/55">
              地図をタップ（またはピンをドラッグ）して位置を決めます。緑の点は地図で配置済み、灰色は空きの区画です。点をタップするとその店番になります。
            </p>
            <LocationPicker locations={locations} value={pin} onChange={setPin} onPickStoreNumber={pickStoreNumber} />
            <button
              type="button"
              onClick={() => pin && void saveLocation(pin, { source: "pin", accuracyM: null })}
              disabled={locationBusy || !pin}
              className={`${buttonClass} w-full border border-nicchyo-ink bg-white text-nicchyo-ink`}
            >
              {locationBusy ? "記録しています…" : "この位置を記録"}
            </button>
          </>
        ) : null}
        </>}
      </Card>

      <div className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 p-3 backdrop-blur ${CONSOLE_SIDEBAR_PANEL_LEFT_CLASS}`}>
        <div className="mx-auto flex max-w-2xl gap-2">
          <Link href="/admin/field" className={`${buttonClass} border border-line bg-white text-nicchyo-ink/70`}>
            一覧へ
          </Link>
          <button type="button" onClick={() => void save()} disabled={saving || en.translating || !dirty || !!hoursError} className={`${buttonClass} flex-1 bg-green-600 text-white`}>
            {saving ? "保存しています…" : dirty ? "内容を保存" : "変更なし"}
          </button>
        </div>
      </div>
    </div>
  );
}
