import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MarketCalendarView from "./MarketCalendarView";
import type { MarketCalendarDate } from "@/lib/market/calendar";

function date(marketId: "sun" | "thu", dateIso: string, status: MarketCalendarDate["status"] = "open"): MarketCalendarDate {
  return {
    marketId,
    marketName: marketId === "sun" ? "日曜市" : "木曜市",
    dateIso,
    dateLabel: dateIso,
    relativeLabel: "",
    isThisWeek: false,
    day: null,
    highlight: null,
    events: [],
    status,
  };
}

const dates = [
  date("thu", "2026-12-17"),
  date("sun", "2026-12-20"),
  date("thu", "2026-12-24"),
  date("sun", "2026-12-27"),
];

function pressedDay() {
  return screen
    .getByRole("region", { name: "月カレンダー" })
    .querySelector('button[aria-pressed="true"]')
    ?.getAttribute("aria-label");
}

describe("MarketCalendarView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T03:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("日めくりは出さず、月カレンダーを「開催予定」として出す", () => {
    render(<MarketCalendarView heading={<h1>市の開催カレンダー</h1>} dates={dates} monthDates={dates} />);
    expect(screen.getByRole("heading", { name: "開催予定" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "月で見る" })).toBeNull();
    expect(screen.queryByText("次の日曜市")).toBeNull();
  });

  it("次の開催日をはじめから開き、市を絞り込むとその市の次の開催日に切り替える", () => {
    render(<MarketCalendarView heading={<h1>市の開催カレンダー</h1>} dates={dates} monthDates={dates} />);
    expect(pressedDay()).toMatch(/12\/17（木）、木曜市、次の開催/);

    fireEvent.click(screen.getByRole("button", { name: "日曜市" }));
    expect(pressedDay()).toMatch(/12\/20（日）、次の開催/);
    // 日曜市だけを見ているときは木曜を塗らない
    expect(screen.queryByRole("button", { name: /12\/17（木）/ })).toBeNull();
  });

  it("中止の日は飛ばさず「次回」として見せ、予定だけの日は次の開催にしない", () => {
    const withEventOnly = [date("thu", "2026-12-16", null), date("sun", "2026-12-20", "cancelled")];
    render(<MarketCalendarView heading={<h1>見出し</h1>} dates={withEventOnly} monthDates={withEventOnly} />);
    expect(pressedDay()).toMatch(/12\/20（日）、日曜市、次の開催、荒天中止/);
    // 赤い日は緑の枠が見分けにくいので、濃い色の枠にする
    expect(screen.getByRole("button", { name: /12\/20（日）/ })).toHaveClass("border-nicchyo-ink");
  });
});
