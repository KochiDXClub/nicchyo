import { describe, expect, it } from "vitest";
import { findMissingPaths } from "./check-doc-paths.mjs";

const existing = new Set(["lib/a.ts", "app/(public)/map/config/x.ts", "app/"]);
const exists = (p: string) => existing.has(p);

describe("findMissingPaths", () => {
  it("インラインコードの、実在しないパスを行番号付きで返す", () => {
    const text = "説明\n`lib/a.ts` と `lib/missing.ts`\n`app/`";
    expect(findMissingPaths(text, exists)).toEqual([{ line: 2, path: "lib/missing.ts" }]);
  });

  it("行番号・見出しを外し、例や URL らしいもの・対象外の先頭は見ない", () => {
    const text = "`lib/a.ts:10-20` `lib/a.ts#x` `lib/*.ts` `lib/<id>.ts` `/map?shop=1` `docs/x.md`";
    expect(findMissingPaths(text, exists)).toEqual([]);
  });

  it("コードブロックの中と、doc-path-ignore の行は見ない", () => {
    const text = "```\n`lib/missing.ts`\n```\n`lib/gone.ts` は削除済み <!-- doc-path-ignore -->";
    expect(findMissingPaths(text, exists)).toEqual([]);
  });

  it("doc-path-base があれば、そこからの相対パスとしても探す", () => {
    const text = "<!-- doc-path-base: app/(public)/map/ -->\n`config/x.ts` `config/y.ts`";
    expect(findMissingPaths(text, exists)).toEqual([{ line: 2, path: "config/y.ts" }]);
  });
});
