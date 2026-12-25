import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import enUi from "@/content/i18n/ui.en.json";
import { translate } from "./translate";

describe("translate", () => {
  test("訳があれば訳を、無ければ日本語の原文を返す", () => {
    expect(translate("en", "お気に入り")).toBe("Favorites");
    expect(translate("en", "辞書に無い文言")).toBe("辞書に無い文言");
    expect(translate("ja", "お気に入り")).toBe("お気に入り");
  });
});

/** t("日本語") の形で書かれた文言が、すべて英語の辞書にあること（訳の入れ忘れを防ぐ） */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("英語の辞書", () => {
  test("t(\"…\") で使っている日本語がすべて載っている", () => {
    const root = process.cwd();
    const used = new Set<string>();
    for (const dir of ["app", "components", "lib"]) {
      for (const file of sourceFiles(join(root, dir))) {
        const text = readFileSync(file, "utf8");
        if (!/useT\(|getT\(/.test(text)) continue;
        for (const match of text.matchAll(/\bt\(\s*(?:"([^"]*[ぁ-んァ-ン一-龥][^"]*)"|'([^']*[ぁ-んァ-ン一-龥][^']*)')\s*\)/g)) {
          used.add(match[1] ?? match[2]);
        }
      }
    }
    expect(used.size).toBeGreaterThan(20);
    const missing = [...used].filter((key) => !(key in enUi));
    expect(missing).toEqual([]);
  });
});

describe("店舗の選択肢の固定訳", () => {
  test("運営が定義したすべての選択肢に英訳がある", async () => {
    const { RAIN_OPTIONS, PAYMENT_OPTIONS, STYLE_PRESETS, WEEKDAY_OPTIONS } = await import("@/lib/vendor/storeOptions");
    const labels = [...RAIN_OPTIONS.map(({ label }) => label), ...PAYMENT_OPTIONS.map(({ label }) => label), ...STYLE_PRESETS, ...WEEKDAY_OPTIONS];
    expect(labels.filter((label) => !(label in enUi))).toEqual([]);
    for (const label of labels) expect(translate("ja", label)).toBe(label);
  });
});

describe("相談ページの固定文言", () => {
  test("キャラクターの名前・紹介・あいさつ・候補の質問がすべて英訳されている", async () => {
    const { CONSULT_CHARACTERS } = await import("@/app/(public)/consult/data/consultCharacters");
    const texts = CONSULT_CHARACTERS.flatMap(({ name, subtitle, greeting }) => [
      name,
      subtitle,
      greeting.morning,
      greeting.afternoon,
      greeting.evening,
      ...greeting.lines,
    ]);
    const source = readFileSync(join(process.cwd(), "app/(public)/consult/components/ConsultStage.tsx"), "utf8");
    const pool = source.match(/QUESTION_POOL = \[([\s\S]*?)\] as const/)?.[1] ?? "";
    texts.push(...[...pool.matchAll(/"([^"]+)"/g)].map((match) => match[1]));
    expect(texts.length).toBeGreaterThan(40);
    expect(texts.filter((text) => !(text in enUi))).toEqual([]);
  });
});


describe("店舗バナーの「AIに相談」の候補の質問", () => {
  test("候補の質問がすべて英訳されている（t(変数) なので上の検査では拾えない）", () => {
    const source = readFileSync(join(process.cwd(), "lib/grandma/shopChat/suggestions.ts"), "utf8");
    const texts = [...source.matchAll(/text: "([^"]+)"/g)].map((match) => match[1]);
    expect(texts.length).toBeGreaterThanOrEqual(6);
    expect(texts.filter((text) => !(text in enUi))).toEqual([]);
  });
});

describe("トップページ（サイト文言の landing.*）", () => {
  test("landing.* の文言すべてに英訳がある", async () => {
    const texts = (await import("@/content/site-copy/texts.json")).default as Record<string, string>;
    const en = (await import("@/content/i18n/en.json")).default as Record<string, string>;
    const keys = Object.keys(texts).filter((key) => key.startsWith("landing."));
    expect(keys.length).toBeGreaterThan(50);
    expect(keys.filter((key) => !en[key])).toEqual([]);
  });

  test("見本の店のカテゴリに英訳がある", async () => {
    const { SAMPLE_SHOP } = await import("@/app/(public)/_landing/content");
    expect(SAMPLE_SHOP.category in enUi).toBe(true);
  });
});

describe("相談APIの定型の返事（お店が見つからない・混んでいる など）", () => {
  test("サーバーが返す知らせ・返事・候補の質問がすべて英訳されている（変数で訳すので上の検査では拾えない）", async () => {
    const source = readFileSync(join(process.cwd(), "app/api/grandma/ask/handler.ts"), "utf8");
    const texts = new Set<string>();
    // buildErrorResponse("code", characters, "知らせ", { errorMessage: "画面の知らせ" })
    for (const match of source.matchAll(/buildErrorResponse\(\s*"[a-z_]+",\s*[^,]+,\s*"([^"]+)"/g)) texts.add(match[1]);
    for (const match of source.matchAll(/errorMessage:\s*"([^"]+)"/g)) texts.add(match[1]);
    for (const match of source.matchAll(/translate\(\s*locale,\s*"([^"]+)"/g)) texts.add(match[1]);
    const { getHelperQuestions } = await import("@/lib/grandma/consultUtils");
    for (const code of ["insufficient_context", "unsupported_request", "no_result", "system_error"] as const) {
      for (const question of getHelperQuestions(code)) texts.add(question);
    }
    expect(texts.size).toBeGreaterThanOrEqual(10);
    expect([...texts].filter((text) => !(text in enUi))).toEqual([]);
  });

  test("知らせを日本語の直書きで返していない（必ず buildErrorResponse か translate を通す）", () => {
    const source = readFileSync(join(process.cwd(), "app/api/grandma/ask/handler.ts"), "utf8");
    // 日本語の文を、訳さずにそのまま reply・text・speakerName へ入れている箇所が無いこと
    const raw = [...source.matchAll(/\b(reply|text|speakerName):\s*"([^"]*[ぁ-んァ-ン一-龥][^"]*)"/g)].map((match) => match[2]);
    expect(raw).toEqual([]);
  });
});
