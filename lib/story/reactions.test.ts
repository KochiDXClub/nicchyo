import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchReactionCounts, fetchReactionState, toggleReaction } from "./reactions";
import { hasReacted, rememberReacted } from "./reactedContents";

const fetchMock = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, ok = true) => ({ ok, json: async () => body });

describe("ハートのクライアント（#1069 判断 G）", () => {
  it("押すと reacted: true だけを送り、来訪者の ID を送らない。成功したら端末に覚える", async () => {
    fetchMock.mockResolvedValue(json({ count: 3 }));

    expect(await toggleReaction("a", false)).toEqual({ count: 3, reacted: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/stories/a/reactions");
    expect(JSON.parse(init.body)).toEqual({ reacted: true });
    expect(hasReacted("a")).toBe(true);
  });

  it("外すと reacted: false を送り、端末の覚えを消す", async () => {
    rememberReacted("a", true);
    fetchMock.mockResolvedValue(json({ count: 0 }));

    expect(await toggleReaction("a", true)).toEqual({ count: 0, reacted: false });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ reacted: false });
    expect(hasReacted("a")).toBe(false);
  });

  it("失敗したら端末の覚えを変えない", async () => {
    fetchMock.mockResolvedValue(json({}, false));
    await expect(toggleReaction("a", false)).rejects.toThrow();
    expect(hasReacted("a")).toBe(false);
  });

  it("押したかどうかは、サーバーではなく端末の覚えから返す", async () => {
    rememberReacted("b", true);
    fetchMock.mockResolvedValue(json({ count: 7 }));
    expect(await fetchReactionState("b")).toEqual({ count: 7, reacted: true });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/stories/b/reactions");

    fetchMock.mockResolvedValue(json({ counts: { b: 7, c: 1 } }));
    const result = await fetchReactionCounts(["b", "c"]);
    expect(result).toEqual({ counts: { b: 7, c: 1 }, reactedIds: ["b"] });
    expect(fetchMock.mock.calls[1][0]).not.toContain("visitorKey");
  });
});
