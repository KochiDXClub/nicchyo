import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ShopReadPanel } from "./ShopReadPanel";

afterEach(() => vi.unstubAllGlobals());

it("明示操作でだけ計測し、並列時間を合計せず、未完了と再実行の失敗を区別する", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ durationMs: 85, tables: [
      { label: "vendors", durationMs: 80, rows: 1200, pages: 2, status: "ok" },
      { label: "products", durationMs: 40, rows: 1000, pages: 1, status: "truncated" },
      { label: "market_areas", durationMs: 20, rows: 0, pages: 1, status: "failed" },
    ] }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", fetcher);
  render(<ShopReadPanel />);
  expect(fetcher).not.toHaveBeenCalled();
  const button = screen.getByRole("button", { name: "取得時間を計測" });
  fireEvent.click(button);
  // 計測中は押しても動かない（フォーカスを残すため disabled ではなく aria-disabled で止める）
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(fetcher).toHaveBeenCalledWith("/api/admin/map-perf/shop-reads", { method: "POST" });
  expect(await screen.findByRole("status")).toHaveTextContent("全体 85.0 ms ・ 問い合わせ 4 回");
  expect(screen.getByText(/上限で打ち切り/)).toBeVisible();
  expect(screen.getByText(/取得失敗/)).toBeVisible();
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("計測回数の上限");
  expect(screen.queryByRole("status")).toBeNull();
});
