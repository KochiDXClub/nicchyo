import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listAllAuthUsers } from "@/lib/auth/listAllUsers";
import { toStoreThumbUrl } from "@/lib/shopImages";
import { storyMediaPath } from "@/lib/story/privateMedia";
import { fetchAllRows } from "@/lib/supabase/fetchAllRows";
import { inquiryImageLocation } from "@/lib/vendorInquiries/imageStorage";
import { privateMediaKeys } from "./keys";
import type { R2Bucket, R2ObjectSummary, R2Storage } from "./r2.server";

/**
 * どこからも参照されていない R2 のファイルを消す（週1の掃除）。
 *
 * 保存の途中でやめた写真、差し替え・削除のときに消し損ねた写真が対象。
 * 参照を1つでも読み損ねると使っている写真を消してしまうので、読めなかったときは何も消さずに例外にする。
 */

/** 置いてからこの時間が経っていないものは消さない（まだ保存ボタンを押していない・別の作業の途中の写真） */
export const SWEEP_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
/** 1つの置き場で消すのがこの件数を超え、かつ半分を超えるときは、参照の読み違いを疑って消さない */
const SUSPICIOUS_COUNT = 20;
/** 1回に、置き場ごとに消す上限。残りは次の週に消す */
const MAX_DELETES_PER_AREA = 200;
/** 確認だけのときに、置き場ごとに返すキーの数 */
const DRY_RUN_KEYS = 20;
/** URL のパスのうち、公開バケットのキーに当たる部分 */
const PUBLIC_KEY = /(?:^|\/)((?:shops|avatars|events)\/.+)$/;

const AREAS: { name: string; bucket: R2Bucket; prefix: string }[] = [
  { name: "shops", bucket: "public", prefix: "shops/" },
  { name: "avatars", bucket: "public", prefix: "avatars/" },
  { name: "events", bucket: "public", prefix: "events/" },
  { name: "inquiries", bucket: "private", prefix: "inquiries/" },
  { name: "stories", bucket: "private", prefix: "stories/" },
];

/** 公開の写真の URL を持ちうる列。写真の URL を保存する列を足したら、ここにも足す（足し忘れると、使っている写真が消える） */
const PUBLIC_URL_COLUMNS: { table: string; keys: string[]; column: string }[] = [
  { table: "vendors", keys: ["id"], column: "shop_image_url" },
  { table: "products", keys: ["id"], column: "image_url" },
  { table: "market_events", keys: ["id"], column: "image_url" },
  { table: "market_days", keys: ["market_id", "market_date"], column: "image_url" },
  { table: "vendor_contents", keys: ["id"], column: "image_url" },
  { table: "map_landmarks", keys: ["key"], column: "image_url" },
  { table: "map_landmarks", keys: ["key"], column: "photo_url" },
  { table: "map_people_illustrations", keys: ["id"], column: "image_url" },
  { table: "knowledge_entries", keys: ["id"], column: "image_url" },
];

type Row = Record<string, string | null>;

async function readRows(db: SupabaseClient, table: string, keys: string[], columns: string[]): Promise<Row[]> {
  const { data, error, truncated } = await fetchAllRows<Row>(
    (from, to) => {
      let query = db.from(table).select([...new Set([...keys, ...columns])].join(", ")).not(columns[0], "is", null);
      for (const key of keys) query = query.order(key);
      return query.range(from, to).returns<Row[]>();
    },
    { label: `media-sweep:${table}` },
  );
  if (error || truncated) throw new Error(`${table} の参照を読み切れませんでした`);
  return data;
}

/**
 * 公開の写真の URL から、R2 のキーに当たる部分を取り出す。
 * 配信ドメイン（R2_PUBLIC_BASE_URL）は見ない。ドメインを変えたときに、前のドメインの URL を「参照が無い」と見誤らないため
 */
function publicKeyInUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return PUBLIC_KEY.exec(decodeURIComponent(new URL(value).pathname))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** DB と利用者のプロフィールが指している R2 のキー。`{バケット}:{キー}` の集合 */
async function readReferencedKeys(db: SupabaseClient): Promise<Set<string>> {
  const referenced = new Set<string>();
  const addPublicUrl = (url: unknown) => {
    const key = publicKeyInUrl(url);
    if (!key) return;
    referenced.add(`public:${key}`);
    // サムネイルは DB に無く、メインの URL から組み立てる
    referenced.add(`public:${toStoreThumbUrl(key)}`);
  };

  for (const { table, keys, column } of PUBLIC_URL_COLUMNS) {
    for (const row of await readRows(db, table, keys, [column])) addPublicUrl(row[column]);
  }

  const { users, error } = await listAllAuthUsers(db);
  if (error) throw new Error("利用者のプロフィールを読み切れませんでした");
  for (const user of users) addPublicUrl(user.user_metadata?.avatarUrl);

  for (const row of await readRows(db, "vendor_inquiries", ["id"], ["image_url"])) {
    const location = inquiryImageLocation(row.image_url);
    if (location?.store === "r2") referenced.add(`private:${location.key}`);
  }

  // 近況の写真は、投稿の行（非公開・取り下げを含む）がある限り残す
  for (const row of await readRows(db, "vendor_contents", ["id"], ["image_url", "vendor_id"])) {
    if (row.id && row.vendor_id && row.image_url === storyMediaPath(row.id)) {
      referenced.add(`private:${privateMediaKeys.storyImage(row.vendor_id, row.id)}`);
    }
  }
  return referenced;
}

export type SweepResult = {
  /**
   * 置き場ごとの、見た件数・消す対象（参照が無く7日経ったもの）・参照は無いがまだ7日経たないもの・消した件数。
   * held は多すぎて消さなかったとき。keys は確認だけのときの、参照の無いファイルの例
   */
  areas: Record<
    string,
    { objects: number; orphans: number; recent: number; deleted: number; held: boolean; keys?: string[] }
  >;
  deleted: number;
  /** 消せなかったファイルと、消すのを見送った置き場の数 */
  failed: number;
};

export async function sweepOrphanMedia(
  db: SupabaseClient,
  r2: R2Storage,
  { now = Date.now(), signal, dryRun = false }: { now?: number; signal?: AbortSignal; dryRun?: boolean } = {},
): Promise<SweepResult> {
  // 先にファイルの一覧、次に参照を読む。逆にすると、その間に保存された写真を「参照が無い」と見誤る
  const listed: { area: (typeof AREAS)[number]; objects: R2ObjectSummary[] }[] = [];
  for (const area of AREAS) listed.push({ area, objects: await r2.listObjects(area.bucket, area.prefix) });
  const referenced = await readReferencedKeys(db);
  const isExpired = ({ lastModified }: R2ObjectSummary) =>
    lastModified !== null && now - lastModified.getTime() >= SWEEP_GRACE_MS;
  const candidates = listed.map(({ area, objects }) => {
    const unreferenced = objects.filter((object) => !referenced.has(`${area.bucket}:${object.key}`));
    return { area, objects, unreferenced, orphans: unreferenced.filter(isExpired) };
  });
  // 参照を読み直し、両方に無いものだけを消す（読んでいる間に保存された写真と、ページの境目で読み落とした参照を拾う）
  const latest =
    !dryRun && candidates.some(({ orphans }) => orphans.length > 0) ? await readReferencedKeys(db) : referenced;

  const result: SweepResult = { areas: {}, deleted: 0, failed: 0 };
  for (const { area, objects, unreferenced, orphans } of candidates) {
    const held = orphans.length > SUSPICIOUS_COUNT && orphans.length > objects.length / 2;
    const counts = {
      objects: objects.length,
      orphans: orphans.length,
      recent: unreferenced.length - orphans.length,
      deleted: 0,
      held,
    };
    result.areas[area.name] = counts;
    if (dryRun) {
      result.areas[area.name] = { ...counts, keys: unreferenced.slice(0, DRY_RUN_KEYS).map(({ key }) => key) };
      continue;
    }
    if (held) {
      result.failed += 1;
      continue;
    }
    for (const { key } of orphans) {
      if (signal?.aborted || counts.deleted >= MAX_DELETES_PER_AREA) break;
      if (latest.has(`${area.bucket}:${key}`)) continue;
      try {
        // 公開のキーは中身で決まるので、同じ写真を上げ直すと同じキーになる。消す直前に、置き直されていないかを確かめる
        const current = (await r2.listObjects(area.bucket, key)).find((object) => object.key === key);
        if (!current || !isExpired(current)) continue;
        await r2.delete(area.bucket, key);
        counts.deleted += 1;
        result.deleted += 1;
      } catch {
        result.failed += 1;
      }
    }
  }
  return result;
}
