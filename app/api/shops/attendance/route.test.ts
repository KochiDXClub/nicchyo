import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  visible: vi.fn(), vendor: vi.fn(), occurrences: vi.fn(), from: vi.fn(), confirmation: vi.fn(),
}));
vi.mock("@/lib/pageVisibility/server", () => ({ isPathVisibleToCurrentUser: m.visible }));
vi.mock("@/lib/market/attendance.server", () => ({ nextAttendanceOccurrences: m.occurrences }));
vi.mock("@/lib/supabase/adminClient", () => ({ createTypedAdminClient: () => ({ from: m.from }) }));
vi.mock("@/lib/supabase/anonClient", () => ({
  createAnonClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: m.vendor }) }) }) }),
}));

import { GET } from "./route";

const marketId = "12345678-1234-4234-a234-123456789abc";
const vendorId = "12345678-1234-4234-a234-123456789abd";
const row = { marketId, marketSlug: "nichiyo", marketName: "日曜市", date: "2026-12-27", marketStatus: "open" };
const request = new Request(`https://example.invalid/api/shops/attendance?marketId=${marketId}&vendorId=${vendorId}`);

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-26T00:00:00+09:00"));
  m.visible.mockResolvedValue(true);
  m.vendor.mockResolvedValue({ data: { closed_dates: [] } });
  m.occurrences.mockResolvedValue(new Map([[marketId, row]]));
  m.confirmation.mockResolvedValue({ data: { will_attend: true } });
  const query = { eq: vi.fn(), maybeSingle: m.confirmation };
  query.eq.mockReturnValue(query);
  m.from.mockReturnValue({ select: () => query });
});
afterEach(() => vi.useRealTimers());

it("確認済みなら開催日と状態だけ返し、キャッシュしない", async () => {
  const res = await GET(request);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(await res.json()).toEqual({
    attendance: { date: row.date, marketName: row.marketName, status: "confirmed", marketClosed: false },
  });
});

it("通常の営業予定だけの店は未確認", async () => {
  m.confirmation.mockResolvedValue({ data: null });
  const res = await GET(request);
  expect(await res.json()).toMatchObject({ attendance: { status: "unconfirmed" } });
});

it("明示的に出店しない回答をお休みとして表示し、未回答と混同しない", async () => {
  m.confirmation.mockResolvedValue({ data: { will_attend: false } });
  expect(await (await GET(request)).json()).toMatchObject({
    attendance: { status: "closed", marketClosed: false },
  });
});

it("中止や休みの後は確認が残っていても赤表示にし、確認の行を読まない", async () => {
  m.occurrences.mockResolvedValueOnce(new Map([[marketId, { ...row, marketStatus: "closed" }]]));
  expect(await (await GET(request)).json()).toMatchObject({ attendance: { status: "closed", marketClosed: true } });
  m.vendor.mockResolvedValueOnce({ data: { closed_dates: [row.date] } });
  expect(await (await GET(request)).json()).toMatchObject({ attendance: { status: "closed", marketClosed: false } });
  expect(m.from).not.toHaveBeenCalled();
});

it("非公開の店舗または市は状態を返さない", async () => {
  m.vendor.mockResolvedValueOnce({ data: null });
  expect((await GET(request)).status).toBe(404);
  m.occurrences.mockResolvedValueOnce(new Map());
  expect((await GET(request)).status).toBe(404);
  expect(m.from).not.toHaveBeenCalled();
});
