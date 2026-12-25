"use client";

import { useEffect, useState } from "react";
import { AdminActions, AdminButton, AdminField, AdminInput, AdminLoadingState, AdminNotice, AdminPanel, type AdminNoticeTone } from "@/components/admin";
import { DEFAULT_WEB_VITALS_SAMPLE_RATE } from "@/lib/observability/webVitalsSampling";

/**
 * 表示速度の計測の割合（来訪者単位の抽出）を変える。0% で計測・保存を止める。
 * 保存の仕組みは管理設定の API（/api/admin/analytics/web-vitals-sampling）。
 */
export default function WebVitalsSamplingForm() {
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  /** お知らせ枠の色（文言は message のまま） */
  const [messageTone, setMessageTone] = useState<AdminNoticeTone>("neutral");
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
        setMessageTone("warning");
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
      setMessageTone("success");
      setMessage("保存しました。次に来訪者が開くページから適用されます。");
    } catch {
      setMessageTone("critical");
      setMessage("保存できませんでした。もう一度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminPanel
      title="計測の割合"
      description="計測する来訪者の割合です。来訪者ごとに決まり、同じ人は何度来ても同じ判定になります。0% にすると計測と保存を止めます。来訪者データ取得がオフのときも止まります。"
    >
      <div className="space-y-3">
        {percent === null ? (
          <AdminLoadingState />
        ) : (
          <AdminActions align="start" className="items-end">
            <AdminField label="割合（%）" className="w-32">
              <AdminInput
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={percent}
                onChange={(event) => setPercent(Number(event.target.value))}
              />
            </AdminField>
            <AdminButton variant="primary" loading={saving} loadingText="保存中" onClick={() => void save()}>
              割合を保存
            </AdminButton>
          </AdminActions>
        )}
        {message ? (
          <AdminNotice tone={messageTone} announce="polite">
            {message}
          </AdminNotice>
        ) : null}
      </div>
    </AdminPanel>
  );
}
