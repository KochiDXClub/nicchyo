import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { toIsoDate, type MarketCalendar } from "@/lib/market/calendar";
import NextSundayMarket, { nextSundayMarketDate } from "./NextSundayMarket";

const useMarketCalendar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/market/useMarketCalendar", () => ({ useMarketCalendar }));

const calendar: MarketCalendar = {
  // Saturday UTC, but Sunday in Kochi.
  todayIso: toIsoDate(new Date("2026-12-19T15:30:00Z")),
  markets: [
    { id: "s", slug: "nichiyo", name: "日曜市", weekday: 0, days: [], events: [] },
    { id: "m", slug: "monday", name: "月曜市", weekday: 1, days: [], events: [] },
  ],
};

describe("出店者向けの日曜市開催日", () => {
  it("端末の土曜・UTCに関係なくJSTで今日の日曜市を表示する", () => {
    useMarketCalendar.mockReturnValue({ calendar, loading: false, error: false });
    render(<NextSundayMarket />);
    expect(screen.getByText("今日の日曜市：12/20（日）")).toBeInTheDocument();
  });

  it("休市・中止を飛ばし、別の市の開催日を表示しない", () => {
    expect(nextSundayMarketDate({
      ...calendar,
      markets: [
        { ...calendar.markets[0], days: [
          { market_date: "2026-12-20", status: "cancelled", note: null },
          { market_date: "2026-12-27", status: "closed", note: null },
        ] },
        calendar.markets[1],
      ],
    })?.dateIso).toBe("2027-01-03");
  });

  it("取得失敗時は開催を推測しない", () => {
    useMarketCalendar.mockReturnValue({ calendar: { todayIso: "", markets: [] }, loading: false, error: true });
    render(<NextSundayMarket />);
    expect(screen.getByText("次の日曜市の開催日は未確認")).toBeInTheDocument();
  });
});
