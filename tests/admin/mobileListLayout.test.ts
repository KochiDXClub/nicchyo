import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * 管理画面をスマホで開いたとき、一覧が小さな箱に閉じ込められて見えなくならないための見張り。
 *
 * 画面の高さで決め打ちした箱（h-[100dvh]・h-screen・max-h-[40dvh] など）は、
 * スマホでは上の操作の段に高さを取られ、一覧がほんの数ミリしか残らなくなる（店舗管理・ユーザー管理で起きた）。
 * こうした高さは `sm:` などの幅の前置きを付けて PC 幅だけに効かせ、スマホでは画面全体を1つのスクロールにする。
 * docs/ADMIN_UI.md「スマホの一覧」も参照。
 */

const ROOTS = ["app/(public)/admin", "components/admin"];

/** 前置きなしで使ってよい場所と、その理由 */
const ALLOWED: Record<string, string> = {
  // 開いたときだけ重なって出るメニュー。一覧ではない
  "components/admin/PillSelect.tsx": "max-h-[60vh]",
  // 表の高さの上限の既定値。スマホでカードに切り替える一覧（mobileCard）では表は隠れる
  "components/admin/AdminDataTable.tsx": "max-h-[70vh]",
};

const VIEWPORT_HEIGHT_CLASS = /(?<![\w:-])(?:h|max-h)-(?:screen|\[\d+d?vh\]|\[calc\([^\]]*vh[^\]]*\)\])/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("管理画面のスマホ表示", () => {
  it("画面の高さで決め打ちした箱は、PC 幅だけに効かせる（sm: などの前置きを付ける）", () => {
    const root = process.cwd();
    const offenders = ROOTS.flatMap((dir) => sourceFiles(join(root, dir))).flatMap((file) => {
      const rel = relative(root, file);
      const found = readFileSync(file, "utf8").match(VIEWPORT_HEIGHT_CLASS) ?? [];
      return found.filter((cls) => ALLOWED[rel] !== cls).map((cls) => `${rel}: ${cls}`);
    });
    expect(offenders).toEqual([]);
  });

  it("見張りの正規表現は、前置きなしだけを拾う", () => {
    const hits = (text: string) => text.match(VIEWPORT_HEIGHT_CLASS) ?? [];
    expect(hits('className="flex h-[100dvh] flex-col"')).toEqual(["h-[100dvh]"]);
    expect(hits('className="mb-3 max-h-[40dvh] overflow-y-auto"')).toEqual(["max-h-[40dvh]"]);
    expect(hits('className="sm:flex sm:h-[100dvh] sm:max-h-[40dvh]"')).toEqual([]);
    expect(hits('className="min-h-screen"')).toEqual([]);
  });
});
