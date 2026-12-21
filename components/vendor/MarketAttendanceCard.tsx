"use client";

import { useEffect, useState } from "react";
import { Button, Surface } from "@/components/ui";
import type { AttendanceOccurrence, AttendanceStatus } from "@/lib/market/attendance";

type Option = AttendanceOccurrence & { status: AttendanceStatus };

export default function MarketAttendanceCard() {
  const [options, setOptions] = useState<Option[]>([]);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/vendor/attendance", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const { options } = await res.json() as { options: Option[] };
        if (!controller.signal.aborted) setOptions(options);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [request]);

  async function save(option: Option) {
    if (saving || option.status === "closed") return;
    const id = option.marketId;
    const confirm = option.status !== "confirmed";
    setSaving(id);
    setMessage("");
    try {
      const response = await fetch("/api/vendor/attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketId: id, date: option.date, confirm }),
      });
      if (!response.ok) {
        setMessage(response.status === 409
          ? "この開催回は確認できません。休み登録と開催状況を確認してください。"
          : "保存できませんでした。もう一度お試しください。");
        return;
      }
      setOptions((prev) => prev.map((item) => item.marketId === id && item.date === option.date
        ? { ...item, status: confirm ? "confirmed" : "unconfirmed" } : item));
      setMessage(confirm ? "出店予定を確認しました。" : "出店確認を取り消しました。");
    } catch {
      setMessage("保存できませんでした。もう一度お試しください。");
    } finally {
      setSaving(null);
    }
  }

  if (failed) {
    return (
      <Surface className="mb-6 flex flex-wrap items-center gap-2">
        <p>出店確認を読み込めませんでした。</p>
        <Button variant="quiet" size="sm" onClick={() => { setFailed(false); setRequest((n) => n + 1); }}>再読み込み</Button>
      </Surface>
    );
  }
  if (options.length === 0) return null;

  return (
    <Surface className="mb-6 space-y-3">
      <h2 className="font-display text-lg">出店の確認</h2>
      <p className="text-sm text-nicchyo-muted">前日・当日だけ確認できます。確認すると、地図で「お店が出店予定を確認」と表示されます。</p>
      {options.map((option) => {
        const dateLabel = new Intl.DateTimeFormat("ja", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" })
          .format(new Date(option.date + "T00:00:00Z"));
        return (
          <div key={option.marketId} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div>
              <p className="font-bold">{dateLabel} {option.marketName}</p>
              {option.status === "confirmed" && <p className="text-sm text-status-good-fg">確認済み</p>}
              {option.status === "closed" && <p className="text-sm text-nicchyo-muted">休み・中止のため確認できません</p>}
            </div>
            {option.status !== "closed" && (
              <Button variant={option.status === "confirmed" ? "quiet" : "primary"}
                disabled={saving !== null} aria-busy={saving === option.marketId}
                aria-label={`${dateLabel} ${option.marketName}：${option.status === "confirmed" ? "確認を取り消す" : "出店します"}`}
                onClick={() => void save(option)}>
                {saving === option.marketId ? "保存中…" : option.status === "confirmed" ? "確認を取り消す" : "出店します"}
              </Button>
            )}
          </div>
        );
      })}
      <p role="status" className="empty:hidden text-sm">{message}</p>
    </Surface>
  );
}
