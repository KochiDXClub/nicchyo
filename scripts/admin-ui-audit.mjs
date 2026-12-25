#!/usr/bin/env node
/**
 * 管理画面の見た目の作りを数える（docs/ADMIN_UI.md）。
 *
 * `npm run code-health` はリポジトリ全体を見る。こちらは管理画面
 * （app/(public)/admin と components/admin）だけを対象に、
 * 「共通の外枠・部品を使っているか」「その場で書いた見た目がどれだけ残っているか」を数える。
 *
 *   node scripts/admin-ui-audit.mjs            # 表を出す
 *   node scripts/admin-ui-audit.mjs --json     # JSON で出す（前後比較用）
 *   node scripts/admin-ui-audit.mjs --files    # ファイルごとの内訳も出す
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const TARGETS = ["app/(public)/admin", "components/admin"];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) out.push(p);
  }
  return out;
}

const files = TARGETS.flatMap((t) => walk(join(ROOT, t))).map((p) => ({
  path: relative(ROOT, p),
  text: readFileSync(p, "utf8"),
}));

const count = (text, re) => (text.match(re) ?? []).length;

/** その場で書いた見た目（少ないほど良い） */
const ADHOC = {
  slateGray: /\b(?:text|bg|border|ring|divide|from|to|via|placeholder|fill|stroke)-(?:slate|gray|zinc|neutral|stone)-\d{2,3}\b/g,
  rawPalette:
    /\b(?:text|bg|border|ring|divide|from|to|via)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g,
  rawHex: /#[0-9a-fA-F]{3,8}\b(?=["'`\s;),\]])/g,
  roundedLiteral: /\brounded(?:-[trbl]{1,2})?-(?:sm|md|lg|xl|2xl|3xl|\[[^\]]+\])(?![\w-])/g,
  arbitraryText: /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/g,
  arbitraryOther: /\b(?:w|h|min-w|min-h|max-w|max-h|p[xytrbl]?|m[xytrbl]?|gap|top|left|right|bottom|tracking|leading)-\[[^\]]+\]/g,
  inlineStyle: /\bstyle=\{\{/g,
  fixedInset: /\bfixed inset-0\b/g,
  rawButton: /<button\b/g,
  rawField: /<(?:input|select|textarea)\b[^>]*className=/g,
  rawCard: /\brounded-(?:xl|2xl|lg)\b[^"'`]*\b(?:border|ring-1)\b[^"'`]*\bbg-white\b|\bbg-white\b[^"'`]*\brounded-(?:xl|2xl|lg)\b/g,
  smallTap: /\b(?:h-[5-8]|py-0\.5|py-1)\b[^"'`]*\b(?:rounded|px-)/g,
};

/** 共通部品を使っている数（多いほど良い） */
const SHARED = {
  adminShell: /<(?:AdminLayout|AdminPage)\b/g,
  pageHeader: /<(?:AdminPageHeader|AdminPage)\b/g,
  uiButton: /<(?:Button|LoadingButton|AdminButton)\b|(?:buttonClass|adminButtonClass)\(/g,
  uiSurface: /<(?:Surface|AdminSection|AdminPanel|AdminToolbar|AdminCard)\b/g,
  uiField: /<(?:AdminField|AdminInput|AdminSelect|AdminTextarea|AdminCheckbox|TextInput|SelectInput|TextArea|FieldLabel)\b|adminInputClass\(/g,
  uiNotice: /<(?:AdminNotice|Notice)\b/g,
};

/**
 * 共通部品そのもの（docs/ADMIN_UI.md の「部品」）。中身で素の <button> や色を使うのは当然なので、
 * 「その場で書いた見た目」には数えない。
 */
const KIT_FILES = new Set(
  [
    "AdminPage.tsx",
    "AdminPageHeader.tsx",
    "AdminSection.tsx",
    "AdminButton.tsx",
    "AdminField.tsx",
    "AdminNotice.tsx",
    "AdminList.tsx",
    "AdminLoadingState.tsx",
    "AdminTabs.tsx",
    "InboxTabs.tsx",
  ].map((n) => `components/admin/${n}`)
);

function measure(text, path) {
  const row = {};
  const isKit = KIT_FILES.has(path);
  for (const [k, re] of Object.entries(ADHOC)) row[k] = isKit ? 0 : count(text, re);
  for (const [k, re] of Object.entries(SHARED)) row[k] = count(text, re);
  return row;
}

const perFile = files.map((f) => ({ path: f.path, ...measure(f.text, f.path) }));
const total = {};
for (const r of perFile) for (const [k, v] of Object.entries(r)) if (k !== "path") total[k] = (total[k] ?? 0) + v;

// ページ単位の指標：page.tsx（と layout.tsx を除く client ページ）が共通の外枠・見出しを使っているか
const pageFiles = files.filter((f) => /\/page\.tsx$/.test(f.path) && !/redirect\(/.test(f.text.slice(0, 400)));
const pageStats = pageFiles.map((f) => {
  // ページ本体が別ファイルの Client に任せているときは、そのファイルも見る
  const dir = f.path.replace(/\/page\.tsx$/, "");
  const siblings = files.filter((g) => g.path.startsWith(dir + "/") && g.path !== f.path && !g.path.slice(dir.length + 1).includes("/"));
  const text = f.text + siblings.map((s) => s.text).join("\n");
  return {
    path: f.path,
    shell: /<(?:AdminLayout|AdminPage)\b/.test(text),
    header: /<(?:AdminPageHeader|AdminPage)\b/.test(text),
    maxW: [...new Set(text.match(/\bmax-w-(?:\w+|\[[^\]]+\])/g) ?? [])],
  };
});
const containerWidths = new Set(pageStats.flatMap((p) => p.maxW));

const summary = {
  files: files.length,
  pages: pageStats.length,
  pagesWithShell: pageStats.filter((p) => p.shell).length,
  pagesWithHeader: pageStats.filter((p) => p.header).length,
  distinctMaxWidths: containerWidths.size,
  ...total,
};
summary.adhocTotal = Object.keys(ADHOC).reduce((s, k) => s + total[k], 0);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ summary, perFile, pageStats }, null, 2));
} else {
  const label = {
    files: "対象ファイル",
    pages: "ページ",
    pagesWithShell: "共通の外枠を使うページ",
    pagesWithHeader: "共通の見出しを使うページ",
    distinctMaxWidths: "max-w の種類（ばらつき）",
    slateGray: "slate/gray 系の色",
    rawPalette: "パレット直書きの色（red-500 など）",
    rawHex: "生の hex",
    roundedLiteral: "角丸の直書き",
    arbitraryText: "文字サイズの直書き（text-[13px]）",
    arbitraryOther: "その他の任意値（w-[..] など）",
    inlineStyle: "インライン style",
    fixedInset: "モーダルの個別実装（fixed inset-0）",
    rawButton: "素の <button>",
    rawField: "素の入力欄（クラス直書き）",
    rawCard: "手書きのカード（白地＋角丸＋枠）",
    smallTap: "小さい押し場所の候補（h-8 以下など）",
    adhocTotal: "その場で書いた見た目の合計",
    adminShell: "共通の外枠",
    pageHeader: "共通の見出し",
    uiButton: "共通ボタン",
    uiSurface: "共通の面（Surface/AdminSection）",
    uiField: "共通の入力欄",
    uiNotice: "共通のお知らせ枠",
  };
  for (const [k, v] of Object.entries(summary)) console.log(`${(label[k] ?? k).padEnd(28, "　")}\t${v}`);
  if (process.argv.includes("--files")) {
    console.log("\n--- ページ ---");
    for (const p of pageStats) console.log(`${p.shell ? "✓" : "✗"}${p.header ? "✓" : "✗"} ${p.path}  ${p.maxW.join(" ")}`);
    console.log("\n--- その場の見た目が多いファイル ---");
    perFile
      .map((r) => ({ path: r.path, n: Object.keys(ADHOC).reduce((s, k) => s + r[k], 0) }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 30)
      .forEach((r) => console.log(`${String(r.n).padStart(4)}  ${r.path}`));
  }
}
