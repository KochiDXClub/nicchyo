import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consentDateOnAllow, isVendorImageUrl, parseShopEdit } from "./shopEdit";

const ok = (body: unknown) => {
  const result = parseShopEdit(body);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe("parseShopEdit", () => {
  it("送られた項目だけを返す（未指定の項目は触らない）", () => {
    const { vendor, ownerName } = ok({ shop_name: "  山田農園 ", payment_methods: ["cash", "cash", "paypay"] });
    expect(vendor).toEqual({ shop_name: "山田農園", payment_methods: ["cash", "paypay"] });
    expect(ownerName).toBeUndefined();
  });

  it("丁目は1〜7の整数だけ受け付け、丁目だけの更新も通る", () => {
    expect(ok({ chome: 5 }).chome).toBe(5);
    expect(ok({ chome: 5 }).vendor).toEqual({});
    expect(ok({ shop_name: "山田農園" }).chome).toBeUndefined();
    for (const bad of [0, 8, 2.5, "3", null]) expect(parseShopEdit({ chome: bad }).ok).toBe(false);
  });

  it("空文字は null（未入力）にそろえる。店主名も同じ", () => {
    const { vendor, ownerName } = ok({ style: "  ", sns_x: "", owner_name: "" });
    expect(vendor).toEqual({ style: null, sns_x: null });
    expect(ownerName).toBeNull();
  });

  it("商品は重複を除き、価格は0以上の整数かnull", () => {
    const { vendor } = ok({ main_products: ["大根", "大根", "ゆず"], main_product_prices: { 大根: 200, ゆず: null } });
    expect(vendor.main_products).toEqual(["大根", "ゆず"]);
    expect(vendor.main_product_prices).toEqual({ 大根: 200, ゆず: null });
    expect(parseShopEdit({ main_product_prices: { 大根: -1 } }).ok).toBe(false);
    expect(parseShopEdit({ main_product_prices: { 大根: 1.5 } }).ok).toBe(false);
    expect(parseShopEdit({ main_products: [""] }).ok).toBe(false);
  });

  it("営業時間は10分刻み・終了が開始より後", () => {
    expect(ok({ business_hours_start: "6:00", business_hours_end: "14:30" }).vendor).toEqual({
      business_hours_start: "6:00",
      business_hours_end: "14:30",
    });
    expect(parseShopEdit({ business_hours_start: "6:05" }).ok).toBe(false);
    expect(parseShopEdit({ business_hours_start: "9:00", business_hours_end: "8:00" }).ok).toBe(false);
    // 片方だけなら、ここでは前後を確かめない（ルートが保存済みの値と比べる）
    expect(ok({ business_hours_end: "8:00" }).vendor.business_hours_end).toBe("8:00");
  });

  it("掲載許可の記録を受け取る", () => {
    const { vendor } = ok({
      listing_status: "allowed",
      photo_use_allowed: true,
      listing_consented_on: "2026-10-11",
      listing_consent_note: "ご本人から口頭で許可",
    });
    expect(vendor).toEqual({
      listing_status: "allowed",
      photo_use_allowed: true,
      listing_consented_on: "2026-10-11",
      listing_consent_note: "ご本人から口頭で許可",
    });
  });

  it("不正な値は理由つきで断る", () => {
    for (const body of [
      null,
      [],
      {},
      { shop_name: "" },
      { category_id: "not-uuid" },
      { payment_methods: ["bitcoin"] },
      { rain_policy: "storm" },
      { sns_hp: "javascript:alert(1)" },
      { shop_image_url: "ftp://example.com/a.png" },
      { shop_image_url: "https://example.com/a.png" },
      { listing_status: "yes" },
      { photo_use_allowed: "true" },
      { listing_consented_on: "2026/10/11" },
    ]) {
      expect(parseShopEdit(body).ok, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("写真の URL（isVendorImageUrl）", () => {
  const path = "/storage/v1/object/public/vendor-images/a/store-main.webp";

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("このアプリの Supabase の vendor-images の公開 URL だけを許す", () => {
    expect(isVendorImageUrl(`https://abc.supabase.co${path}`)).toBe(true);
    expect(ok({ shop_image_url: `https://abc.supabase.co${path}` }).vendor.shop_image_url).toBe(`https://abc.supabase.co${path}`);
    expect(ok({ shop_image_url: null }).vendor.shop_image_url).toBeNull();
  });

  it("写真を消すと、写真の種類（全周／普通）も普通に戻す", () => {
    expect(ok({ shop_image_url: null }).vendor.shop_image_kind).toBe("normal");
    // 写真に触らないときは、種類にも触らない
    expect(ok({ shop_name: "はなや" }).vendor.shop_image_kind).toBeUndefined();
  });

  it("別のホストの同じパスは断る（来訪者の通信が外へ出るため）", () => {
    expect(isVendorImageUrl(`https://attacker.example${path}`)).toBe(false);
    expect(isVendorImageUrl(`https://abc.supabase.co.attacker.example${path}`)).toBe(false);
    expect(parseShopEdit({ shop_image_url: `https://attacker.example${path}` }).ok).toBe(false);
  });

  it("http・別のパス・環境変数が無いときは断る", () => {
    expect(isVendorImageUrl(`http://abc.supabase.co${path}`)).toBe(false);
    expect(isVendorImageUrl("https://abc.supabase.co/storage/v1/object/public/other-bucket/a.webp")).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(isVendorImageUrl(`https://abc.supabase.co${path}`)).toBe(false);
  });

  it("R2 の公開バケットは、R2_PUBLIC_BASE_URL の下の shops/ だけを許す", () => {
    vi.stubEnv("R2_PUBLIC_BASE_URL", "https://media.nicchyo.jp/");
    const r2 = "https://media.nicchyo.jp/shops/a/store/main-0123abcd.webp";
    expect(isVendorImageUrl(r2)).toBe(true);
    expect(ok({ shop_image_url: r2 }).vendor.shop_image_url).toBe(r2);
    expect(isVendorImageUrl("https://media.nicchyo.jp/avatars/a/0123abcd.webp")).toBe(false);
    expect(isVendorImageUrl("https://media.nicchyo.jp.attacker.example/shops/a/b.webp")).toBe(false);
    expect(isVendorImageUrl("http://media.nicchyo.jp/shops/a/b.webp")).toBe(false);
    // Supabase の URL も引き続き通す（移行中は両方ある）
    expect(isVendorImageUrl(`https://abc.supabase.co${path}`)).toBe(true);
    vi.stubEnv("R2_PUBLIC_BASE_URL", "");
    expect(isVendorImageUrl(r2)).toBe(false);
  });
});

describe("許可日（consentDateOnAllow）", () => {
  it("日本時間の朝 6 時（UTC ではまだ前日）は、その日の日本時間の日付になる", () => {
    // 2026-10-11 06:00 JST = 2026-10-10 21:00 UTC
    const morning = new Date("2026-10-10T21:00:00Z");
    expect(consentDateOnAllow({ listing_status: "allowed" }, null, morning)).toBe("2026-10-11");
    // 日本時間の 0 時ちょうど（UTC 15:00）も同じ
    expect(consentDateOnAllow({ listing_status: "allowed" }, null, new Date("2026-10-10T15:00:00Z"))).toBe("2026-10-11");
  });

  it("許可済みにするときだけ。記録済み・指定済みの日付は上書きしない", () => {
    const now = new Date("2026-10-10T21:00:00Z");
    expect(consentDateOnAllow({ listing_status: "pending" }, null, now)).toBeUndefined();
    expect(consentDateOnAllow({}, null, now)).toBeUndefined();
    expect(consentDateOnAllow({ listing_status: "allowed" }, "2026-10-04", now)).toBeUndefined();
    expect(consentDateOnAllow({ listing_status: "allowed", listing_consented_on: "2026-10-01" }, null, now)).toBeUndefined();
  });

  it("画面が日付を空（null）で送ってきても、許可済みなら日本時間の今日が入る", () => {
    const now = new Date("2026-10-10T21:00:00Z");
    expect(consentDateOnAllow({ listing_status: "allowed", listing_consented_on: null }, null, now)).toBe("2026-10-11");
    // すでに記録済みなら、null（消す指定）はそのまま通す
    expect(consentDateOnAllow({ listing_status: "allowed", listing_consented_on: null }, "2026-10-04", now)).toBeUndefined();
  });
});
