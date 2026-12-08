// ビルド前（prebuild）に、一般公開した Notion データベースから「取り組み」記事を取得し
// content/activities.json を書き換える。ページはこの JSON から静的生成（SSG）される。
//
// - APIキーは使わない。Notion の「Web公開」で発行される <サブドメイン>.notion.site の
//   公開API（匿名で読める）を使う。編集権限は Notion 側で絞る。
// - NOTION_ACTIVITIES_ID が未設定なら何もしない（ローカル開発・CI はそのまま動く）。
// - 取得失敗・0件・急減のときは JSON を書き換えない（ビルドを壊さず、前回の内容で出す）。
//
// 環境変数:
//   NOTION_ACTIVITIES_ID      … 取り組みDBのページID（URL の 32桁）
//   NOTION_PUBLIC_DOMAIN      … 公開サイトのドメイン（例: xxxx.notion.site）
//   NOTION_ACTIVITIES_MIN_RATIO … 既存件数に対する下限割合（既定 0.5）
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSafeToApply, getBlock, rowToActivity, toUuid, unwrap } from "./activities-lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_FILE = resolve(ROOT, "content/activities.json");
const TAG = "[notion:activities]";

const DB_ID = process.env.NOTION_ACTIVITIES_ID?.trim();
const DOMAIN = process.env.NOTION_PUBLIC_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
const MIN_RATIO = Number(process.env.NOTION_ACTIVITIES_MIN_RATIO || "0.5");
const TIMEOUT_MS = 20_000;

async function call(endpoint, body) {
  const res = await fetch(`https://${DOMAIN}/api/v3/${endpoint}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${endpoint} が HTTP ${res.status} を返しました`);
  return res.json();
}

function merge(target, source) {
  for (const [table, records] of Object.entries(source ?? {})) {
    target[table] = { ...(target[table] ?? {}), ...records };
  }
  return target;
}

/** ページ（とその本文ブロック）をまとめて読む */
async function loadPage(pageId) {
  const recordMap = {};
  let cursor = { stack: [] };
  for (let chunkNumber = 0; chunkNumber < 20; chunkNumber++) {
    const r = await call("loadPageChunk", { pageId, limit: 100, cursor, chunkNumber, verticalColumns: false });
    merge(recordMap, r.recordMap);
    cursor = r.cursor;
    if (!cursor?.stack?.length) break;
  }
  // loadPageChunk で届かなかった子ブロックを補う
  const page = getBlock(recordMap, pageId);
  const missing = (page?.content ?? []).filter((id) => !getBlock(recordMap, id));
  if (missing.length) {
    const r = await call("syncRecordValues", {
      requests: missing.map((id) => ({ pointer: { table: "block", id }, version: -1 })),
    });
    merge(recordMap, r.recordMap);
  }
  return recordMap;
}

/** DB の行ID一覧と列定義を取る */
async function loadDatabase(dbId) {
  const rm = await loadPage(dbId);
  const dbBlock = getBlock(rm, dbId);
  const collectionId = dbBlock?.collection_id ?? Object.keys(rm.collection ?? {})[0];
  const viewId = dbBlock?.view_ids?.[0] ?? Object.keys(rm.collection_view ?? {})[0];
  const spaceId = dbBlock?.space_id;
  const collection = collectionId ? unwrap(rm.collection?.[collectionId]) : null;
  if (!collection?.schema || !viewId) {
    throw new Error("データベースが見つかりません（ページIDか公開設定を確認してください）");
  }
  const q = await call("queryCollection", {
    collection: { id: collectionId, spaceId },
    collectionView: { id: viewId, spaceId },
    loader: {
      type: "reducer",
      reducers: { collection_group_results: { type: "results", limit: 500 } },
      searchQuery: "",
      userTimeZone: "Asia/Tokyo",
    },
  });
  const rowIds = q?.result?.reducerResults?.collection_group_results?.blockIds ?? [];
  return { schema: collection.schema, rowIds };
}

function readExisting() {
  try {
    const list = JSON.parse(readFileSync(OUT_FILE, "utf8"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function main() {
  if (!DB_ID || !DOMAIN) {
    console.log(`${TAG} NOTION_ACTIVITIES_ID / NOTION_PUBLIC_DOMAIN が未設定のため、取得せず既存の content/activities.json を使います`);
    return;
  }
  const dbId = toUuid(DB_ID);
  console.log(`${TAG} ${DOMAIN} から取得します (db=${dbId})`);

  const { schema, rowIds } = await loadDatabase(dbId);
  console.log(`${TAG} ${rowIds.length}行`);

  const activities = [];
  for (const rowId of rowIds) {
    try {
      const rm = await loadPage(rowId);
      const result = rowToActivity(rm, rowId, schema);
      if (result.skip) {
        console.warn(`${TAG}   - スキップ ${rowId}: ${result.skip}`);
        continue;
      }
      activities.push(result.activity);
      console.log(`${TAG}   ✔ ${result.activity.slug}`);
    } catch (e) {
      console.warn(`${TAG}   - 失敗 ${rowId}: ${e.message}`);
    }
  }

  const existing = readExisting();
  const problem = checkSafeToApply(activities, existing.length, MIN_RATIO);
  if (problem) {
    console.warn(`${TAG} 反映を中止しました（${problem}）。既存の content/activities.json を使います`);
    return;
  }

  // 新しい順に並べて保存（差分を見やすくするため）
  activities.sort((a, b) => b.date.localeCompare(a.date, "ja", { numeric: true }));
  writeFileSync(OUT_FILE, `${JSON.stringify(activities, null, 2)}\n`);
  console.log(`${TAG} 反映しました: ${activities.length}件（前回 ${existing.length}件）`);
}

main().catch((e) => {
  // 取得に失敗してもビルドは止めない（前回の内容で公開を続ける）
  console.warn(`${TAG} 取得に失敗しました: ${e.message}。既存の content/activities.json を使います`);
});
