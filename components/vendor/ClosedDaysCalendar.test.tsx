import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const fetchClosedDates = vi.fn();
const saveClosedDates = vi.fn();

vi.mock("@/app/vendor/_services/closedDatesService", () => ({
  fetchClosedDates: (...args: unknown[]) => fetchClosedDates(...args),
  saveClosedDates: (...args: unknown[]) => saveClosedDates(...args),
}));

import ClosedDaysCalendar from "./ClosedDaysCalendar";

// 2026-12-02（水）。次の日曜は 12-06、その次は 12-13
const SUN1 = "2026-12-06";
const SUN2 = "2026-12-13";

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const stripButton = (day: string) =>
  screen.getAllByRole("button").find((b) => b.getAttribute("aria-pressed") !== null && b.textContent?.includes(day))!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 2, 10));
  fetchClosedDates.mockReset();
  saveClosedDates.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("ClosedDaysCalendar", () => {
  it("出店を断定せず、日曜日だけを操作でき、月を標準の選択欄から変更できる", async () => {
    fetchClosedDates.mockResolvedValue([]);
    saveClosedDates.mockResolvedValue(undefined);
    render(<ClosedDaysCalendar vendorId="v-1" />);

    const upcoming = within(screen.getByRole("group", { name: "直近の日曜日" }));
    const date = upcoming.getByRole("button", { name: "2026年12月6日（日）の休み" });
    await waitFor(() => expect(date).toBeEnabled());
    expect(date).toHaveTextContent("休み未登録");
    const month = screen.getByRole("combobox", { name: "表示する年月" });
    fireEvent.change(month, { target: { value: String(2027 * 12) } });
    const days = within(screen.getByRole("group", { name: "2027年1月のカレンダー" }));
    expect(days.getAllByRole("button")).toHaveLength(5); // 日曜以外は操作不可
    expect(days.getByRole("button", { name: "2027年1月3日（日）の休み" })).toBeEnabled();

    fireEvent.click(date);
    expect(date).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("保存しました"));
  });

  it("読み込みに失敗したら操作させず、もう一度読み込める", async () => {
    fetchClosedDates.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([SUN2]);
    render(<ClosedDaysCalendar vendorId="v-1" variant="strip" />);

    expect(await screen.findByText("出店しない日を読み込めませんでした")).toBeInTheDocument();
    expect(stripButton("6")).toBeDisabled();
    fireEvent.click(stripButton("6"));
    expect(saveClosedDates).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    await waitFor(() => expect(stripButton("13")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByText("出店しない日を読み込めませんでした")).not.toBeInTheDocument();
  });

  it("保存中のタップは待たせ、終わってから最新の内容でまとめて送る", async () => {
    fetchClosedDates.mockResolvedValue([]);
    const first = deferred();
    saveClosedDates.mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    render(<ClosedDaysCalendar vendorId="v-1" variant="strip" />);
    await waitFor(() => expect(stripButton("6")).toBeEnabled());

    fireEvent.click(stripButton("6"));
    fireEvent.click(stripButton("13"));
    expect(saveClosedDates).toHaveBeenCalledTimes(1);
    expect(saveClosedDates).toHaveBeenLastCalledWith("v-1", [SUN1]);

    await act(async () => first.resolve());
    await waitFor(() => expect(saveClosedDates).toHaveBeenCalledTimes(2));
    expect(saveClosedDates).toHaveBeenLastCalledWith("v-1", [SUN1, SUN2]);
  });

  it("保存に失敗したら、最後に保存できた内容へ戻して伝える", async () => {
    fetchClosedDates.mockResolvedValue([SUN2]);
    saveClosedDates.mockRejectedValue(new Error("denied"));
    render(<ClosedDaysCalendar vendorId="v-1" variant="strip" />);
    await waitFor(() => expect(stripButton("13")).toHaveAttribute("aria-pressed", "true"));

    fireEvent.click(stripButton("6"));

    expect(await screen.findByText("保存できませんでした。もう一度タップしてください")).toBeInTheDocument();
    expect(stripButton("6")).toHaveAttribute("aria-pressed", "false");
    expect(stripButton("13")).toHaveAttribute("aria-pressed", "true");
  });
});
