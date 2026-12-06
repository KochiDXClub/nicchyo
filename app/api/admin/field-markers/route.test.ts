import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: auth }));
import { GET } from "./route";

beforeEach(() => vi.clearAllMocks());

type Fixture = {
  markers?: unknown[] | null;
  markerError?: { message: string } | null;
  markets?: unknown[] | null;
  marketError?: { message: string } | null;
  range?: (from: number, to: number) => Promise<unknown>;
};

/** テーブルごとに別の結果を返す、最小限の Supabase 風クライアント */
function client(f: Fixture) {
  return {
    from: (table: string) => {
      if (table === "markets") {
        return {
          select: () => ({
            order: async () => ({ data: f.markets ?? [], error: f.marketError ?? null }),
          }),
        };
      }
      if (table === "market_locations") {
        return {
          select: () => ({
            order: () => ({
              range:
                f.range ??
                (async () => ({ data: f.markers ?? [], error: f.markerError ?? null })),
            }),
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
}

const MARKET = "m-sunday";
const OTHER = "m-other";

describe("GET /api/admin/field-markers", () => {
  it("市の一覧と、出店位置（市の id・番号つき）を返す。座標は返さない", async () => {
    auth.mockResolvedValue({
      adminClient: client({
        markets: [{ id: MARKET, name: "日曜市" }],
        markers: [
          { id: "b", market_id: MARKET, store_number: 22, latitude: 33.5, longitude: 133.5 },
          { id: "a", market_id: MARKET, store_number: 12, latitude: 33.6, longitude: 133.6 },
        ],
      }),
    });
    const body = (await (await GET()).json()) as { markets: unknown[]; markers: Record<string, unknown>[] };
    expect(body.markets).toEqual([{ id: MARKET, name: "日曜市" }]);
    expect(body.markers).toEqual([
      { markerId: "a", marketId: MARKET, markerNumber: 12 },
      { markerId: "b", marketId: MARKET, markerNumber: 22 },
    ]);
    expect(body.markers[0]).not.toHaveProperty("latitude");
  });

  it("番号がないものは末尾に、並びが崩れない", async () => {
    auth.mockResolvedValue({
      adminClient: client({
        markets: [],
        markers: [
          { id: "x", market_id: MARKET, store_number: null },
          { id: "y", market_id: MARKET, store_number: 5 },
          { id: "z", market_id: MARKET, store_number: null },
        ],
      }),
    });
    const body = (await (await GET()).json()) as { markers: { markerId: string }[] };
    expect(body.markers.map((m) => m.markerId)).toEqual(["y", "x", "z"]);
  });

  it("1000件を超える出店位置も全件返す（ページ分割で欠けない）", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({ id: `m${String(i).padStart(4, "0")}`, market_id: MARKET, store_number: i + 1 }));
    const range = vi.fn(async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null }));
    auth.mockResolvedValue({ adminClient: client({ markets: [], range }) });
    const body = (await (await GET()).json()) as { markers: unknown[] };
    expect(body.markers).toHaveLength(1001);
    expect(range).toHaveBeenCalledTimes(2);
  });

  it("出店位置か市の取得に失敗したら500を返す", async () => {
    auth.mockResolvedValue({ adminClient: client({ markers: null, markerError: { message: "boom" } }) });
    expect((await GET()).status).toBe(500);
    auth.mockResolvedValue({ adminClient: client({ markets: null, marketError: { message: "boom" } }) });
    expect((await GET()).status).toBe(500);
  });

  it("別の市の出店位置も返す（絞り込みは画面で行う）", async () => {
    auth.mockResolvedValue({
      adminClient: client({
        markets: [{ id: MARKET, name: "日曜市" }, { id: OTHER, name: "別の市" }],
        markers: [{ id: "o", market_id: OTHER, store_number: 1 }],
      }),
    });
    const body = (await (await GET()).json()) as { markers: { marketId: string }[] };
    expect(body.markers[0].marketId).toBe(OTHER);
  });

  it("認可されないときは一覧を返さない", async () => {
    auth.mockResolvedValue({ error: NextResponse.json({ error: "forbidden" }, { status: 403 }) });
    expect((await GET()).status).toBe(403);
  });
});
