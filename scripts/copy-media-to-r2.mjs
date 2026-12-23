/**
 * Supabase Storage の既存の画像を R2 へコピーし、DB の参照を書き換える。手順は docs/OBJECT_STORAGE.md。
 *
 *   npm run media:copy-to-r2                       確認だけ（何も書かない）
 *   npm run media:copy-to-r2 -- --copy             R2 へコピーする（DB は変えない）
 *   npm run media:copy-to-r2 -- --rewrite          コピーして、DB の参照を R2 に書き換える
 *   npm run media:copy-to-r2 -- --rollback <記録>  --rewrite の記録を使って、DB の参照を元に戻す
 *
 * Supabase のファイルは消さない。何度実行しても同じ結果になる（途中で止まったら、もう一度実行すればよい）。
 */
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { IMAGE_EXT, sniffImageType } from "../lib/admin/imageSniff.ts";
import { privateMediaKeys, publicMediaKeys } from "../lib/objectStorage/keys.ts";
import { R2Storage, readR2Config } from "../lib/objectStorage/r2.server.ts";
import { toStoreThumbUrl } from "../lib/shopImages.ts";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const STORE_MAIN = new RegExp(`^(${UUID})/store-main\\.[a-z0-9]+$`, "i");
const PRODUCT = new RegExp(`^(${UUID})/product-[0-9a-f-]+\\.[a-z0-9]+$`, "i");
const EVENT = new RegExp(`^market-events/(\\d{13})-(${UUID})\\.[a-z0-9]+$`, "i");
const AVATAR = new RegExp(`^(${UUID})/[^/]+$`, "i");
const INQUIRY = new RegExp(`^(${UUID})/inquiries/([a-z0-9_-]+)\\.(webp|png|jpe?g)$`, "i");
const INQUIRY_PREFIX = "inquiry-image:";
const R2_PRIVATE_PREFIX = "private-media:";
const STORY_PREFIX = "/api/stories/media/";
const STORAGE_PATH = "/storage/v1/object/public/";
const PAGE = 500;
/** listUsers が1回に返す件数の上限（lib/auth/listAllUsers.ts と同じ） */
const USER_PAGE = 200;

/** このスクリプトが移さない列。Supabase の画像を指す行があれば件数だけ知らせる（元のファイルを消す前に見つけるため） */
const WATCHED_COLUMNS = [
  ["map_landmarks", ["key"], "image_url"],
  ["map_landmarks", ["key"], "photo_url"],
  ["map_people_illustrations", ["id"], "image_url"],
  ["knowledge_entries", ["id"], "image_url"],
];

const sha256 = (...parts) => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex");
};
/** 版。アプリの contentVersion（lib/objectStorage/storeImages.server.ts）と同じ、中身の SHA-256 の先頭16文字 */
const versionOf = (...parts) => sha256(...parts).slice(0, 16);

function check(result, what) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/** column が空でない行をすべて読む。keys は主キーの列（並び順を決め、ページの境目で行を落とさない） */
async function selectAll(db, table, keys, column, extra = []) {
  const rows = [];
  for (;;) {
    let query = db.from(table).select([...keys, column, ...extra].join(", ")).not(column, "is", null);
    for (const key of keys) query = query.order(key);
    const page = check(await query.range(rows.length, rows.length + PAGE - 1), `${table} を読めません`);
    rows.push(...page);
    if (page.length === 0) return rows;
  }
}

async function listAllUsers(db) {
  const users = [];
  for (let page = 1; ; page += 1) {
    const { users: batch } = check(await db.auth.admin.listUsers({ page, perPage: USER_PAGE }), "利用者を読めません");
    if (batch.length === 0) return users;
    users.push(...batch);
  }
}

/** 自分のプロジェクトの公開 URL なら、バケットの中のパスを返す */
function publicPath(value, supabaseUrl, bucket) {
  try {
    const url = new URL(value);
    const prefix = `${STORAGE_PATH}${bucket}/`;
    if (url.origin !== new URL(supabaseUrl).origin || !url.pathname.startsWith(prefix)) return null;
    return decodeURIComponent(url.pathname.slice(prefix.length));
  } catch {
    return null;
  }
}

