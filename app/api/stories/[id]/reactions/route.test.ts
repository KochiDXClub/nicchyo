// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const insert = vi.fn();
let lookupError: unknown = null;
let countError: unknown = null;

vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => ({
    from: () => {
      let head = false;
      const chain: Record<string, unknown> = {};
      chain.select = (_cols: string, opts?: { head?: boolean }) => ((head = !!opts?.head), chain);
      chain.eq = () => chain;
      chain.maybeSingle = async () => ({ data: null, error: lookupError });
      chain.insert = async (row: unknown) => (insert(row), { error: null });
      chain.then = (resolve: (v: unknown) => void) => resolve(head ? { count: 3, error: countError } : { data: [], error: null });
      return chain;
    },
  }),
}));

import { GET, POST } from "./route";

const ID = "00000000-0000-4000-8000-000000000001";
const KEY = "0123456789abcdef0123";
const params = { params: Promise.resolve({ id: ID }) };

beforeEach(() => {
  vi.clearAllMocks();
  lookupError = null;
  countError = null;
});

describe("/api/stories/[id]/reactions", () => {
  it("数を読めなかったら 0 件として返さず 500 にする", async () => {
    countError = { message: "boom" };
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await GET(new Request(`http://localhost/api/stories/${ID}/reactions?visitorKey=${KEY}`), params);

    expect(res.status).toBe(500);
  });

  it("押しているかを読めなかったら、挿入に進まず 500 にする（解除のつもりのタップを挿入にしない）", async () => {
    lookupError = { message: "boom" };

    const res = await POST(
      new Request(`http://localhost/api/stories/${ID}/reactions`, { method: "POST", body: JSON.stringify({ visitorKey: KEY }) }),
      params,
    );

    expect(res.status).toBe(500);
    expect(insert).not.toHaveBeenCalled();
  });
});
