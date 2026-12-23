import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mock = vi.hoisted(() => ({
  context: vi.fn(), db: vi.fn(), days: vi.fn(), schedules: vi.fn(), plan: vi.fn(),
}));
vi.mock("@/lib/vendor/shopContext.server", () => ({ requireVendorContext: mock.context }));
vi.mock("@/lib/supabase/adminClient", () => ({ createTypedAdminClient: mock.db }));
vi.mock("@/lib/story/occurrences.server", () => ({ loadStoryOccurrences: mock.days }));
vi.mock("@/lib/market-schedule/read.server", () => ({ readPublicSchedulesByMarket: mock.schedules }));
vi.mock("@/lib/market-schedule/publicAssignments", () => ({ publicAssignmentsForDate: mock.plan }));

const thursday = { marketId: "thu", marketSlug: "mokuyo", marketName: "木曜市", date: "2026-12-17", status: "open" };
const sunday = { marketId: "sun", marketSlug: "nichiyo", marketName: "日曜市", date: "2026-12-20", status: "open" };
const nextSunday = { ...sunday, date: "2026-12-27" };
const cancelled = { ...thursday, date: "2026-12-24", status: "cancelled" };

beforeEach(() => {
  vi.resetAllMocks();
  mock.context.mockResolvedValue({ ok: true, vendorId: "own" });
  mock.days.mockResolvedValue({ occurrences: [thursday, sunday, cancelled, nextSunday] });
  mock.schedules.mockResolvedValue([
    { id: "thu", schedule: { places: [{ id: "thu-place" }] } },
    { id: "sun", schedule: { places: [{ id: "sun-place" }] } },
  ]);
  mock.db.mockReturnValue({
    from: (table: string) => ({
      select: () => ({
        eq: () => table === "markets" ? Promise.resolve({ data: [{ id: "thu", weekday: 4 }, { id: "sun", weekday: 0 }] }) : ({
          single: () => Promise.resolve({ data: { closed_dates: [sunday.date] } }),
          gte: () => ({ lte: () => Promise.resolve({ data: [] }) }),
        }),
      }),
    }),
  });
  mock.plan.mockImplementation((_schedule, _date, _legacy, _own, weekday) => weekday === 0 ? [{ vendor_id: "own" }] : []);
});

it("お休み登録と休市を除き、自店が出る最初の回を既定にする。別の市は選べる", async () => {
  const result = await GET();
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(await result.json()).toEqual({
    occurrences: [thursday, sunday, nextSunday],
    defaultKey: "sun:2026-12-27",
  });
  expect(mock.plan.mock.calls.map((call) => call[1])).toEqual([thursday.date, nextSunday.date]);
  expect(mock.context).toHaveBeenCalledWith({ permission: "post" });
  expect(mock.days).toHaveBeenCalledWith({ futureOnly: true });
});

it("自店の予定が不明なら他店や別の市を勝手に選ばない", async () => {
  mock.plan.mockReturnValue([]);
  expect(await (await GET()).json()).toEqual({ occurrences: [thursday, sunday, nextSunday], defaultKey: null });
});

it("投稿権限がないときはカレンダー・出店データを読まない", async () => {
  mock.context.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
  expect((await GET()).status).toBe(403);
  expect(mock.db).not.toHaveBeenCalled();
  expect(mock.days).not.toHaveBeenCalled();
});
