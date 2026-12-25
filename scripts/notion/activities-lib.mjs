// Notion（一般公開データベース）の recordMap を「取り組み」記事に変換する純粋関数たち。
// 通信は fetch-activities.mjs 側で行い、ここはテストしやすいよう入出力だけにする。

/** Notion DB の列名。Notion 側で列名を変えたらここも合わせる */
export const PROPS = {
  title: "タイトル",
  slug: "スラッグ",
  date: "日付",
  category: "カテゴリ",
  summary: "概要",
  image: "画像",
  note: "補足",
  linkLabel: "外部リンク名",
  linkUrl: "外部リンクURL",
  published: "公開",
};

export const CATEGORIES = ["行政連携", "現地調査", "発表", "受賞"];

/** 見出しがないまま本文が始まったときの見出し */
const DEFAULT_HEADING = "概要";

/** 32桁のIDを Notion API が受け取るハイフン付きの形にそろえる */
export function toUuid(id) {
  const hex = String(id).replace(/-/g, "").match(/[0-9a-f]{32}/i)?.[0];
  if (!hex) throw new Error(`Notion のIDとして読めません: ${id}`);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`.toLowerCase();
}

/** レコードは {value:{value:<本体>, role}} の二重包みのことがあるので、どちらでも本体を返す */
export function unwrap(record) {
  const v = record?.value;
  if (v && typeof v === "object" && v.value && typeof v.value === "object" && "id" in v.value) return v.value;
  return v ?? null;
}

export const getBlock = (recordMap, id) => unwrap(recordMap?.block?.[id]);

/** リッチテキスト → 書式を落としたプレーンテキスト */
export function plain(rich) {
  if (!Array.isArray(rich)) return "";
  return rich
    .map((seg) => (seg?.[0] === "‣" || seg?.[0] === "⁍" ? "" : (seg?.[0] ?? "")))
    .join("");
}

/** リッチテキストの中で最初に付いているリンク（URL列・ファイル列の外部リンク用） */
function firstLink(rich) {
  if (!Array.isArray(rich)) return "";
  for (const seg of rich) {
    for (const d of seg?.[1] ?? []) if (d?.[0] === "a" && typeof d[1] === "string") return d[1];
  }
  return "";
}

function dateOf(rich) {
  if (!Array.isArray(rich)) return "";
  for (const seg of rich) {
    for (const d of seg?.[1] ?? []) if (d?.[0] === "d" && d[1]?.start_date) return d[1].start_date;
  }
  return "";
}

/** 2025-07-15 → 2025年7月15日（既存データと同じ表記にそろえる） */
export function toJapaneseDate(iso) {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
}

/**
 * Google Drive の共有URLは HTML ページなので画像として読めない。
 * 公開ファイルを直接配信する形に直す。
 */
export function driveToImageUrl(url, width = 1600) {
  if (typeof url !== "string") return url;
  const m = url.match(/drive\.google\.com\/(?:file\/d\/([-\w]{20,})|(?:open|uc|thumbnail)\?[^#]*\bid=([-\w]{20,}))/);
  const id = m?.[1] || m?.[2];
  return id ? `https://lh3.googleusercontent.com/d/${id}=w${width}` : url;
}

