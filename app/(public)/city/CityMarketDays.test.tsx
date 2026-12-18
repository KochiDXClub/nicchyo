import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatEventDate, getUpcomingSundayIso } from "@/lib/market/calendar";
import { CityMarketDays } from "./CityMarketDays";

vi.mock("@/lib/admin/toast", () => ({ showToast: { error: vi.fn(), success: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("高知市の開催状況", () => {
  it("取得失敗を未設定と表示せず、再取得後だけ編集を表示する", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ days: [], history: [] }));
    vi.stubGlobal("fetch", request);
    render(<CityMarketDays />);
    expect(await screen.findByRole("alert")).toHaveTextContent("開催状況を取得できませんでした");
    expect(screen.queryByRole("button", { name: /保存する/ })).not.toBeInTheDocument();
    expect(screen.queryByText("まだ更新はありません。")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(await screen.findByText("まだ更新はありません。")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /保存する/ })).toHaveLength(4);
    expect(request.mock.calls.map(([path]) => path)).toEqual(["/api/city/market-days", "/api/city/market-days"]);
  });

  it("日曜市の中止を選んだだけでは公開せず、高知市APIに1回だけ保存する", async () => {
    const date = getUpcomingSundayIso();
    const draft = { market_date: date, status: "cancelled", note: null, updated_at: "2026-12-18T00:00:00Z" };
    let published = false;
    const request = vi.fn((_path: string, options?: RequestInit) => {
      if (options?.method === "PUT") {
        published = true;
        return Promise.resolve(Response.json({ day: draft }));
      }
      return Promise.resolve(Response.json({ days: published ? [draft] : [], history: [] }));
    });
    vi.stubGlobal("fetch", request);
    render(<CityMarketDays />);
    expect(await screen.findByRole("region", { name: formatEventDate(date) })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /荒天などで中止/ })[0]);
    expect(screen.getByText("未保存の変更があります")).toBeInTheDocument();
    expect(request.mock.calls.filter(([, options]) => options?.method === "PUT")).toHaveLength(0);
    const save = screen.getAllByRole("button", { name: /保存する/ })[0];
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByText(/公開中：/)).toHaveTextContent("中止"));
    const [write] = request.mock.calls.filter(([, options]) => options?.method === "PUT");
    expect(request.mock.calls.filter(([, options]) => options?.method === "PUT")).toHaveLength(1);
    expect(write[0]).toBe("/api/city/market-days");
    expect(JSON.parse(String(write[1]?.body))).toEqual({ market_date: date, status: "cancelled", note: null });
  });
});
