"use client";

import { useEffect, useState } from "react";

export const SETTINGS_LOAD_FAILED_MESSAGE =
  "設定の取得に失敗しました。このままでは保存できないので、ページを再読み込みしてください。";

/**
 * 設定画面の各タブで使う、`/api/admin/settings` の読み込み
 *
 * 保存 API は設定のキーを丸ごと書き換える。読み込みに失敗したまま保存すると、
 * 画面に入っている既定値で本番の設定を上書きしてしまうので、`loadFailed` が true の間は
 * 呼び出し側で保存ボタンを無効にすること。
 *
 * `onLoaded` は再生成されると読み込み直しになるので、useCallback で固定して渡す。
 */
export function useAdminSettingsLoad<T>(enabled: boolean, onLoaded: (data: T) => void) {
  const [isFetching, setIsFetching] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void fetch("/api/admin/settings")
      .then(async (response) => {
        if (!response.ok) throw new Error("failed");
        const data = (await response.json()) as T;
        if (active) onLoaded(data);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setIsFetching(false);
      });
    return () => {
      active = false;
    };
  }, [enabled, onLoaded]);

  return { isFetching, loadFailed };
}
