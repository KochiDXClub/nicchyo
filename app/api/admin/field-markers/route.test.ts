import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: auth }));
import { GET } from "./route";

beforeEach(() => vi.clearAllMocks());

describe("GET /api/admin/field-markers", () => {
  it("出店位置を番号の順に返す。座標は返さない", async () => {
    auth.mockResolvedValue({
      adminClient: {
        from: () => ({
          select: () => ({
            order: () => ({
              range: async () => ({
                data: [
                  { id: "b", store_number: 22, latitude: 33.5, longitude: 133.5 },
                  { id: "a", store_number: 12, latitude: 33.6, longitude: 133.6 },
                ],
                error: null,
              }),
            }),
          }),
        }),
      },
    });
    const body = (await (await GET()).json()) as { markers: Record<string, unknown>[] };
    expect(body.markers).toEqual([
      { markerId: "a", markerNumber: 12 },
      { markerId: "b", markerNumber: 22 },
    ]);
    expect(body.markers[0]).not.toHaveProperty("latitude");
  });

  it("番号がないものは末尾に、同じ並びでも崩れない", async () => {
    auth.mockResolvedValue({
      adminClient: {
        from: () => ({
          select: () => ({
            order: () => ({
              range: async () => ({
                data: [
                  { id: "x", store_number: null },
                  { id: "y", store_number: 5 },
                  { id: "z", store_number: null },
                ],
                error: null,
              }),
            }),
          }),
        }),
      },
    });
    const body = (await (await GET()).json()) as { markers: { markerId: string; markerNumber: number | null }[] };
    expect(body.markers.map((m) => m.markerId)).toEqual(["y", "x", "z"]);
  });

  it("1000件を超える出店位置も全件返す（ページ分割で欠けない）", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({ id: `m${String(i).padStart(4, "0")}`, store_number: i + 1 }));
    const range = vi.fn(async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null }));
    auth.mockResolvedValue({
      adminClient: { from: () => ({ select: () => ({ order: () => ({ range }) }) }) },
    });
    const body = (await (await GET()).json()) as { markers: unknown[] };
    expect(body.markers).toHaveLength(1001);
    expect(range).toHaveBeenCalledTimes(2);
  });

  it("取得に失敗したら500を返す", async () => {
    auth.mockResolvedValue({
      adminClient: {
        from: () => ({
          select: () => ({ order: () => ({ range: async () => ({ data: null, error: { message: "boom" } }) }) }),
        }),
      },
    });
    expect((await GET()).status).toBe(500);
  });

  it("認可されないときは一覧を返さない", async () => {
    auth.mockResolvedValue({ error: NextResponse.json({ error: "forbidden" }, { status: 403 }) });
    expect((await GET()).status).toBe(403);
  });
});