/** 画像は「/images/... のサイト内パス」か「https の外部URL」だけ受け付ける */
export function normalizeImage(value) {
  const v = String(value ?? "").trim();
  if (!v) return undefined;
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  if (/^https:\/\//.test(v)) return driveToImageUrl(v);
  return undefined;
}

const HEADING_TYPES = new Set(["header", "sub_header", "sub_sub_header"]);
const LIST_TYPES = new Set(["bulleted_list", "numbered_list", "to_do"]);

/** 本文ブロック1つ分のテキスト（子ブロックも含む） */
function blockText(recordMap, id, depth = 0) {
  const b = getBlock(recordMap, id);
  if (!b || depth > 5) return "";
  const p = b.properties ?? {};
  let text = plain(p.title);
  if (LIST_TYPES.has(b.type)) text = `・${text}`;
  if (b.type === "divider" || b.type === "image" || b.type === "page") return "";
  const kids = (b.content ?? [])
    .map((c) => blockText(recordMap, c, depth + 1))
    .filter(Boolean);
  return [text, ...kids].filter(Boolean).join("\n");
}

/**
 * ページ本文 → sections。
 * 見出し（H1〜H3）ごとに区切り、その下の段落・箇条書きを本文としてまとめる。
 */
export function pageToSections(recordMap, pageId) {
  const page = getBlock(recordMap, pageId);
  const sections = [];
  let current = null;
  let prevType = null;
  for (const cid of page?.content ?? []) {
    const b = getBlock(recordMap, cid);
    if (!b) continue;
    if (HEADING_TYPES.has(b.type)) {
      current = { heading: plain(b.properties?.title).trim(), lines: [] };
      if (current.heading) sections.push(current);
      prevType = b.type;
      continue;
    }
    const text = blockText(recordMap, cid).trim();
    if (!text) continue;
    if (!current) {
      current = { heading: DEFAULT_HEADING, lines: [] };
      sections.push(current);
    }
    // 箇条書きが続くときは1行ずつ、段落どうしは空行で区切る
    const sep = current.lines.length === 0 ? "" : LIST_TYPES.has(b.type) && LIST_TYPES.has(prevType) ? "\n" : "\n\n";
    current.lines.push(sep + text);
    prevType = b.type;
  }
  return sections
    .map((s) => ({ heading: s.heading, body: s.lines.join("").trim() }))
    .filter((s) => s.body);
}

/** 列名 → 列ID の対応表 */
export function propIdsOf(schema) {
  const ids = {};
  for (const [pid, def] of Object.entries(schema ?? {})) ids[def.name] = pid;
  return ids;
}

/**
 * DB の1行（＝1記事）を ActivityItem の形にする。
 * 公開されていない・必須項目が欠けている行は { skip: 理由 } を返す。
 */
export function rowToActivity(recordMap, rowId, schema) {
  const row = getBlock(recordMap, rowId);
  if (!row) return { skip: "行が読めません" };
  const ids = propIdsOf(schema);
  const props = row.properties ?? {};
  const raw = (name) => props[ids[name]];
  const text = (name) => plain(raw(name)).trim();

  if (ids[PROPS.published] && text(PROPS.published) !== "Yes") return { skip: "非公開" };

  const title = text(PROPS.title);
  const slug = text(PROPS.slug);
  const date = toJapaneseDate(dateOf(raw(PROPS.date)));
  const category = text(PROPS.category);
  const summary = text(PROPS.summary);

  if (!title) return { skip: "タイトルが空" };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return { skip: `スラッグが不正（英小文字・数字・ハイフンのみ）: "${slug}"` };
  if (!date) return { skip: "日付が空" };
  if (!CATEGORIES.includes(category)) return { skip: `カテゴリが不正: "${category}"` };
  if (!summary) return { skip: "概要が空" };

  const sections = pageToSections(recordMap, rowId);
  if (sections.length === 0) return { skip: "本文が空" };

  const activity = { slug, date, title, category, summary, sections };

  const image = normalizeImage(firstLink(raw(PROPS.image)) || text(PROPS.image));
  if (image) activity.image = image;
  const note = text(PROPS.note);
  if (note) activity.note = note;
  const href = (firstLink(raw(PROPS.linkUrl)) || text(PROPS.linkUrl)).trim();
  if (/^https:\/\//.test(href)) {
    activity.externalLink = { label: text(PROPS.linkLabel) || "関連リンクを見る", href };
  }
  return { activity };
}

/**
 * 取り込み結果を反映してよいかの安全確認。
 * Notion 側の設定ミスなどで記事が急に消えるのを防ぐ（既存の記事数の半分を下回ったら反映しない）。
 */
export function checkSafeToApply(activities, existingCount, minRatio = 0.5) {
  if (activities.length === 0) return "公開記事が0件です";
  const slugs = new Set();
  for (const a of activities) {
    if (slugs.has(a.slug)) return `スラッグが重複しています: ${a.slug}`;
    slugs.add(a.slug);
  }
  const min = Math.max(1, Math.ceil(existingCount * minRatio));
  if (existingCount > 0 && activities.length < min) {
    return `公開記事が急減しました: ${existingCount}件 → ${activities.length}件（下限 ${min}件）`;
  }
  return null;
}
