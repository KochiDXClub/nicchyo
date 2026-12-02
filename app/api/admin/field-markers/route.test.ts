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
          select: async () => ({
            data: [
              { id: "b", store_number: 22, latitude: 33.5, longitude: 133.5 },
              { id: "a", store_number: 12, latitude: 33.6, longitude: 133.6 },
            ],
            error: null,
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

  it("認可されないときは一覧を返さない", async () => {
    auth.mockResolvedValue({ error: NextResponse.json({ error: "forbidden" }, { status: 403 }) });
    expect((await GET()).status).toBe(403);
  });
});
