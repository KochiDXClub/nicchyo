import { describe, expect, it, vi } from "vitest";
import { prunePublicPrefix } from "./prune";
import type { R2Storage } from "./r2.server";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60 * 1000);

function fakeR2(objects: { key: string; lastModified: Date | null }[]) {
  const deleteMany = vi.fn(async () => undefined);
  const r2 = { listObjects: vi.fn(async () => objects), deleteMany } as unknown as R2Storage;
  return { r2, deleteMany };
}

describe("prunePublicPrefix", () => {
  const objects = [
    { key: "a/keep", lastModified: minutesAgo(60) },
    { key: "a/old", lastModified: minutesAgo(60) },
    { key: "a/fresh", lastModified: minutesAgo(1) },
    { key: "a/unknown", lastModified: null },
  ];

  it("keep 以外をすべて消す（猶予なし）", async () => {
    const { r2, deleteMany } = fakeR2(objects);
    expect(await prunePublicPrefix(r2, "a/", ["a/keep"], { now: NOW })).toBe(true);
    expect(deleteMany).toHaveBeenCalledWith("public", ["a/old", "a/fresh", "a/unknown"]);
  });

  it("猶予があれば、新しいものと時刻の分からないものは残す", async () => {
    const { r2, deleteMany } = fakeR2(objects);
    await prunePublicPrefix(r2, "a/", ["a/keep"], { now: NOW, graceMs: 15 * 60 * 1000 });
    expect(deleteMany).toHaveBeenCalledWith("public", ["a/old"]);
  });

  it("失敗しても例外にせず false を返す", async () => {
    const r2 = { listObjects: vi.fn(async () => { throw new Error("down"); }) } as unknown as R2Storage;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await prunePublicPrefix(r2, "a/")).toBe(false);
  });
});
