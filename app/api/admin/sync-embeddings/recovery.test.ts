import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { requestEmbeddings } from "@/lib/ai/openaiFetch";
import { POST } from "./route";

const client = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ createAdminServiceClient: () => client }));
vi.mock("@/lib/ai/openaiFetch", () => ({ requestEmbeddings: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("AI停止で50件処理後に中断しても、次の実行は全51件を別の実行IDで公開する", async () => {
  vi.stubEnv("CRON_SECRET", "test-secret");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const entries = Array.from({ length: 51 }, (_, id) => ({
    id: String(id), title: "市場", content: String(id), image_url: null, category: null,
  }));
  const range = vi.fn().mockResolvedValue({ data: entries, error: null });
  client.from.mockReturnValue({ select: () => ({ order: () => ({ range }) }) });
  let attempt = 0;
  client.rpc.mockImplementation((name: string) => {
    if (name === "begin_embedding_sync") {
      const id = String(++attempt);
      return { single: async () => ({ data: { id }, error: null }) };
    }
    if (name === "stage_embedding_batch") return Promise.resolve({ error: null });
    if (name === "finish_embedding_sync") {
      return { single: async () => ({ data: { version_number: 4 }, error: null }) };
    }
    throw new Error(name);
  });
  let upstreamAvailable = false;
  vi.mocked(requestEmbeddings).mockImplementation(async (_key, inputs) => {
    if (!upstreamAvailable && inputs.length === 1) return new Response(null, { status: 503 });
    return Response.json({ data: inputs.map((_, index) => ({ index, embedding: Array(1536).fill(0) })) });
  });

  function run() {
    return POST(new NextRequest("https://example.test/api/admin/sync-embeddings", {
      method: "POST",
      headers: { authorization: "Bearer test-secret" },
      body: JSON.stringify({ target: "knowledge" }),
    }));
  }

  expect((await run()).status).toBe(500);
  upstreamAvailable = true;
  const retry = await run();
  expect(retry.status).toBe(200);
  expect(await retry.json()).toMatchObject({ processed: 51, version: 4 });
  const stages = client.rpc.mock.calls.filter(([name]) => name === "stage_embedding_batch");
  expect(stages.map(([, args]) => [args.p_run_id, args.p_rows.map((row: { id: string }) => row.id)]))
    .toEqual([
      ["1", entries.slice(0, 50).map(row => row.id)],
      ["2", entries.slice(0, 50).map(row => row.id)],
      ["2", ["50"]],
    ]);
  expect(client.rpc.mock.calls.filter(([name]) => name === "finish_embedding_sync")).toEqual([
    ["finish_embedding_sync", { p_run_id: "1", p_succeeded: false, p_processed_count: 50 }],
    ["finish_embedding_sync", { p_run_id: "2", p_succeeded: true, p_processed_count: 51 }],
  ]);
});
