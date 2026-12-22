import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StoryPage from "./page";
import StoryOccurrencePage from "./[market]/[date]/page";

const { load, notFound } = vi.hoisted(() => ({
  load: vi.fn(),
  notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }),
}));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/i18n/server", () => ({ getLocale: async () => "ja" }));
vi.mock("@/lib/story/occurrences.server", () => ({ loadStoryOccurrences: load, loadStoryNotices: async () => [] }));
vi.mock("@/lib/market/publicMarkets.server", () => ({
  fetchPublicMarkets: async () => [{ slug: "mokuyo", name: "木曜市" }, { slug: "nichiyo", name: "日曜市" }],
}));
vi.mock("@/app/components/NavigationBar", () => ({
  default: () => <nav aria-label="戻るナビ"><a href="/map">マップにもどる</a></nav>,
}));
vi.mock("./components/OccurrencePosts", () => ({
  default: ({ query }: { query: string }) => <p>{query}</p>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/story");
  vi.setSystemTime(new Date("2026-12-17T03:00:00Z"));
  load.mockResolvedValue({ today: "2026-12-14", occurrences: [] });
});

afterEach(() => vi.useRealTimers());

const thursday = { marketId: "thu", marketSlug: "mokuyo", marketName: "木曜市", date: "2026-12-17", status: "open", note: null, count: 2 };
const sunday = { marketId: "sun", marketSlug: "nichiyo", marketName: "日曜市", date: "2026-12-20", status: "closed", note: null, count: 0 };

it("初期選択から近況へ進め、日を押すと遷移せずに選択内容を更新する", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, sunday] });
  render(await StoryPage({ searchParams: Promise.resolve({}) }));
  const calendar = screen.getByRole("region", { name: "開催日を選ぶ" });
  const other = screen.getByRole("link", { name: /開催回の指定がない投稿・お知らせ/ });
  const map = screen.getByRole("link", { name: "マップにもどる" });
  const original = within(calendar).getByRole("button", { name: /木曜市、開催、投稿2件/ });
  const closed = within(calendar).getByRole("button", { name: /日曜市、休市/ });
  expect(original).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("link", { name: "この日の近況を見る" })).toHaveAttribute("href", "/story/mokuyo/2026-12-17");
  expect(closed).toHaveTextContent("休市");
  fireEvent.click(closed);
  expect(window.location.pathname).toBe("/story");
  expect(new URLSearchParams(window.location.search).get("date")).toBe("2026-12-20");
  expect(closed).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("heading", { name: /12\/20/ })).toHaveFocus();
  expect(screen.getByRole("link", { name: "この日の近況を見る" })).toHaveAttribute("href", "/story/nichiyo/2026-12-20");
  expect(within(calendar).getByText("18").closest("a,button")).toBeNull();
  expect(other).toHaveAttribute("href", "/story/other");
  expect(other.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("月送りで市を保持し、表示月だけを取得する", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, sunday] });
  render(await StoryPage({ searchParams: Promise.resolve({ month: "2026-12", market: "nichiyo" }) }));
  expect(load).toHaveBeenCalledWith(expect.objectContaining({ withCounts: true, month: "2026-12" }));
  expect(screen.getByRole("link", { name: "次の月" })).toHaveAttribute("href", "/story?month=2027-01&market=nichiyo");
  expect(screen.getByRole("link", { name: "前の月" })).toHaveAttribute("href", "/story?month=2026-11&market=nichiyo");
});

it("古い開催回の直リンクでその月を取得し、過去の情報と明示する", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [{ ...thursday, date: "2026-01-01" }] });
  render(await StoryOccurrencePage({
    params: Promise.resolve({ market: "mokuyo", date: "2026-01-01" }),
    searchParams: Promise.resolve({ market: "mokuyo" }),
  }));
  expect(load).toHaveBeenCalledWith({ month: "2026-01" });
  expect(screen.getByText(/現在の出店・販売状況とは異なる/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "近況に戻る" })).toHaveAttribute("href", "/story?month=2026-01&date=2026-01-01&market=mokuyo#day-2026-01-01");
});

it("同じ日に複数の市があるときは、市ごとの近況に進める", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, { ...sunday, date: thursday.date }] });
  render(await StoryPage({ searchParams: Promise.resolve({}) }));
  const chooser = screen.getByRole("region", { name: /12\/17/ });
  expect(within(chooser).getByRole("link", { name: /木曜市/ })).toHaveAttribute("href", "/story/mokuyo/2026-12-17");
  expect(within(chooser).getByRole("link", { name: /日曜市/ })).toHaveAttribute("href", "/story/nichiyo/2026-12-17");
});

it("旧カレンダーや地図から日付だけ受け取ったときも、表示月と選択日を復元する", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [{ ...sunday, date: "2027-02-07", status: "special" }] });
  render(await StoryPage({ searchParams: Promise.resolve({ date: "2027-02-07", market: "nichiyo" }) }));
  expect(load).toHaveBeenCalledWith(expect.objectContaining({ withCounts: true, month: "2027-02" }));
  expect(screen.getByRole("button", { name: /2\/7.*特別開催/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("link", { name: "この日の近況を見る" })).toHaveAttribute("href", "/story/nichiyo/2027-02-07?market=nichiyo");
  expect(screen.getByRole("link", { name: "情報のまちがいを知らせる" })).toHaveAttribute("href", "/contact?category=bug#corrections");
});

it("開催回から戻った月と市を引き継ぐ", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, { ...sunday, date: "2027-01-03", status: "open" }, { ...sunday, date: "2027-01-10", status: "open" }] });
  render(await StoryPage({ searchParams: Promise.resolve({ market: "nichiyo", month: "2027-01", date: "2027-01-10" }) }));
  expect(screen.getAllByText("2027年1月")[0]).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /1\/10.*日曜市/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("link", { name: "この日の近況を見る" })).toHaveAttribute("href", "/story/nichiyo/2027-01-10?market=nichiyo");
});

it("不正な投稿リンクは開催回を取得せずに404扱いにする", async () => {
  await expect(StoryPage({ searchParams: Promise.resolve({ content: "bad-id" }) })).rejects.toThrow("NOT_FOUND");
  expect(notFound).toHaveBeenCalledOnce();
  expect(load).not.toHaveBeenCalled();
});

it("既存の有効な投稿リンクはビューアを開き、不要な開催回・件数取得をしない", async () => {
  const content = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
  render(await StoryPage({ searchParams: Promise.resolve({ content }) }));
  expect(screen.getByText(`content=${content}`)).toBeInTheDocument();
  expect(load).not.toHaveBeenCalled();
});

it("月の取得に失敗しても開催回未指定の投稿と地図までの導線を残す", async () => {
  load.mockRejectedValueOnce(new Error("fixture: calendar unavailable"));

  render(await StoryPage({ searchParams: Promise.resolve({ month: "2026-08", market: "mokuyo" }) }));

  expect(screen.getByRole("alert")).toHaveTextContent("開催回を取得できませんでした");
  expect(screen.queryByRole("region", { name: "開催日を選ぶ" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: /開催回の指定がない投稿・お知らせ/ }))
    .toHaveAttribute("href", "/story/other?market=mokuyo&month=2026-08");
  expect(screen.getByRole("link", { name: "マップにもどる" })).toHaveAttribute("href", "/map");
});
