import { describe, expect, it } from "vitest";
import {
  checkSafeToApply,
  normalizeImage,
  pageToSections,
  rowToActivity,
  toJapaneseDate,
  toUuid,
} from "./activities-lib.mjs";

// Notion の公開APIが返す形（列ID → 列名、ブロックは二重包み）を最小限で再現する
const schema = {
  title: { name: "タイトル", type: "title" },
  s1: { name: "スラッグ", type: "text" },
  d1: { name: "日付", type: "date" },
  c1: { name: "カテゴリ", type: "select" },
  m1: { name: "概要", type: "text" },
  i1: { name: "画像", type: "url" },
  n1: { name: "補足", type: "text" },
  l1: { name: "外部リンク名", type: "text" },
  u1: { name: "外部リンクURL", type: "url" },
  p1: { name: "公開", type: "checkbox" },
};

const wrap = (value: Record<string, unknown>) => ({ value: { value, role: "reader" } });
const t = (text: string) => [[text]];

function makeRecordMap(props: Record<string, unknown>, content: Array<[string, string, string]>) {
  const block: Record<string, unknown> = {
    row: wrap({
      id: "row",
      type: "page",
      properties: props,
      content: content.map(([id]) => id),
    }),
  };
  for (const [id, type, text] of content) {
    block[id] = wrap({ id, type, properties: { title: t(text) } });
  }
  return { block };
}

const baseProps = {
  title: t("第4回 高知市との会談"),
  s1: t("2026-12-01-kochi-city-meeting-4"),
  d1: [["‣", [["d", { type: "date", start_date: "2026-12-01" }]]]],
  c1: t("行政連携"),
  m1: t("今後の連携について話しました。"),
  p1: t("Yes"),
};

describe("rowToActivity（Notion の1行 → 取り組み記事）", () => {
  it("列と本文を既存の記事と同じ形にする。日付は「2026年12月1日」表記", () => {
    const rm = makeRecordMap(
      {
        ...baseProps,
        i1: t("/images/activities/meeting.jpg"),
        n1: t("オンライン"),
        l1: t("議事録を見る"),
        u1: t("https://example.com/minutes"),
      },
      [
        ["h1", "sub_header", "概要"],
        ["p1", "text", "1段落目"],
        ["p2", "text", "2段落目"],
        ["h2", "sub_header", "決まったこと"],
        ["b1", "bulleted_list", "地図の改善"],
        ["b2", "bulleted_list", "アンケートの再実施"],
      ]
    );

    expect(rowToActivity(rm, "row", schema)).toEqual({
      activity: {
        slug: "2026-12-01-kochi-city-meeting-4",
        date: "2026年12月1日",
        title: "第4回 高知市との会談",
        category: "行政連携",
        summary: "今後の連携について話しました。",
        image: "/images/activities/meeting.jpg",
        note: "オンライン",
        externalLink: { label: "議事録を見る", href: "https://example.com/minutes" },
        sections: [
          { heading: "概要", body: "1段落目\n\n2段落目" },
          { heading: "決まったこと", body: "・地図の改善\n・アンケートの再実施" },
        ],
      },
    });
  });

  it("「公開」にチェックがない行は出さない", () => {
    const rm = makeRecordMap({ ...baseProps, p1: undefined }, [["p1", "text", "本文"]]);
    expect(rowToActivity(rm, "row", schema)).toEqual({ skip: "非公開" });
  });

  it("カテゴリが決まった4つ以外なら出さない（バッジの色が付かないため）", () => {
    const rm = makeRecordMap({ ...baseProps, c1: t("その他") }, [["p1", "text", "本文"]]);
    expect(rowToActivity(rm, "row", schema).skip).toMatch(/カテゴリ/);
  });

  it("スラッグに日本語や空白があると URL にならないので出さない", () => {
    const rm = makeRecordMap({ ...baseProps, s1: t("会談 4") }, [["p1", "text", "本文"]]);
    expect(rowToActivity(rm, "row", schema).skip).toMatch(/スラッグ/);
  });
});

describe("pageToSections", () => {
  it("見出しより前の本文は「概要」にまとめる", () => {
    const rm = makeRecordMap(baseProps, [["p1", "text", "はじめの文"]]);
    expect(pageToSections(rm, "row")).toEqual([{ heading: "概要", body: "はじめの文" }]);
  });
});

describe("normalizeImage", () => {
  it("サイト内パスと https はそのまま、Google Drive の共有URLは画像URLに直す", () => {
    expect(normalizeImage("/images/a.jpg")).toBe("/images/a.jpg");
    expect(normalizeImage("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
    expect(normalizeImage("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view")).toBe(
      "https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUv=w1600"
    );
  });

  it("http や相対パス、// 始まりは使わない", () => {
    expect(normalizeImage("http://example.com/a.jpg")).toBeUndefined();
    expect(normalizeImage("images/a.jpg")).toBeUndefined();
    expect(normalizeImage("//evil.example/a.jpg")).toBeUndefined();
  });
});

describe("checkSafeToApply（反映してよいか）", () => {
  const a = (slug: string) => ({ slug });
  it("0件・重複・急減のときは反映しない", () => {
    expect(checkSafeToApply([], 7)).toMatch(/0件/);
    expect(checkSafeToApply([a("x"), a("x")], 0)).toMatch(/重複/);
    expect(checkSafeToApply([a("x"), a("y"), a("z")], 7)).toMatch(/急減/);
  });
  it("半分以上残っていれば反映する", () => {
    expect(checkSafeToApply([a("a"), a("b"), a("c"), a("d")], 7)).toBeNull();
  });
});

describe("toUuid / toJapaneseDate", () => {
  it("URL 中の32桁からハイフン付きIDを作る", () => {
    expect(toUuid("42c62c8a23228351a97f012c318ceb47")).toBe("42c62c8a-2322-8351-a97f-012c318ceb47");
  });
  it("ISO 日付を和文表記にする", () => {
    expect(toJapaneseDate("2025-07-05")).toBe("2025年7月5日");
  });
});
