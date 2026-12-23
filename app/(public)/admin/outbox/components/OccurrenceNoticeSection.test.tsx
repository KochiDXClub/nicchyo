import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OccurrenceNoticeSection } from "./OccurrenceNoticeSection";

const days = [
  { marketId: "sunday", marketSlug: "nichiyo", marketName: "日曜市", date: "2026-12-20", status: "open" },
  { marketId: "thursday", marketSlug: "mokuyo", marketName: "木曜市", date: "2026-12-24", status: "cancelled" },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("市を替えると前の日付を捨て、選んだ木曜市にだけ明示して公開する", async () => {
  const requests = vi.fn((_: string, init?: RequestInit) => Promise.resolve(
    init?.method ? Response.json({ ok: true }) : Response.json({ occurrences: days, notices: [] })
  ));
  vi.stubGlobal("fetch", requests);
  render(<OccurrenceNoticeSection />);
  const market = await screen.findByRole("combobox", { name: /市を選ぶ/ });
  const date = screen.getByRole("combobox", { name: /開催日を選ぶ/ });
  expect(date).toBeDisabled();
  fireEvent.change(market, { target: { value: "sunday" } });
  fireEvent.change(date, { target: { value: "2026-12-20" } });
  fireEvent.change(market, { target: { value: "thursday" } });
  expect(date).toHaveValue("");
  expect(screen.queryByRole("option", { name: /12月20日/ })).not.toBeInTheDocument();
  expect(screen.getByRole("option", { name: /中止/ })).toBeInTheDocument();
  fireEvent.change(date, { target: { value: "2026-12-24" } });
  expect(screen.getByRole("link", { name: /掲載先/ })).toHaveAttribute("href", "/story/mokuyo/2026-12-24");
  fireEvent.change(screen.getByRole("textbox", { name: /タイトル/ }), { target: { value: "木曜市のご案内" } });
  fireEvent.change(screen.getByRole("textbox", { name: /本文/ }), { target: { value: "開催状況をお知らせします。" } });
  expect(requests.mock.calls.filter(([, init]) => init?.method)).toHaveLength(0);
  const publish = screen.getByRole("button", { name: "この開催回に公開" });
  fireEvent.click(publish);
  fireEvent.click(publish);
  await screen.findByText(/木曜市のお知らせを公開しました/);
  const [write] = requests.mock.calls.filter(([, init]) => init?.method);
  expect(requests.mock.calls.filter(([, init]) => init?.method)).toHaveLength(1);
  expect(write[0]).toBe("/api/city/story-notices");
  expect(JSON.parse(String(write[1]?.body))).toEqual({
    marketId: "thursday", date: "2026-12-24", title: "木曜市のご案内", body: "開催状況をお知らせします。", published: true,
  });
});

it("編集で開催回を固定し、取り下げても削除せずに公開状態だけを変更する", async () => {
  const requests = vi.fn((_: string, init?: RequestInit) => Promise.resolve(
    init?.method ? Response.json({ ok: true }) : Response.json({
      occurrences: days,
      notices: [{ id: "notice-1", marketId: "sunday", date: "2026-12-20", title: "交通のお知らせ", body: "通行にご注意ください。", published: true }],
    })
  ));
  vi.stubGlobal("fetch", requests);
  render(<OccurrenceNoticeSection />);
  fireEvent.click(await screen.findByRole("button", { name: "交通のお知らせを編集" }));
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "公開を取り下げる" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("お知らせを非公開にしました"));
  const [write] = requests.mock.calls.filter(([, init]) => init?.method);
  expect(write[0]).toBe("/api/city/story-notices/notice-1");
  expect(write[1]?.method).toBe("PATCH");
  expect(JSON.parse(String(write[1]?.body))).toEqual({ title: "交通のお知らせ", body: "通行にご注意ください。", published: false });
});
