import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MarketAttendanceCard from "./MarketAttendanceCard";

const market = {
  marketId: "market", marketName: "日曜市", marketSlug: "nichiyo",
  marketStatus: "open", date: "2026-12-27",
  response: null as boolean | null, canAttend: true, marketClosed: false,
};

function setup(option: Partial<typeof market> = {}) {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ options: [{ ...market, ...option }] }));
  vi.stubGlobal("fetch", fetch);
  render(<MarketAttendanceCard />);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

it("日付を示し、確認後だけ登録する。編集で両方の選択肢を使える", async () => {
  const fetch = setup()
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  expect(await screen.findByRole("heading", { name: "12月27日、日曜市に出店しますか？" })).toBeTruthy();

  const attend = screen.getByRole("button", { name: "出店する" });
  fireEvent.click(attend);
  const dialog = screen.getByRole("dialog", { name: "「出店する」で登録しますか？" });
  const back = within(dialog).getByRole("button", { name: "戻る" });
  expect(document.activeElement).toBe(back);
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(back);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(attend);

  fireEvent.click(attend);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "登録する" }));
  expect(fetch.mock.calls[1][1]).toMatchObject({
    method: "PUT", body: JSON.stringify({ marketId: "market", date: "2026-12-27", willAttend: true }),
  });
  expect(await screen.findByText("出店するで登録しました")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "出店する" })).toBeNull();
  const edit = screen.getByRole("button", { name: "出店状況を編集" });
  expect(document.activeElement).toBe(edit);

  fireEvent.click(edit);
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "出店しない" }));
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(within(screen.getByRole("dialog", { name: "「出店しない」で登録しますか？" })).getByRole("button", { name: "登録する" }));
  expect(fetch.mock.calls[2][1]).toMatchObject({
    method: "PUT", body: JSON.stringify({ marketId: "market", date: "2026-12-27", willAttend: false }),
  });
  expect(await screen.findByText("出店しないで登録しました")).toBeTruthy();
});

it("開催中止は操作を表示しない", async () => {
  setup({ marketClosed: true });
  expect(await screen.findByText("開催中止のため登録できません。")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("休み登録がある場合に誤って出店するを選べない", async () => {
  const fetch = setup({ canAttend: false });
  const attend = await screen.findByRole("button", { name: "出店する" }) as HTMLButtonElement;
  expect(attend.disabled).toBe(true);
  fireEvent.click(attend);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "出店しない" }));
  expect(screen.getByRole("dialog", { name: "「出店しない」で登録しますか？" })).toBeTruthy();
});

it("保存失敗をダイアログに出し、登録済みにしない", async () => {
  const fetch = setup().mockResolvedValueOnce(new Response(null, { status: 500 }));
  fireEvent.click(await screen.findByRole("button", { name: "出店する" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "登録する" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("保存できませんでした。もう一度お試しください。"));
  expect(screen.queryByText("出店するで登録しました")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("登録後に休み登録が追加されたときは、優先される休みを伝える", async () => {
  setup({ response: true, canAttend: false });
  expect(await screen.findByText("休み登録が優先されています")).toBeTruthy();
  expect(screen.queryByText("出店するで登録しました")).toBeNull();
  expect(screen.getByRole("button", { name: "出店状況を編集" })).toBeTruthy();
});
