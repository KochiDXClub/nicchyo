// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseClientError } from "./clientError";
import { listClientErrorGroups, recordClientError, resetClientErrorStoreForTest } from "./clientErrorStore";

const report = parseClientError({ kind: "error", message: "boom 12", source: "a.js", line: 3, column: 4, path: "/map" })!;

beforeEach(() => resetClientErrorStoreForTest());

describe("recordClientError", () => {
  it("client が無ければ何もしない", async () => {
    expect(await recordClientError(null, report)).toBe("skipped");
  });

  it("初回は書き、30秒以内は貯めて、次の書き込みでまとめて足す", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    let t = 1_000_000;
    expect(await recordClientError({ rpc } as never, report, () => t)).toBe("written");
    t += 5000;
    expect(await recordClientError({ rpc } as never, report, () => t)).toBe("throttled");
    expect(await recordClientError({ rpc } as never, report, () => t)).toBe("throttled");
    t += 40_000;
    expect(await recordClientError({ rpc } as never, report, () => t)).toBe("written");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0][1].p_count).toBe(1);
    expect(rpc.mock.calls[1][1].p_count).toBe(3);
  });

  it("保存に失敗しても例外にしない", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ error: { message: "nope" } });
    expect(await recordClientError({ rpc } as never, report)).toBe("skipped");
  });
});

function listClient(data: unknown, error: unknown = null, gteCalls: unknown[][] = []) {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.gte = (...args: unknown[]) => {
    gteCalls.push(args);
    return chain;
  };
  chain.order = () => chain;
  chain.limit = () => Promise.resolve({ data, error });
  return { from: () => chain } as never;
}

describe("listClientErrorGroups", () => {
  const row = (day: string, count: number, last: string) => ({
    day,
    fingerprint: "f1",
    kind: "error",
    message: "boom",
    source: "a.js",
    line: 1,
    path: "/map",
    count,
    first_seen: "2026-12-01T00:00:00Z",
    last_seen: last,
    sample: { stack: "s" },
  });

  it("同じ fingerprint の日別の行を合算する（最新の見本を使う）", async () => {
    const { groups, error } = await listClientErrorGroups(
      listClient([row("2026-12-08", 3, "2026-12-08T05:00:00Z"), row("2026-12-07", 2, "2026-12-07T05:00:00Z")])
    );
    expect(error).toBeNull();
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ count: 5, days: 2, lastSeen: "2026-12-08T05:00:00Z" });
  });

  it("期間の起点を日本時間の日付で作る（day は日本時間で記録している）", async () => {
    const gteCalls: unknown[][] = [];
    // UTC 12/9 16:00 = 日本時間 12/10 1:00。14 日前の起点は日本時間で 11/26
    await listClientErrorGroups(listClient([], null, gteCalls), 14, 30, new Date("2026-12-09T16:00:00Z"));
    expect(gteCalls).toEqual([["day", "2026-11-26"]]);
  });

  it("エラー時は空とメッセージ", async () => {
    const r = await listClientErrorGroups(listClient(null, { message: "denied" }));
    expect(r).toEqual({ groups: [], error: "denied" });
  });
});
