import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MarketCalendarDate } from "@/lib/market/calendar";
import MarketStatusBar from "./MarketStatusBar";

const { canOpen } = vi.hoisted(() => ({ canOpen: vi.fn(() => true) }));
vi.mock("@/lib/pageVisibility/PageVisibilityContext", () => ({
  usePageVisibility: () => ({ isLinkVisible: canOpen }),
}));

const date: MarketCalendarDate = {
  marketId: "sun", marketName: "日曜市", dateIso: "2026-12-27", dateLabel: "12/27（日）",
  relativeLabel: "あと5日", isThisWeek: true, day: null, events: [], highlight: null, status: "cancelled",
};

afterEach(() => canOpen.mockReset());

it("地図の中止告知から同日を選択した近況へ進める", () => {
  render(<MarketStatusBar date={date} />);
  expect(screen.getByRole("link", { name: /荒天中止/ })).toHaveAttribute("href", "/story?date=2026-12-27");
});

it("近況が非公開でも中止は地図に表示し、リンクだけを出さない", () => {
  canOpen.mockReturnValueOnce(false);
  render(<MarketStatusBar date={date} />);
  expect(screen.getByText("荒天中止")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
