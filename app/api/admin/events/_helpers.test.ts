import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  validateImageUrl,
  validateHighlightDates,
  keepHighlightDatesInRange,
  MARKET_EVENT_IMAGE_PREFIX,
} from "./_helpers";

const PROJECT = "https://ourproject.supabase.co";
const valid = `${PROJECT}${MARKET_EVENT_IMAGE_PREFIX}1234-abcd.jpg`;

describe("validateImageUrl", () => {
  const original = process.env.NEXT_PUBLIC_SUPABASE_URL;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = PROJECT;
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = original;
  });

  it("自プロジェクトのアップロード先URLは通す", () => {
    expect(validateImageUrl(valid)).toEqual({ url: valid, error: null });
  });

  it("R2 の公開バケットの events/ は通し、ほかの場所・クエリ付きは弾く", () => {
    const originalBase = process.env.R2_PUBLIC_BASE_URL;
    process.env.R2_PUBLIC_BASE_URL = "https://media.nicchyo.jp";
    try {
      const r2Url = "https://media.nicchyo.jp/events/2026/0b0c8f4e-6d3a-4c2b-9a1e-2f3d4c5b6a79.jpg";
      expect(validateImageUrl(r2Url)).toEqual({ url: r2Url, error: null });
      expect(validateImageUrl("https://media.nicchyo.jp/shops/a/store/main-0123abcd.webp").error).toBeTruthy();
      expect(validateImageUrl(`${r2Url}?x=1`).error).toBeTruthy();
      expect(validateImageUrl("https://evil.example.com/events/2026/a.jpg").error).toBeTruthy();
    } finally {
      if (originalBase === undefined) delete process.env.R2_PUBLIC_BASE_URL;
      else process.env.R2_PUBLIC_BASE_URL = originalBase;
    }
  });

  it("未指定は null として通す", () => {
    expect(validateImageUrl(null)).toEqual({ url: null, error: null });
    expect(validateImageUrl(undefined)).toEqual({ url: null, error: null });
    expect(validateImageUrl("")).toEqual({ url: null, error: null });
    expect(validateImageUrl("   ")).toEqual({ url: null, error: null });
  });

  it("別の Supabase プロジェクトは弾く", () => {
    // *.supabase.co は誰でも取得できるので、後方一致だと攻撃者のプロジェクトが通ってしまう
    const attacker = `https://attackerproj.supabase.co${MARKET_EVENT_IMAGE_PREFIX}a.jpg`;
    expect(validateImageUrl(attacker).error).toBeTruthy();
  });

  it("多段サブドメインは弾く", () => {
    // next.config.js の `*.supabase.co` は1ラベルしかマッチしないので、
    // 通してしまうと next/image が落ちる
    const multi = `https://a.b.supabase.co${MARKET_EVENT_IMAGE_PREFIX}a.jpg`;
    expect(validateImageUrl(multi).error).toBeTruthy();
  });

  it("自プロジェクトでもアップロード先以外のパスは弾く", () => {
    expect(
      validateImageUrl(`${PROJECT}/storage/v1/object/public/vendor-images/someone/a.jpg`).error
    ).toBeTruthy();
    expect(
      validateImageUrl(`${PROJECT}/storage/v1/object/sign/vendor-images/market-events/a.jpg`)
        .error
    ).toBeTruthy();
  });

  it("プレフィックス外に出るパスを弾く", () => {
    expect(
      validateImageUrl(`${PROJECT}${MARKET_EVENT_IMAGE_PREFIX}%2e%2e/secret.jpg`).error
    ).toBeTruthy();
  });

  it("クエリやフラグメントが付いたURLは弾く", () => {
    expect(validateImageUrl(`${valid}?x=1`).error).toBeTruthy();
    expect(validateImageUrl(`${valid}#a`).error).toBeTruthy();
  });

  it("http は弾く（オリジンが一致しない）", () => {
    expect(
      validateImageUrl(`http://ourproject.supabase.co${MARKET_EVENT_IMAGE_PREFIX}a.jpg`).error
    ).toBeTruthy();
  });

  it("ローカルの Supabase でも同じ判定で通る", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    const local = `http://127.0.0.1:54321${MARKET_EVENT_IMAGE_PREFIX}a.jpg`;
    expect(validateImageUrl(local)).toEqual({ url: local, error: null });
  });

  it("URLとして壊れているものは弾く", () => {
    expect(validateImageUrl("not a url").error).toBeTruthy();
    expect(validateImageUrl(123).error).toBeTruthy();
  });

  it("長すぎるURLは弾く", () => {
    expect(
      validateImageUrl(`${PROJECT}${MARKET_EVENT_IMAGE_PREFIX}${"a".repeat(500)}.jpg`).error
    ).toBeTruthy();
  });

  it("保存先が未設定なら弾く", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(validateImageUrl(valid).error).toBeTruthy();
  });
});

