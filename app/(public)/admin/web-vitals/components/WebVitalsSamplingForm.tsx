"use client";

import { useEffect, useState } from "react";
import { Button, Surface } from "@/components/ui";
import { DEFAULT_WEB_VITALS_SAMPLE_RATE } from "@/lib/observability/webVitalsSampling";

/**
 * 表示速度の計測の割合（来訪者単位の抽出）を変える。0% で計測・保存を止める。
 * 保存の仕組みは管理設定の API（/api/admin/analytics/web-vitals-sampling）。
 */
export default function WebVitalsSamplingForm() {
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/analytics/web-vitals-sampling", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((data: { percent: number }) => setPercent(data.percent))
      .catch(() => {
        setPercent(Math.round(DEFAULT_WEB_VITALS_SAMPLE_RATE * 100));
        setMessage("保存済みの割合を読めなかったため、既定値を表示しています。");
      });
  }, []);

  async function save() {
    if (percent === null) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/analytics/web-vitals-sampling", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ percent }),
      });
      if (!response.ok) throw new Error();
      const data = (await response.json()) as { percent: number };
      setPercent(data.percent);
      setMessage("保存しました。次に来訪者が開くページから適用されます。");
    } catch {
      setMessage("保存できませんでした。もう一度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Surface className="space-y-3">
      <h2 className="text-lg font-semibold text-nicchyo-ink">計測の割合</h2>
      <p className="text-sm text-nicchyo-ink/80">
        計測する来訪者の割合です。来訪者ごとに決まり、同じ人は何度来ても同じ判定になります。0% にすると計測と保存を止めます。
        来訪者データ取得がオフのときも止まります。
      </p>
      {percent === null ? (
        <p className="text-sm text-nicchyo-ink/70">読み込み中…</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-nicchyo-ink">
            割合
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={percent}
              onChange={(event) => setPercent(Number(event.target.value))}
              className="w-24 rounded-md border border-nicchyo-ink/20 px-2 py-1"
            />
            %
          </label>
          <Button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? "保存中" : "割合を保存"}
          </Button>
        </div>
      )}
      {message ? <p role="status" className="text-sm text-nicchyo-ink/80">{message}</p> : null}
    </Surface>
  );
}
