"use client";

import { useEffect, useState } from "react";
import { Surface } from "@/components/ui";
import type { SecuritySignals } from "@/lib/observability/securitySignals";

/**
 * 監査ログの上に出す、管理操作の「拒否・失敗」の回数。
 * 監査ログは「成功した操作」の記録なので、拒否された試みと、記録に失敗した回数をここで補う。
 * 数は、このサーバーインスタンスで起動以降に数えたもの（正本は Vercel のログ）。開いたときに1回だけ取る。
 */
export function SecuritySignalsCard() {
  const [signals, setSignals] = useState<SecuritySignals | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/security-signals", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<SecuritySignals>) : null))
      .then((data) => {
        if (!cancelled) setSignals(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!signals) return null;

  const items = [
    { label: "ログイン済みで拒否", value: signals.adminForbidden, hint: "管理者でない人が管理APIを呼んだ回数。増えていたら要確認" },
    { label: "未ログインで拒否", value: signals.adminUnauthenticated, hint: "ボットなどの試行でも増える" },
    { label: "監査ログの記録失敗", value: signals.auditWriteFailed, hint: "操作は成功したが記録できなかった回数" },
  ];

  return (
    <Surface className="mb-4" aria-label="管理操作の拒否と失敗">
      <h2 className="text-sm font-bold">管理操作の拒否・失敗（このサーバーの起動以降）</h2>
      <dl className="mt-2 grid gap-3 sm:grid-cols-3">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-nicchyo-ink/55">{item.label}</dt>
            <dd className="text-xl font-bold tabular-nums">{item.value}</dd>
            <p className="text-[11px] text-nicchyo-ink/55">{item.hint}</p>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] text-nicchyo-ink/55">
        {new Date(signals.since).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} 以降の回数です。インスタンスごとに別で、再起動で戻ります。
        履歴は Vercel のログで <code>security.admin_api_forbidden</code> などを検索してください。メール・IP は記録していません。
      </p>
    </Surface>
  );
}
