/**
 * 構造化ログ（JSON 1行）と、直近の警告・エラーの小さな記録。
 *
 * 重要な失敗（データ取得のフォールバック・管理操作の拒否など）を、Vercel のログで
 * `event` 名で検索・集計できる形で残す。同じ内容を管理者向けの /api/admin/health にも
 * 出すため、直近のものはインスタンス内のメモリに少しだけ持つ。
 *
 * - 値は文字列・数値・真偽値だけにする。Error は name と message だけにして、
 *   スタックや原因オブジェクト（接続先の URL などを含みうる）は載せない。
 * - key / token / secret / password / authorization / cookie を含む名前のフィールドは伏せる。
 * - `security.*` の event は回数だけ数え、直近一覧には入れない（ボットのアクセスで本物のエラーを押し出さないため）。
 * - メモリの記録はサーバーレスのインスタンスごとに別で、再起動で消える。
 *   正本は Vercel のログ。管理画面の値は「このインスタンスで最近あったこと」の目安。
 */

export type LogLevel = "info" | "warn" | "error";
export type LogFieldValue = string | number | boolean | null;
export type LogFields = Record<string, unknown>;

export type LogRecord = {
  ts: string;
  level: LogLevel;
  event: string;
  fields: Record<string, LogFieldValue>;
};

const RECENT_LIMIT = 50;
// 1つの領域（event 名の先頭、`client.` など）が直近一覧を占めてよい件数。
// 公開の入口（/api/client-errors）から誰でも増やせるため、他の領域のエラーが押し出されないようにする
const RECENT_PER_DOMAIN_LIMIT = 15;
const MAX_STRING = 300;
const SENSITIVE_KEY = /key|token|secret|password|authorization|cookie/i;

// このインスタンスが記録を始めた時刻（回数の「いつから」を画面に出すため）
const startedAt = new Date().toISOString();
const recent: LogRecord[] = [];
const counts = new Map<string, number>();

function describeError(error: Error): string {
  return `${error.name}: ${error.message}`.slice(0, MAX_STRING);
}

function toFieldValue(value: unknown): LogFieldValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Error) return describeError(value);
  if (typeof value === "string") return value.slice(0, MAX_STRING);
  if (typeof value === "number" || typeof value === "boolean") return value;
  // Supabase の PostgrestError など { message } を持つ素のオブジェクト
  if (typeof value === "object" && typeof (value as { message?: unknown }).message === "string") {
    return String((value as { message: string }).message).slice(0, MAX_STRING);
  }
  return "[object]";
}

export function sanitizeFields(fields: LogFields = {}): Record<string, LogFieldValue> {
  const out: Record<string, LogFieldValue> = {};
  for (const [name, value] of Object.entries(fields)) {
    out[name] = SENSITIVE_KEY.test(name) ? "[redacted]" : toFieldValue(value);
  }
  return out;
}

/**
 * 1件記録する。例外は投げない（ログのために本処理を壊さない）。
 * event は `領域.出来事`（例: `map.shop_data_fallback`、`security.admin_api_forbidden`）。
 */
export function logEvent(level: LogLevel, event: string, fields?: LogFields): void {
  try {
    const record: LogRecord = {
      ts: new Date().toISOString(),
      level,
      event,
      fields: sanitizeFields(fields),
    };
    counts.set(event, (counts.get(event) ?? 0) + 1);
    // security.* は未ログインのボットのアクセスでも出るため、直近一覧には入れず回数だけ数える
    // （直近の警告・エラーが押し出されて見えなくなるのを防ぐ）。詳細は Vercel のログで見る
    if (level !== "info" && !event.startsWith("security.")) {
      const domain = event.split(".")[0];
      let sameDomain = recent.filter((r) => r.event.split(".")[0] === domain).length;
      for (let i = 0; i < recent.length && sameDomain >= RECENT_PER_DOMAIN_LIMIT; i++) {
        if (recent[i].event.split(".")[0] === domain) {
          recent.splice(i, 1);
          i--;
          sameDomain--;
        }
      }
      recent.push(record);
      if (recent.length > RECENT_LIMIT) recent.shift();
    }
    // 1つの JSON 文字列だけを渡す（値がフォーマット文字列として解釈されない）
    console[level](JSON.stringify({ ...record.fields, level, event, ts: record.ts }));
  } catch {
    // 何もしない
  }
}

export type RecentEventsSummary = {
  /** 回数の数え始め（このインスタンスの起動時刻） */
  since: string;
  /** 起動（このインスタンス）以降の event ごとの回数 */
  counts: Record<string, number>;
  /** 新しい順の警告・エラー */
  recent: LogRecord[];
};

export function getRecentEvents(): RecentEventsSummary {
  return {
    since: startedAt,
    counts: Object.fromEntries(counts),
    recent: [...recent].reverse(),
  };
}

/** テスト用 */
export function resetRecentEventsForTest(): void {
  recent.length = 0;
  counts.clear();
}
