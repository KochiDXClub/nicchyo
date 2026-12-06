"use client";

import { useEffect, useState } from "react";
import { ShopPreview } from "@/components/admin/ShopPreview";
import { formatMarketAddress, parseMarketAddress } from "@/lib/market-schedule/address";
import { slotLabel } from "../../../map/types/editableShop";
import { isInsideSundayMarket } from "../../../map/config/roadConfig";
import { EDITOR_COLORS } from "../editorTheme";
import type { EditableShop, EditableVendor } from "../types";
import {
  buttonStyle,
  dangerButtonStyle,
  errorNoteStyle,
  inputStyle,
  label,
  noteStyle,
  panelWrap,
} from "./panelStyles";

/**
 * 区画を選んだときの右パネル。区画は出店者の id だけを持ち、出店者の情報は別に保存する。
 * 店舗情報は参照のみ。住所・丁目の編集と、出店予定画面への導線を提供する。
 */
export default function SlotVendorPanel({
  shop,
  roadName,
  market,
  vendor,
  onApplyFieldObservation,
  onAddressChange,
  onChomeChange,
  onCoordinateChange,
  chomeLabels = [],
  marketName,
  onDelete,
}: {
  shop: EditableShop;
  /** 区画が乗っている道の名前（道基準の位置を持つ区画だけ） */
  roadName: string | null;
  /** この区画の市（乗っている道の市）と、地図でのマーカー色 */
  market?: { name: string; color: string } | null;
  /** この区画の出店者 */
  vendor: EditableVendor | null;
  onApplyFieldObservation?: () => void;
  onAddressChange?: (address: { main: number; branch: number | null } | null) => void;
  /** 丁目を選ぶ（空欄は未設定） */
  onChomeChange: (value: string) => void;
  /** 座標欄から直接入力した位置を設定する（日曜市の表示範囲の外は設定しない） */
  onCoordinateChange?: (lat: number, lng: number) => void;
  /** この区画の市の丁目の名前（市の管理画面で登録したもの）。選択肢になる */
  chomeLabels?: readonly string[];
  /** この区画の市の名前（丁目の見出しに使う） */
  marketName?: string;
  onDelete: () => void;
}) {
  // 今の丁目が市の登録から外れていても、その値を選択肢に残す（黙って別の丁目に変わらないように）
  const chomeOptions = shop.chome && !chomeLabels.includes(shop.chome)
    ? [...chomeLabels, shop.chome]
    : [...chomeLabels];
  const [previewVendor, setPreviewVendor] = useState<string | null>(null);
  const hasRegisteredVendors = (shop.placeVendors?.length ?? 0) > 0;
  const hasMultipleVendors = (shop.placeVendors?.length ?? 0) > 1;
  const [addressText, setAddressText] = useState("");
  const [addressError, setAddressError] = useState("");
  // 座標欄。ドラッグ中は shop.lat / shop.lng が毎回変わるので、数字もその場で追う
  const [latText, setLatText] = useState("");
  const [lngText, setLngText] = useState("");
  const [coordError, setCoordError] = useState("");
  useEffect(() => {
    setLatText(shop.lat.toFixed(6));
    setLngText(shop.lng.toFixed(6));
    setCoordError("");
  }, [shop.lat, shop.lng]);
  const commitCoordinates = () => {
    const lat = Number(latText);
    const lng = Number(lngText);
    if (latText.trim() === "" || lngText.trim() === "" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setCoordError("緯度と経度は数字で入力してください。");
      return;
    }
    if (!isInsideSundayMarket(lat, lng)) {
      setCoordError("日曜市の表示範囲の中の座標を入力してください。");
      return;
    }
    setCoordError("");
    onCoordinateChange?.(lat, lng);
  };
  useEffect(() => {
    setAddressText(shop.officialNumber == null ? "" : formatMarketAddress({ main: shop.officialNumber, branch: shop.branchNumber ?? null }));
    setAddressError("");
    setPreviewVendor(null);
  }, [shop.locationId, shop.officialNumber, shop.branchNumber]);
  return (
    <div style={panelWrap}>
      <p style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 900 }}>
        区画 {slotLabel(shop)}
        {shop.officialNumber != null && (
          <span style={{ fontSize: 11.5, fontWeight: 700, color: EDITOR_COLORS.muted }}>（{shop.markerCode ? `番号 ${shop.markerCode}` : `店番 ${shop.position}`}）</span>
        )}
      </p>
      <p style={{ ...noteStyle, marginBottom: 12 }}>
        {shop.roadId && shop.roadDistanceM != null
          ? `${roadName ?? "道"} の${shop.roadSide === "left" ? "左" : "右"}側・始点から ${Math.round(shop.roadDistanceM)}m`
          : "道の上の位置はまだありません（移行前の区画）"}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: EDITOR_COLORS.muted }}>
          緯度
          <input
            type="number"
            step="0.000001"
            value={latText}
            onChange={(event) => setLatText(event.target.value)}
            onBlur={commitCoordinates}
            onKeyDown={(event) => { if (event.key === "Enter") commitCoordinates(); }}
            disabled={!onCoordinateChange}
            aria-label="緯度"
            style={{ display: "block", width: "100%", marginTop: 2, fontVariantNumeric: "tabular-nums" }}
          />
        </label>
        <label style={{ fontSize: 12, fontWeight: 700, color: EDITOR_COLORS.muted }}>
          経度
          <input
            type="number"
            step="0.000001"
            value={lngText}
            onChange={(event) => setLngText(event.target.value)}
            onBlur={commitCoordinates}
            onKeyDown={(event) => { if (event.key === "Enter") commitCoordinates(); }}
            disabled={!onCoordinateChange}
            aria-label="経度"
            style={{ display: "block", width: "100%", marginTop: 2, fontVariantNumeric: "tabular-nums" }}
          />
        </label>
      </div>
      {coordError && <p role="alert" style={{ ...errorNoteStyle, marginTop: -6, marginBottom: 12 }}>{coordError}</p>}
      {market && (
        <p style={{ ...noteStyle, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
          <span aria-hidden style={{ width: 12, height: 12, borderRadius: "50%", background: market.color, display: "inline-block" }} />
          <span>市: {market.name}（地図ではこの色で表示。市は乗っている道の「所属する市」で決まります。色は市の管理で変えられます）</span>
        </p>
      )}
      <p style={{ margin: "0 0 12px", fontSize: 13 }}><a href={`/admin/market-schedule?location=${encodeURIComponent(shop.locationId)}`} target="_blank" rel="noopener noreferrer">この場所の出店予定を管理</a></p>
      {onAddressChange && <div style={{ marginBottom: 16 }}>
        <label><span style={label}>住所番号</span><input value={addressText} onChange={(event) => { setAddressText(event.target.value); setAddressError(""); }} placeholder="例：183-1" style={inputStyle} /></label>
        <p style={noteStyle}>住所の枝番と、この場所の店舗番号は別です。住所は未設定のままでも保存できます。</p>
        {addressError && <p role="alert" style={errorNoteStyle}>{addressError}</p>}
        <button type="button" style={buttonStyle} onClick={() => {
          const value = addressText.trim() ? parseMarketAddress(addressText) : null;
          if (addressText.trim() && !value) { setAddressError("住所番号を「183」または「183-1」の形で入力してください。"); return; }
          if (shop.officialNumber != null && !window.confirm("この場所の住所を変更します。登録された全店舗に反映されます。続けますか？")) return;
          onAddressChange(value);
        }}>住所を編集内容に追加</button>
      </div>}

      <label>
        <span style={label}>{marketName ?? "この市"}の丁目</span>
        <select
          aria-label={`${marketName ?? "この市"}の丁目`}
          value={shop.chome ?? ""}
          onChange={(e) => onChomeChange(e.target.value)}
          style={{ ...inputStyle, marginBottom: 12 }}
        >
          <option value="">未設定</option>
          {chomeOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>

      {(shop.placeName || shop.placeVendors?.length) ? <div style={{ ...noteStyle, marginBottom: 12 }}>
        {shop.placeName && <p>出店場所: {shop.placeName}</p>}
        <p>この場所に登録されている店舗（公開配置とは別）:</p>
        {shop.placeVendors?.length ? <ul>{shop.placeVendors.map((item) => <li key={item.id}><button type="button" onClick={() => setPreviewVendor(item.id)}>{item.name}</button>（<a href={`/admin/field/${item.id}`} target="_blank" rel="noopener noreferrer">詳細を開く</a>）</li>)}</ul> : <p>なし</p>}
      </div> : null}
      {vendor ? (
        <>
          <p style={{ ...label, marginTop: 4 }}>旧公開配置の記録</p><p style={noteStyle}>現在の出店予定は出店予定管理で確認してください。</p>
          <p><button type="button" onClick={() => setPreviewVendor(vendor.id)}><strong>{vendor.name}</strong></button> <a href={`/admin/field/${vendor.id}`} target="_blank" rel="noopener noreferrer">現場登録で店舗情報を確認</a></p>
          {!shop.placeName && !hasMultipleVendors && vendor.fieldObservation && <div style={{ ...noteStyle, marginBottom: 12 }}>
            <p style={label}>現場で記録した位置（確認用）</p>
            <p>記録日時: {new Date(vendor.fieldObservation.updatedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}<br />
              緯度・経度: {vendor.fieldObservation.lat.toFixed(6)}, {vendor.fieldObservation.lng.toFixed(6)}<br />
              記録した店番: {vendor.fieldObservation.storeNumber ?? "未設定"}<br />
              記録方法: {vendor.fieldObservation.source === "gps" ? "GPS" : vendor.fieldObservation.source === "pin" ? "地図のピン" : "不明"}{vendor.fieldObservation.accuracyM != null ? `（誤差 約${vendor.fieldObservation.accuracyM}m）` : ""}</p>
            {vendor.fieldObservation.storeNumber != null && vendor.fieldObservation.storeNumber !== shop.position && <p style={errorNoteStyle}>記録した店番と、この区画の店番が異なります。位置をよく確認してください。</p>}
            <p>位置を確認して編集内容に追加し、「変更を保存」するとマップへ反映されます。道との紐づけは解除されます。</p>
            <button type="button" style={buttonStyle} onClick={() => {
              if (window.confirm("この区画を現場で記録した位置に移しますか？ 保存するまでマップには反映されません。")) onApplyFieldObservation?.();
            }}>現場の位置を編集内容に追加</button>
          </div>}
          {hasMultipleVendors && vendor.fieldObservation && <p style={noteStyle}>複数の店舗が利用する場所です。個別の現場記録をそのまま場所全体には反映できません。</p>}
        </>
      ) : <p style={noteStyle}>旧公開配置の記録はありません。</p>}

      {previewVendor && <ShopPreview vendorId={previewVendor} position={shop.position} onClose={() => setPreviewVendor(null)} />}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={onDelete}
          disabled={!!shop.vendorId || !!shop.placeName || hasRegisteredVendors}
          title={shop.vendorId || hasRegisteredVendors ? "出店履歴がある区画は削除できません" : shop.placeName ? "名前付きの出店場所は削除できません" : undefined}
          style={{ ...dangerButtonStyle, opacity: shop.vendorId || shop.placeName || hasRegisteredVendors ? 0.45 : 1, cursor: shop.vendorId || shop.placeName || hasRegisteredVendors ? "not-allowed" : "pointer" }}
        >
          この区画を削除
        </button>
      </div>
      {(shop.vendorId || hasRegisteredVendors) && <p style={{ ...noteStyle, marginTop: 8 }}>出店履歴のある区画は削除できません。</p>}
      {shop.placeName && <p style={{ ...noteStyle, marginTop: 8 }}>名前付きの出店場所は削除できません。</p>}
    </div>
  );
}
