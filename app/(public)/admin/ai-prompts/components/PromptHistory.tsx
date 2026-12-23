"use client";

/**
 * 履歴とロールバック
 *
 * プロンプトは壊れやすいので、「昨日の状態に戻す」を1クリックでできるようにする。
 * 戻す操作は過去の行を有効化し直すのではなく、同じ本文で新しい版を作る
 * （履歴が「いつ何が使われていたか」の記録として一直線に残る）。
 */

import { useCallback, useEffect, useState } from "react";
import { AdminActions, AdminButton, AdminLoadingState, AdminNotice } from "@/components/admin";
import { Badge } from "@/components/ui";
import { showToast } from "@/lib/admin/toast";
import type { AiPromptDef, AiPromptKey } from "@/lib/grandma/prompts/promptKeys";

type PromptVersion = {
  id: string;
  key: string;
  body: string;
  version: number;
  is_active: boolean;
  note: string | null;
  created_at: string;
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PromptHistory({
  def,
  onRestored,
  onClose,
}: {
  def: AiPromptDef;
  onRestored: () => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<PromptVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const fetchHistory = useCallback(async (key: AiPromptKey) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ai-prompts/history?key=${encodeURIComponent(key)}`);
      if (!res.ok) throw new Error("failed");
      const data = (await res.json()) as { versions: PromptVersion[] };
      setVersions(data.versions);
    } catch {
      showToast.error("履歴の取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory(def.key);
  }, [def.key, fetchHistory]);

  const handleRestore = useCallback(
    async (version: number) => {
      setRestoring(version);
      try {
        const res = await fetch("/api/admin/ai-prompts/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: def.key, version }),
        });
        if (!res.ok) throw new Error("failed");
        showToast.success(`v${version} の内容に戻しました`);
        await fetchHistory(def.key);
        onRestored();
      } catch {
        showToast.error("戻せませんでした");
      } finally {
        setRestoring(null);
      }
    },
    [def.key, fetchHistory, onRestored]
  );

  return (
    <div className="space-y-3 rounded-btn p-4 ring-1 ring-inset ring-line">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-bold text-nicchyo-ink">{def.label} の履歴</h3>
        <AdminButton variant="ghost" size="sm" onClick={onClose}>
          閉じる
        </AdminButton>
      </div>

      {loading ? (
        <AdminLoadingState />
      ) : versions.length === 0 ? (
        <AdminNotice>まだ保存された版はありません。いまはコード側の既定値が使われています。</AdminNotice>
      ) : (
        <ul className="divide-y divide-line">
          {versions.map((version) => {
            const isExpanded = expanded === version.version;
            return (
              <li key={version.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold text-nicchyo-ink">v{version.version}</span>
                    {version.is_active ? <Badge variant="good">いま使用中</Badge> : null}
                    <span className="text-xs text-nicchyo-ink/70">{formatDate(version.created_at)}</span>
                    {version.note ? (
                      <span className="min-w-0 break-words text-xs text-nicchyo-ink/70">— {version.note}</span>
                    ) : null}
                  </div>
                  <AdminActions>
                    <AdminButton
                      variant="ghost"
                      size="sm"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpanded((current) =>
                          current === version.version ? null : version.version
                        )
                      }
                    >
                      {isExpanded ? "本文を隠す" : "本文を見る"}
                    </AdminButton>
                    {!version.is_active ? (
                      <AdminButton
                        size="sm"
                        onClick={() => handleRestore(version.version)}
                        // 戻している最中の版は loading（押しても動かない）、他の版は押せない
                        loading={restoring === version.version}
                        loadingText="戻しています..."
                        disabled={restoring !== null && restoring !== version.version}
                      >
                        この版に戻す
                      </AdminButton>
                    ) : null}
                  </AdminActions>
                </div>
                {isExpanded ? (
                  <pre className="whitespace-pre-wrap break-words rounded-btn bg-nicchyo-ink/[0.03] p-3 font-mono text-xs leading-relaxed text-nicchyo-ink sm:max-h-64 sm:overflow-y-auto">
                    {version.body}
                  </pre>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
