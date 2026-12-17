import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MarketMonthCalendar from "./MarketMonthCalendar";
import type { MarketEvent } from "@/lib/market/calendar";

const event = {
  id: "e1",
  title: "文旦フェア",
  description: null,
  event_date: "2026-12-06",
  end_date: null,
  start_time: "10:00:00",
  end_time: null,
  location: null,
  category: "event",
  image_url: null,
  highlight_dates: [],
  is_published: true,
} as MarketEvent;

describe("MarketMonthCalendar", () => {
  beforeEach(() => {
    // 12月の表示になるよう、今日を12/1 にそろえる（日付判定を固定する）
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T03:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("予定の件数と中止の日を文字で示し、タップで予定を見せる", () => {
    const onOpenDay = vi.fn();
    render(
      <MarketMonthCalendar
        events={[event]}
        days={[{ market_date: "2026-12-13", status: "cancelled" }]}
        onOpenDay={onOpenDay}
      />
    );

    expect(screen.getByText("2026年12月")).toBeTruthy();
    expect(screen.getByRole("button", { name: /12\/6（日）、開催、予定1件/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /12\/13（日）、荒天中止/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /12\/6（日）、開催、予定1件/ }));
    expect(screen.getByText("文旦フェア")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "この日のカードを開く" }));
    expect(onOpenDay).toHaveBeenCalledWith("2026-12-06");
  });

  it("getDayInfo で渡した日だけを開催日にし、木曜も塗れる", () => {
    const info = (dateIso: string, status: "open" | null = "open") => ({
      dateIso,
      isMarketDay: true,
      status,
      tone: status ? ("open" as const) : ("none" as const),
      events: [],
      label: "木曜市",
    });
    const days = new Map([["2026-12-10", info("2026-12-10")]]);
    render(<MarketMonthCalendar getDayInfo={(iso) => days.get(iso)} />);
    expect(screen.getByRole("button", { name: /12\/10（木）、木曜市、開催/ })).toBeTruthy();
    // 渡していない日曜は未定として空けて描き、タップできない
    expect(screen.queryByRole("button", { name: /12\/6（日）/ })).toBeNull();
  });

  it("次の開催日を色の付いた太枠で目立たせ、はじめからその日を開いておく", () => {
    const days = new Map([
      ["2027-01-03", { dateIso: "2027-01-03", isMarketDay: true, status: "open" as const, tone: "open" as const, events: [event] }],
    ]);
    render(
      <MarketMonthCalendar
        getDayInfo={(iso) => days.get(iso)}
        initialSelectedIso="2027-01-03"
        emphasizedIso="2027-01-03"
      />
    );
    // 今日が12月でも、次の開催日の月を出す
    expect(screen.getByText("2027年1月")).toBeTruthy();
    const day = screen.getByRole("button", { name: /1\/3（日）、次の開催、開催、予定1件/ });
    expect(day).toHaveAttribute("aria-pressed", "true");
    // 文字の印ではなく枠で目立たせる。読み上げは aria-label の「次の開催」で伝える
    expect(day).toHaveClass("border-leaf-deep");
    expect(screen.queryByText("次回")).toBeNull();
    // 開いた日の予定がはじめから見える
    expect(screen.getByText("文旦フェア")).toBeTruthy();
  });

  it("月を切り替えられる", () => {
    render(<MarketMonthCalendar events={[]} days={[]} onOpenDay={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "次の月" }));
    expect(screen.getByText("2027年1月")).toBeTruthy();
  });
});
