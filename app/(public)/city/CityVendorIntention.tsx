"use client";

import { useEffect, useState } from "react";
import { AdminButton, AdminLoadingState, AdminNotice, AdminPanel, AdminSection } from "@/components/admin";
import type { IntentionSeason } from "@/lib/vendor/intention";
import type { IntentionSummary } from "@/lib/vendor/intentionSummary";

type CityIntentionResponse = { season: IntentionSeason | null; summary: IntentionSummary | null };

/** 件数。伏せた場所は「少数のため非表示」と出す（0 件は 0 と出す） */
function countText(count: number | null): string {
  return count === null ? "少数のため非表示" : `${count}店`;
}

/**
 * 出店意向調査の集計（市役所向け）。出店したい場所ごとの件数だけ。店ごとの回答は出ない。
 */
export function CityVendorIntention() {
  const [state, setState] = useState<
    { status: "loading" } | { status: "error" } | ({ status: "ready" } & CityIntentionResponse)
  >({ status: "loading" });

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/city/vendor-intention", { credentials: "same-origin", signal: request.signal })
      .then((res) => {
        if (!res.ok) throw new Error("failed");
        return res.json() as Promise<CityIntentionResponse>;
      })
      .then((data) => {
        if (!request.signal.aborted) setState({ status: "ready", ...data });
      })
      .catch(() => {
        if (!request.signal.aborted) setState({ status: "error" });
      });
    return () => request.abort();
  }, [attempt]);

  return (
    <div id="intention" className="scroll-mt-4">
      <AdminSection
        title="来季の出店意向"
        description="出店したい場所ごとの集計です。個別の回答は表示しません。"
      >
        {state.status === "loading" && <AdminLoadingState label="出店意向を読み込んでいます…" />}
        {state.status === "error" && (
          <AdminNotice
            tone="critical"
            announce="assertive"
            title="出店意向を取得できませんでした"
            action={
              <AdminButton onClick={() => {
                setState({ status: "loading" });
                setAttempt((value) => value + 1);
              }}>再読み込み</AdminButton>
            }
          />
        )}
        {state.status === "ready" && !state.season && (
          <AdminNotice>運営が受付期間を登録すると、ここに集計が表示されます。</AdminNotice>
        )}
        {state.status === "ready" && state.season && !state.summary && (
          <AdminNotice tone="critical" announce="assertive">調査の集計を表示できませんでした。</AdminNotice>
        )}
        {state.status === "ready" && state.season && state.summary && (
          <AdminPanel title={state.season.title} description={`受付 ${state.season.opensOn} 〜 ${state.season.closesOn}`}>
            <div className="space-y-4">
              <p className="text-sm font-bold text-nicchyo-ink">
                回答数:{" "}
                {state.summary.respondents === null ? "少数のため非表示" : `${state.summary.respondents}店`}
              </p>
              <h4 className="text-sm font-semibold">丁目別</h4>
              <ul className="divide-y divide-line">
                {state.summary.chomes.map((cell) => (
                  <li key={cell.chome} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-nicchyo-ink">{cell.name}</span>
                    <span className="font-bold text-nicchyo-ink">{countText(cell.count)}</span>
                  </li>
                ))}
              </ul>
              <h4 className="text-sm font-semibold">区画別</h4>
              <ul className="divide-y divide-line">
                {state.summary.places.map((cell) => (
                  <li key={cell.placeId} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-nicchyo-ink">
                      {cell.storeNumber}番{cell.name ? `（${cell.name}）` : ""}
                    </span>
                    <span className="font-bold text-nicchyo-ink">{countText(cell.count)}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-nicchyo-ink/70">
                件数が{state.summary.minReportable}店未満の場所は伏せています。店ごとの回答は表示されません。
              </p>
            </div>
          </AdminPanel>
        )}
      </AdminSection>
    </div>
  );
}
