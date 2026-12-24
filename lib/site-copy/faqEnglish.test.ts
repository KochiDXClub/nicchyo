import { describe, expect, it } from "vitest";
import { FAQ_CATEGORIES } from "@/app/(public)/faq/data";
import enUi from "@/content/i18n/ui.en.json";
import faqEn from "@/content/i18n/faq.en.json";
import { DEFAULT_SITE_COPY, faqEnglishKey, parseSiteCopy, resolveSiteCopy, type SiteCopy } from "./content";
import { resolveSiteFaq } from "./faqEnglish";

const [first] = DEFAULT_SITE_COPY.faq;
const qKey = faqEnglishKey(first.id, "q");
const initial = faqEn[first.id as keyof typeof faqEn];
const withEnglish = (entry: { text: string; source: string }): SiteCopy => ({ ...DEFAULT_SITE_COPY, en: { texts: { [qKey]: entry } } });
const withQuestion = (copy: SiteCopy, q: string): SiteCopy => ({ ...copy, faq: copy.faq.map((item) => (item.id === first.id ? { ...item, q } : item)) });

describe("質問と回答の英訳", () => {
  it("初期の英訳が、すべての質問と回答に過不足なくある", () => {
    expect(Object.keys(faqEn).sort()).toEqual(DEFAULT_SITE_COPY.faq.map((item) => item.id).sort());
    for (const { q, a } of Object.values(faqEn)) {
      expect(q.trim()).not.toBe("");
      expect(a.trim()).not.toBe("");
    }
  });
  it("英語では初期の英訳を、日本語では原文を返す", () => {
    expect(resolveSiteFaq(DEFAULT_SITE_COPY, "en")[0]).toEqual({ ...first, ...initial });
    expect(resolveSiteFaq(withEnglish({ text: "Saved", source: first.q }), "ja")).toEqual(DEFAULT_SITE_COPY.faq);
  });
  it("保存した英訳を優先し、日本語が変わった欄だけ日本語に戻す", () => {
    const saved = withEnglish({ text: "Saved", source: first.q });
    expect(resolveSiteFaq(saved, "en")[0]).toMatchObject({ q: "Saved", a: initial.a });
    expect(resolveSiteFaq(withQuestion(saved, "変更後"), "en")[0]).toMatchObject({ q: "変更後", a: initial.a });
    expect(resolveSiteFaq(withQuestion(DEFAULT_SITE_COPY, "変更後"), "en")[0]).toMatchObject({ q: "変更後", a: initial.a });
  });
  it("保存と読み出しで英訳を保ち、不正なキーと HTML は保存を拒否する", () => {
    const saved = withEnglish({ text: "Saved", source: first.q });
    expect(parseSiteCopy(saved)?.en).toEqual(saved.en);
    expect(resolveSiteCopy(saved)?.en).toEqual(saved.en);
    expect(parseSiteCopy(withEnglish({ text: "<b>x</b>", source: first.q }))).toBeNull();
    expect(parseSiteCopy({ ...DEFAULT_SITE_COPY, en: { texts: { [`faq-items.${first.id}.id`]: { text: "x", source: "y" } } } })).toBeNull();
  });
  it("回答は、日本語の上限と同じ長さの原文と、それより長い英訳を保存できる", () => {
    const entry = { text: "a".repeat(6000), source: "あ".repeat(4000) };
    expect(parseSiteCopy({ ...DEFAULT_SITE_COPY, en: { texts: { [faqEnglishKey(first.id, "a")]: entry } } })).not.toBeNull();
  });
  it("分類の名前がすべて英訳されている（t(変数) なので辞書の検査では拾えない）", () => {
    expect(FAQ_CATEGORIES.map(({ label }) => label).filter((label) => !(label in enUi))).toEqual([]);
  });
});