/** 参照を1件ずつ、共通の形（どこから読み、どのキーに置き、どう書き換えるか）にそろえる */
async function collectReferences(db, r2, supabaseUrl) {
  const refs = [];

  const addPublic = async ({ kind, table, keys = ["id"], column = "image_url", extra = [], pattern, ownerColumn = null, keyOf }) => {
    for (const row of await selectAll(db, table, keys, column, extra)) {
      const from = row[column];
      const where = Object.fromEntries(keys.map((key) => [key, row[key]]));
      const base = { kind, table, where, column, from };
      if (r2.publicKeyFromUrl(from)) refs.push({ ...base, state: "done" });
      else {
        const path = publicPath(from, supabaseUrl, "vendor-images");
        const match = path === null ? null : pattern.exec(path);
        const owned = match && (ownerColumn === null || match[1].toLowerCase() === row[ownerColumn]);
        refs.push(owned ? { ...base, state: "todo", bucket: "vendor-images", path, keyOf: keyOf(row, match) } : { ...base, state: "unknown" });
      }
    }
  };

  await addPublic({
    kind: "store",
    table: "vendors",
    column: "shop_image_url",
    pattern: STORE_MAIN,
    ownerColumn: "id",
    keyOf: (row) => (version, ext) => publicMediaKeys.storeImage(row.id, "main", version, ext),
  });
  // 看板商品の名前を変えたとき、別の商品の写真を指していることがある。キーは今指している行の商品 ID で作り、行ごとに持たせる
  await addPublic({
    kind: "product",
    table: "products",
    extra: ["vendor_id"],
    pattern: PRODUCT,
    ownerColumn: "vendor_id",
    keyOf: (row) => (version, ext) => publicMediaKeys.productImage(row.vendor_id, row.id, version, ext),
  });
  const event = {
    kind: "event",
    pattern: EVENT,
    keyOf: (_row, match) => (_version, ext) =>
      publicMediaKeys.eventImage(new Date(Number(match[1])).getUTCFullYear(), match[2], ext),
  };
  await addPublic({ ...event, table: "market_events" });
  await addPublic({ ...event, table: "market_days", keys: ["market_id", "market_date"] });

  for (const user of await listAllUsers(db)) {
    const from = user.user_metadata?.avatarUrl;
    if (typeof from !== "string" || !from) continue;
    const base = { kind: "avatar", table: "auth.users", where: { id: user.id }, column: "avatarUrl", from };
    const path = publicPath(from, supabaseUrl, "user-avatars");
    if (r2.publicKeyFromUrl(from)) refs.push({ ...base, state: "done" });
    else if (path && AVATAR.exec(path)?.[1].toLowerCase() === user.id) {
      refs.push({ ...base, state: "todo", bucket: "user-avatars", path, keyOf: (version, ext) => publicMediaKeys.avatar(user.id, version, ext) });
    } else refs.push({ ...base, state: "unknown" });
  }

  for (const row of await selectAll(db, "vendor_inquiries", ["id"], "image_url", ["vendor_id"])) {
    const from = row.image_url;
    const base = { kind: "inquiry", table: "vendor_inquiries", where: { id: row.id }, column: "image_url", from };
    const path = from.startsWith(INQUIRY_PREFIX) ? from.slice(INQUIRY_PREFIX.length) : null;
    const match = path && INQUIRY.exec(path);
    if (from.startsWith(R2_PRIVATE_PREFIX)) refs.push({ ...base, state: "done" });
    else if (match && match[1].toLowerCase() === row.vendor_id) {
      // 古いファイル名は時刻なので、R2 のキーに使う UUID をパスから決める（何度実行しても同じになる）
      const id = new RegExp(`^${UUID}$`, "i").test(match[2])
        ? match[2]
        : sha256(path).slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
      refs.push({ ...base, state: "todo", bucket: "vendor-inquiry-images", path, keyOf: () => privateMediaKeys.inquiryImage(row.vendor_id, id, "webp") });
    } else refs.push({ ...base, state: "unknown" });
  }

  // 近況は DB の参照（/api/stories/media/{投稿}）を変えない。配信が R2 を先に見る
  for (const row of await selectAll(db, "vendor_contents", ["id"], "image_url", ["vendor_id"])) {
    const base = { kind: "story", table: "vendor_contents", where: { id: row.id }, column: "image_url", from: row.image_url };
    if (row.image_url === `${STORY_PREFIX}${row.id}`) {
      refs.push({ ...base, state: "todo", bucket: "story-archive-images", path: `${row.vendor_id}/${row.id}`, keyOf: () => privateMediaKeys.storyImage(row.vendor_id, row.id) });
    } else refs.push({ ...base, state: "unknown" });
  }
  return refs;
}

