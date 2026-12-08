#!/usr/bin/env node
/**
 * docs/ の Markdown に書かれたファイルパスが実在するか確かめる（#511）。
 *
 * - 対象: 本文中のインラインコード（`...`）のうち、app/ lib/ components/ config/ scripts/ supabase/ で始まるもの
 *   （コードブロック ``` の中は見ない）
 * - 末尾の `:行番号` と `#見出し` は外して確かめる。空白・ワイルドカード・<> {} ? = ... を含むものは例や URL とみなし見ない
 * - 例外の書き方:
 *   - その行に `<!-- doc-path-ignore -->` を書くと、その行は見ない（「削除済み」「置いていない」と説明する行など）
 *   - ファイルのどこかに `<!-- doc-path-base: app/(public)/map/ -->` と書くと、ルートで見つからないパスを
 *     そのディレクトリからの相対パスとしても探す（地図のドキュメントは `config/...` `components/...` と短く書くため）
 *
 * 使い方: node scripts/check-doc-paths.mjs   （見つからないパスがあれば一覧を出して exit 1）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOTS = ["app/", "lib/", "components/", "config/", "scripts/", "supabase/"];
const SKIP = /[\s*<>{}?=]|\.\.\./;

function listMarkdown(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listMarkdown(full);
    return entry.name.endsWith(".md") ? [full] : [];
  });
}

/**
 * @param {string} text
 * @param {(path: string) => boolean} [exists]
 * @returns {{ line: number; path: string }[]}
 */
export function findMissingPaths(text, exists = (p) => fs.existsSync(p)) {
  const bases = [...text.matchAll(/<!--\s*doc-path-base:\s*(\S+?)\s*-->/g)].map((m) => m[1].replace(/\/?$/, "/"));
  const missing = [];
  let inFence = false;
  text.split("\n").forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence || line.includes("<!-- doc-path-ignore -->")) return;
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      const raw = match[1].trim();
      if (!ROOTS.some((root) => raw.startsWith(root))) continue;
      const candidate = raw.replace(/:\d+(-\d+)?$/, "").replace(/#.*$/, "");
      if (SKIP.test(candidate)) continue;
      if ([candidate, ...bases.map((base) => base + candidate)].some((p) => exists(p))) continue;
      missing.push({ line: index + 1, path: candidate });
    }
  });
  return missing;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let count = 0;
  for (const file of listMarkdown("docs").sort()) {
    for (const { line, path: p } of findMissingPaths(fs.readFileSync(file, "utf8"))) {
      console.log(`${file}:${line}: \`${p}\` が見つかりません`);
      count += 1;
    }
  }
  if (count > 0) {
    console.log(
      `\n${count} 件のパスが見つかりませんでした。パスを直すか、意図して書いている行には <!-- doc-path-ignore --> を付けてください（scripts/check-doc-paths.mjs）。`,
    );
    process.exit(1);
  }
  console.log("docs/ のファイルパスはすべて見つかりました。");
}
