import { expect, it } from "vitest";
import { newDependencies } from "./rules.mjs";

const source = (code: string) => new Map([["lib/data/index.ts", code]]);

it("共通コードへの参照と画面側の型だけの参照を許す", () => {
  const valid = source("import '@/lib/common'; import { type P } from '@/app/view'; export type { Q } from '../../app/other';");
  expect(newDependencies(new Map(), valid)).toEqual([]);
});

it("既存の逆依存を許し、追加した相対パスの再公開をファイルと理由付きで報告する", () => {
  const existing = "import '@/app/old';";
  const changed = source(existing + "export { run } from '../../app/new';");
  expect(newDependencies(source(existing), changed)).toEqual([
    "共通ライブラリから画面コードへの実行時依存: lib/data/index.ts → app/new",
  ]);
});
