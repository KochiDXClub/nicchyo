import { describe, expect, it } from "vitest";
import { buildItineraryLanguageInstruction, buildLanguageInstruction } from "./languageRules";

describe("languageRules", () => {
  it("日本語のページでは日本語で答え、日本語以外で聞かれたときだけその言語で答える（#1425）", () => {
    const ja = buildLanguageInstruction("ja");
    expect(ja).toContain("Reply in Japanese as usual");
    expect(ja).toContain("clearly written in a language other than Japanese, reply in that language");
    expect(ja).toContain("do not imitate the Tosa dialect");
    expect(ja).toContain("The JSON keys, speakerId values, and shop IDs must stay exactly as specified");
  });

  it("旅程プランは日本語のとき何も足さない", () => {
    expect(buildItineraryLanguageInstruction("ja")).toBe("");
  });

  it("英語のときは英語で返す指示と、JSON契約を守る指示を含む", () => {
    expect(buildLanguageInstruction("en")).toContain("Reply in English");
    expect(buildLanguageInstruction("en")).toContain("reply in that language instead");
    expect(buildItineraryLanguageInstruction("en")).toContain("id and name exactly as given");
  });
});