async function download(db, bucket, path) {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/** まだ同じ中身が無ければ置き、読み直して一致を確かめる。別の中身があるときは上書きしない */
async function putVerified(r2, bucket, key, bytes, contentType) {
  const existing = await r2.get(bucket, key);
  if (!existing) await r2.put(bucket, key, bytes, { contentType, ifNoneMatch: true });
  const stored = existing ?? (await r2.get(bucket, key));
  if (!stored || sha256(new Uint8Array(await stored.body.arrayBuffer())) !== sha256(bytes)) {
    throw new Error("R2 に置いたファイルが元と一致しません");
  }
  return existing ? "already" : "copied";
}

/**
 * 参照が from のままのときだけ to に変える。変えられたら true。
 * アイコンだけは、認証の API に条件つきの更新が無いので、直前に読んで比べる。読んでから書くまでの一瞬に
 * 本人が写真を変えると前の写真に戻る（手順書のとおり、利用の少ない時間に実行する）
 */
async function replaceReference(db, { table, where, column }, from, to) {
  if (table === "auth.users") {
    const { user } = check(await db.auth.admin.getUserById(where.id), "利用者を読めません");
    if (user.user_metadata?.avatarUrl !== from) return false;
    check(await db.auth.admin.updateUserById(where.id, { user_metadata: { avatarUrl: to } }), "利用者を更新できません");
    return true;
  }
  const rows = check(await db.from(table).update({ [column]: to }).match({ ...where, [column]: from }).select(column), `${table} を更新できません`);
  return rows.length === 1;
}

/**
 * mode: "dry-run" | "copy" | "rewrite"。
 * record は、参照を書き換える直前に呼ぶ（元に戻すための記録）。report は、対応が要る行を1件ずつ知らせる。
 *
 * @param {any} db
 * @param {any} r2
 * @param {{ supabaseUrl: string, mode?: string, record?: (entry: any) => void, report?: (line: string) => void }} options
 */
export async function copyMediaToR2(db, r2, { supabaseUrl, mode = "dry-run", record = () => {}, report = () => {} }) {
  /** @type {Record<string, Record<string, number>>} */
  const summary = {};
  const count = (kind, name) => {
    summary[kind] ??= { todo: 0, done: 0, unknown: 0, missing: 0, noThumb: 0, copied: 0, already: 0, rewritten: 0, changed: 0, failed: 0 };
    summary[kind][name] += 1;
  };

  for (const ref of await collectReferences(db, r2, supabaseUrl)) {
    const label = `${ref.kind} ${ref.table} ${Object.values(ref.where).join(" ")}`;
    count(ref.kind, ref.state);
    if (ref.state === "unknown") report(`対象外の参照: ${label}`);
    if (ref.state !== "todo") continue;
    try {
      let bytes = await download(db, ref.bucket, ref.path);
      if (!bytes) {
        count(ref.kind, "missing");
        report(`元のファイルが読めない: ${label}`);
        continue;
      }
      let type = sniffImageType(bytes);
      if (!type) throw new Error("画像の形式が分かりません");
      // 連絡の画像は、R2 では WebP だけを受け付ける（lib/vendorInquiries/imageStorage.ts）
      if (ref.kind === "inquiry" && type !== "image/webp") {
        bytes = new Uint8Array(await sharp(bytes).rotate().webp({ quality: 82 }).toBuffer());
        type = "image/webp";
      }
      const thumb = ref.kind === "store" ? await download(db, ref.bucket, toStoreThumbUrl(ref.path)) : null;
      if (ref.kind === "store" && !thumb) count(ref.kind, "noThumb");
      if (mode === "dry-run") continue;

      const target = ref.kind === "inquiry" || ref.kind === "story" ? "private" : "public";
      const key = ref.keyOf(thumb ? versionOf(bytes, thumb) : versionOf(bytes), IMAGE_EXT[type]);
      if (thumb) await putVerified(r2, target, toStoreThumbUrl(key), thumb, "image/webp");
      count(ref.kind, await putVerified(r2, target, key, bytes, type));
      if (mode !== "rewrite" || ref.kind === "story") continue;

      const to = target === "public" ? r2.publicUrl(key) : `${R2_PRIVATE_PREFIX}${key}`;
      record({ table: ref.table, where: ref.where, column: ref.column, from: ref.from, to });
      if (await replaceReference(db, ref, ref.from, to)) count(ref.kind, "rewritten");
      else {
        count(ref.kind, "changed");
        report(`実行中に写真が変わったので書き換えなかった: ${label}`);
      }
    } catch (error) {
      count(ref.kind, "failed");
      report(`失敗: ${label}: ${error instanceof Error ? error.message : error}`);
    }
  }

  const watched = {};
  for (const [table, keys, column] of WATCHED_COLUMNS) {
    const rows = await selectAll(db, table, keys, column);
    watched[`${table}.${column}`] = rows.filter((row) => row[column].includes("/storage/v1/object/")).length;
  }
  return { mode, summary, watched };
}

/** --rewrite の記録を逆にたどり、参照を元に戻す。そのあとに変わった参照は触らない */
export async function rollbackReferences(db, entries) {
  const result = { restored: 0, skipped: 0 };
  for (const entry of [...entries].reverse()) {
    if (await replaceReference(db, entry, entry.to, entry.from)) result.restored += 1;
    else result.skipped += 1;
  }
  return result;
}

async function main(args) {
  const known = new Set(["--copy", "--rewrite", "--rollback"]);
  const rollbackAt = args.indexOf("--rollback");
  const rollbackFile = rollbackAt >= 0 ? args[rollbackAt + 1] : null;
  if (args.some((arg, index) => !known.has(arg) && !(rollbackAt >= 0 && index === rollbackAt + 1)) || (rollbackAt >= 0 && (!rollbackFile || args.length !== 2))) {
    throw new Error("使い方: [--copy | --rewrite | --rollback <記録ファイル>]");
  }
  const mode = args.includes("--rewrite") ? "rewrite" : args.includes("--copy") ? "copy" : "dry-run";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error("NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY が要ります");
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`Supabase: ${new URL(supabaseUrl).host}`);

  if (rollbackFile) {
    const entries = readFileSync(rollbackFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
    console.log(JSON.stringify(await rollbackReferences(db, entries)));
    return;
  }

  if (mode === "rewrite" && !process.env.R2_PUBLIC_BASE_URL) throw new Error("--rewrite には R2_PUBLIC_BASE_URL（配信ドメイン）が要ります");
  // 確認とコピーは、配信ドメインを決める前でもできる
  const config = readR2Config({ ...process.env, R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL || "https://media.invalid" });
  if (!config) throw new Error("R2_* の環境変数がそろっていません（.env.example を参照）");
  console.log(`R2: ${config.buckets.public} / ${config.buckets.private}（${mode}）`);

  let logFile = null;
  const result = await copyMediaToR2(db, new R2Storage(config), {
    supabaseUrl,
    mode,
    report: (line) => console.warn(line),
    record: (entry) => {
      if (!logFile) {
        mkdirSync(".r2-copy", { recursive: true });
        logFile = `.r2-copy/rewrite-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`;
      }
      appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
    },
  });
  console.table(result.summary);
  console.log("移さない列が Supabase の画像を指している件数:", result.watched);
  if (logFile) console.log(`書き換えの記録: ${logFile}（--rollback に渡すと元に戻せる。消さずに保管する）`);
  if (Object.values(result.summary).some((row) => row.failed > 0)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