describe("validateHighlightDates", () => {
  it("未指定・null は空配列にする（更新なし・見どころなしの両方で使う）", () => {
    expect(validateHighlightDates(undefined, "2026-08-16", null)).toEqual({
      dates: [],
      error: null,
    });
    expect(validateHighlightDates(null, "2026-08-16", null)).toEqual({ dates: [], error: null });
  });

  it("配列でなければ弾く", () => {
    expect(validateHighlightDates("2026-08-16", "2026-08-16", null).error).toBeTruthy();
  });

  it("開催期間内の日付は通す", () => {
    const result = validateHighlightDates(
      ["2026-08-23", "2026-08-16"],
      "2026-08-16",
      "2026-09-06"
    );
    expect(result.error).toBeNull();
    // 重複除去 + 日付順に並べ替える
    expect(result.dates).toEqual(["2026-08-16", "2026-08-23"]);
  });

  it("開催期間外の日付は弾く", () => {
    expect(
      validateHighlightDates(["2026-09-13"], "2026-08-16", "2026-09-06").error
    ).toBeTruthy();
    expect(validateHighlightDates(["2026-08-09"], "2026-08-16", null).error).toBeTruthy();
  });

  it("end_date が無い単発イベントは event_date のみ許可する", () => {
    expect(validateHighlightDates(["2026-08-16"], "2026-08-16", null).error).toBeNull();
    expect(validateHighlightDates(["2026-08-23"], "2026-08-16", null).error).toBeTruthy();
  });

  it("形式が不正な要素があれば弾く", () => {
    expect(validateHighlightDates(["not-a-date"], "2026-08-16", null).error).toBeTruthy();
  });

  it("重複する日付は1件にまとめる", () => {
    const result = validateHighlightDates(
      ["2026-08-16", "2026-08-16"],
      "2026-08-16",
      "2026-09-06"
    );
    expect(result.dates).toEqual(["2026-08-16"]);
  });
});

describe("validateHighlightDates（日曜以外の開催日）", () => {
  it("土曜開始の単発は寄せ先の日曜を見どころにできる", () => {
    // 2026-08-15 は土曜。カードは 8/16 に載るので、保存も 8/16 を通す
    expect(validateHighlightDates(["2026-08-16"], "2026-08-15", null).error).toBeNull();
    expect(validateHighlightDates(["2026-08-23"], "2026-08-15", null).error).toBeTruthy();
  });

  it("終了日が日曜以外なら、終了日の寄せ先の日曜も見どころにできる", () => {
    // 8/16（日）〜8/21（金）。8/23 はカードに載るので保存も通す
    expect(validateHighlightDates(["2026-08-23"], "2026-08-16", "2026-08-21").error).toBeNull();
    expect(validateHighlightDates(["2026-08-30"], "2026-08-16", "2026-08-21").error).toBeTruthy();
  });

  it("期間内に日曜が無い連続開催（月〜木）も、寄せ先の日曜を見どころにできる", () => {
    expect(validateHighlightDates(["2026-08-23"], "2026-08-17", "2026-08-20").error).toBeNull();
  });
});

describe("keepHighlightDatesInRange", () => {
  it("新しい期間の日曜に収まる見どころだけを残す", () => {
    expect(
      keepHighlightDatesInRange(["2026-08-16", "2026-08-23", "2026-09-06"], "2026-08-16", "2026-08-30")
    ).toEqual(["2026-08-16", "2026-08-23"]);
  });

  it("期間外になった見どころは全部落ちる", () => {
    expect(keepHighlightDatesInRange(["2026-09-06"], "2026-08-16", null)).toEqual([]);
  });
});
