import { alreadyRunning, runSyncJob } from "@/lib/admin/runSyncJob";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi, type AdminApiContext } from "@/lib/auth/requireAdminApi";
import { hasCronSecret } from "@/lib/security/cronAuth";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import type { EmbeddingSyncRunRow } from "@/types/database.extensions";
import { syncKnowledgeEmbeddings, syncVendorEmbeddings } from "./_sync";
import { embeddingSyncClient } from "./_history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Target = EmbeddingSyncRunRow["target"];
type Source = EmbeddingSyncRunRow["source"];

async function runSync(target: Target, source: Source, auth?: AdminApiContext) {
  return runSyncJob(`embeddings-${target}`, source, maxDuration, async (context) => {
    const supabase = embeddingSyncClient(auth?.adminClient);
    const { data: run, error: startError } = await supabase.rpc("begin_embedding_sync", {
      p_target: target,
      p_source: source,
      p_actor_id: auth?.user.id ?? null,
    }).single();
    if (startError?.code === "23505") {
      return alreadyRunning();
    }
    if (startError) throw startError;

    context.runId = run.id;
    context.phase = "work";
    try {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error("OPENAI_API_KEY is missing.");
      const sync = target === "vendors" ? syncVendorEmbeddings : syncKnowledgeEmbeddings;
      const { signal } = context;
      await sync({ supabase, apiKey, runId: run.id, signal, recordProcessed: (count) => { context.processed += count; } });
      signal.throwIfAborted();

      context.phase = "finish";
      const { data: published, error } = await supabase.rpc("finish_embedding_sync", {
        p_run_id: run.id,
        p_succeeded: true,
        p_processed_count: context.processed,
      }).single();
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        processed: context.processed,
        startedAt: run.started_at,
        finishedAt: published.finished_at,
        version: published.version_number,
      });
    } catch (error) {
      const { error: finishError } = await supabase.rpc("finish_embedding_sync", {
        p_run_id: run.id,
        p_succeeded: false,
        p_processed_count: context.processed,
      }).single();
      throw finishError ?? error;
    }
  });
}

export async function GET(req: NextRequest) {
  if (!hasCronSecret(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return runSync("vendors", "scheduled");
}

export async function POST(req: NextRequest) {
  const isScript = req.headers.has("authorization");
  if (isScript && !hasCronSecret(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let auth: AdminApiContext | undefined;
  if (!isScript) {
    const result = await requireAdminApi();
    if ("error" in result) return result.error;
    const origin = requireSameOrigin(req);
    if (!origin.ok) return origin.response;
    auth = result;
  }

  // 既存の本文なし POST は店舗更新。
  let target: Target = "vendors";
  if (req.body) {
    const body = await req.json().catch(() => null);
    if (body?.target !== "vendors" && body?.target !== "knowledge") {
      return NextResponse.json({ error: "Invalid target" }, { status: 400 });
    }
    target = body.target;
  }
  return runSync(target, isScript ? "script" : "manual", auth);
}
