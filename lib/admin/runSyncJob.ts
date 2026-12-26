import { NextResponse } from "next/server";
import { logEvent } from "@/lib/observability/log";

type SyncContext = {
  signal: AbortSignal;
  runId?: string;
  phase: "begin" | "work" | "finish" | "skipped";
  processed: number;
  failed: number;
};

/** 認証と入力検証の後に呼ぶ。排他と完了処理は各ジョブのDBトランザクションに任せる。 */
export async function runSyncJob(
  job: "shop-translations" | "embeddings-vendors" | "embeddings-knowledge" | "market-weather" | "market-day-snapshots" | "media-sweep",
  source: "scheduled" | "manual" | "script",
  maxSeconds: number,
  execute: (context: SyncContext) => Promise<NextResponse>,
) {
  const start = Date.now();
  // 処理の打ち切り後も保存・履歴の確定に30秒を残す。
  const context: SyncContext = { phase: "begin", signal: AbortSignal.timeout((maxSeconds - 30) * 1000), processed: 0, failed: 0 };
  let response: NextResponse;
  try {
    response = await execute(context);
  } catch {
    response = NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
  const { signal, runId, processed, failed } = context;
  const level = response.status >= 500 ? "error" : !response.ok || failed || signal.aborted ? "warn" : "info";
  logEvent(level, "sync.finished", {
    job, source, runId, phase: context.phase, processed, failed,
    timedOut: signal.aborted, status: response.status, durationMs: Date.now() - start,
  });
  return response;
}

export function alreadyRunning() {
  return NextResponse.json({ ok: false, error: "Already running" }, { status: 409 });
}
