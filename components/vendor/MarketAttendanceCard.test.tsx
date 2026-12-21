import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MarketAttendanceCard from "./MarketAttendanceCard";

const market = {
  marketId: "market", marketName: "日曜市", marketSlug: "nichiyo",
  marketStatus: "open", date: "2026-12-27",
};

afterEach(() => vi.unstubAllGlobals());

it("対象の日付を示し、明示操作後に保存し、取消を出す", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ options: [{ ...market, status: "unconfirmed" }] }))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetch);
  render(<MarketAttendanceCard />);
  const confirm = await screen.findByRole("button", { name: /12月27日.*日曜市.*出店します/ });
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(confirm);
  expect(fetch.mock.calls[1][1]).toMatchObject({
    method: "PUT", body: JSON.stringify({ marketId: "market", date: "2026-12-27", confirm: true }),
  });
  const undo = await screen.findByRole("button", { name: /確認を取り消す/ });
  fireEvent.click(undo);
  expect(fetch.mock.calls[2][1]).toMatchObject({
    method: "PUT", body: JSON.stringify({ marketId: "market", date: "2026-12-27", confirm: false }),
  });
  await waitFor(() => expect(screen.queryByText("確認済み")).toBeNull());
});

it("休みの日には確認ボタンを出さない", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ options: [{ ...market, status: "closed" }] })));
  render(<MarketAttendanceCard />);
  expect(await screen.findByText("休み・中止のため確認できません")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /出店します/ })).toBeNull();
});
