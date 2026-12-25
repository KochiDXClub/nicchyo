"use client";

import { useCallback } from "react";
import { Modal } from "@/components/admin";
import { fetchShopActivityLogs } from "@/lib/admin/shopClaimsClient";
import type { ActivityLogPageCursor } from "@/lib/vendor/activityLogCursor";
import { useActivityLogPages } from "@/lib/vendor/useActivityLogPages";
import { formatJaDateTime } from "@/lib/utils/date";

/** 店舗の操作ログ（運営向け）。メンバーの参加・権限の変更・招待・QR の発行と解除などの履歴。新しい順で、続きは「もっと見る」 */
export default function ShopActivityModal({ shop, onClose }: { shop: { vendorId: string; shopName: string } | null; onClose: () => void }) {
  const vendorId = shop?.vendorId;
  const fetchPage = useCallback(
    (last?: ActivityLogPageCursor) => fetchShopActivityLogs(vendorId!, last),
    [vendorId],
  );
  const { logs, hasMore, error, loadingMore, loadMore: handleMore } = useActivityLogPages(vendorId ? fetchPage : null);

  return (
    <Modal open={shop !== null} onClose={onClose} title={`${shop?.shopName ?? ""}の操作ログ`} widthClassName="max-w-xl">
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {logs && logs.length === 0 && <p className="py-6 text-center text-sm text-nicchyo-ink/55">まだ記録はありません</p>}
      {logs && logs.length > 0 && (
        <ul className="divide-y divide-line">
          {logs.map((log) => (
            <li key={log.id} className="py-2.5">
              <p className="text-sm text-nicchyo-ink">{log.summary}</p>
              <p className="mt-0.5 text-xs text-nicchyo-ink/55">
                {formatJaDateTime(log.createdAt)} ・ {log.actorName}
              </p>
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <div className="pt-3 text-center">
          <button type="button" onClick={handleMore} disabled={loadingMore} className="rounded-lg px-4 py-2 text-sm text-nicchyo-ink/70 ring-1 ring-line hover:bg-nicchyo-base disabled:opacity-50">
            {loadingMore ? "読み込んでいます…" : "もっと見る"}
          </button>
        </div>
      )}
    </Modal>
  );
}
