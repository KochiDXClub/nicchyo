import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CityVendorIntention } from "./CityVendorIntention";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("取得失敗は再試行でき、少数の件数はゼロと区別する", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({
      season: { title: "来季の調査", opensOn: "2026-12-01", closesOn: "2026-12-31" },
      summary: {
        minReportable: 3,
        respondents: null,
        chomes: [{ chome: 1, name: "一丁目", count: null }, { chome: 2, name: "二丁目", count: 0 }],
        places: [{ placeId: "p1", storeNumber: 15, name: "東側", count: null }],
      },
    }));
  vi.stubGlobal("fetch", fetcher);
  render(<CityVendorIntention />);
  expect(await screen.findByRole("alert")).toHaveTextContent("出店意向を取得できませんでした");
  fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
  expect(await screen.findByRole("heading", { name: "来季の調査" })).toBeInTheDocument();
  const items = screen.getAllByRole("listitem");
  expect(within(items[0]).getByText("少数のため非表示")).toBeInTheDocument();
  expect(within(items[1]).getByText("0店")).toBeInTheDocument();
  expect(within(items[2]).getByText("少数のため非表示")).toBeInTheDocument();
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/city/vendor-intention", "/api/city/vendor-intention"]);
});
