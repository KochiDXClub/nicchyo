/**
 * PostgREST は既定で 1 リクエストあたり max_rows (1000) 件までしか返さず、
 * 超過分はエラーなしで黙って切り詰める。`.limit()` / 無指定の全件取得は件数が増えると
 * 行が欠けるため、`.range()` で最後まで読み切る。
 *
 * 呼び出し側は決定的な `.order()`（一意な列を最後に含める）を必ず付けること。
 * order が無い／重複があると、ページ境界で行が重複・欠落する。
 */

export const FETCH_ALL_PAGE_SIZE = 1000;
/** 暴走防止の上限（既定 50 ページ = 5 万行）。到達したら切り詰めとして警告する */
const DEFAULT_MAX_PAGES = 50;

type PageResult<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>;

/** 取得データ・エラー本文を含まない、1回のページングの集計。 */
export type TableRead = {
  label: string;
  durationMs: number;
  pages: number;
  rows: number;
  status: "ok" | "failed" | "truncated";
};

export type FetchAllRowsOptions = {
  onRead?: (measurement: TableRead) => void;
  /** 警告ログ用のテーブル名など */
  label: string;
  pageSize?: number;
  maxPages?: number;
};

export type FetchAllRowsResult<T> = {
  data: T[];
  error: { message: string } | null;
  /** maxPages に達して打ち切った（取り切れていない可能性がある） */
  truncated: boolean;
};

export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PageResult<T>,
  { label, onRead, pageSize = FETCH_ALL_PAGE_SIZE, maxPages = DEFAULT_MAX_PAGES }: FetchAllRowsOptions
): Promise<FetchAllRowsResult<T>> {
  const start = onRead ? performance.now() : 0;
  const all: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) {
      // 途中までの行を成功扱いで返すと「古い/欠けた一覧」になるので、呼び出し側には空で失敗を伝える
      onRead?.({ label, durationMs: performance.now() - start, pages: page + 1, rows: all.length, status: "failed" });
      return { data: [], error, truncated: false };
    }
    const rows = Array.isArray(data) ? data : [];
    all.push(...rows);
    if (rows.length < pageSize) {
      onRead?.({ label, durationMs: performance.now() - start, pages: page + 1, rows: all.length, status: "ok" });
      return { data: all, error: null, truncated: false };
    }
  }
  console.warn(
    `[fetchAllRows] ${label} が ${maxPages} ページ (${all.length} 件) に達したため取得を打ち切りました`
  );
  onRead?.({ label, durationMs: performance.now() - start, pages: maxPages, rows: all.length, status: "truncated" });
  return { data: all, error: null, truncated: true };
}
