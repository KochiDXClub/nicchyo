import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import StoryPage from "./page";

const { load, notFound } = vi.hoisted(() => ({
  load: vi.fn(),
  notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }),
}));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/i18n/server", () => ({ getLocale: async () => "ja" }));
vi.mock("@/lib/story/occurrences.server", () => ({ loadStoryOccurrences: load }));
vi.mock("@/app/components/NavigationBar", () => ({
  default: () => <nav aria-label="戻るナビ"><a href="/map">マップにもどる</a></nav>,
}));
vi.mock("./components/OccurrencePosts", () => ({
  default: ({ query }: { query: string }) => <p>{query}</p>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  load.mockResolvedValue({ today: "2026-12-14", occurrences: [] });
});

const thursday = { marketId: "thu", marketSlug: "mokuyo", marketName: "木曜市", date: "2026-12-17", status: "open", note: null, count: 2 };
const sunday = { marketId: "sun", marketSlug: "nichiyo", marketName: "日曜市", date: "2026-12-20", status: "closed", note: null, count: 0 };

it("月から開催回を直接開ける。通常日は非操作で、休市が色だけに依存しない", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, sunday] });
  render(await StoryPage({ searchParams: Promise.resolve({}) }));
  const calendar = screen.getByRole("region", { name: "開催日を選ぶ" });
  const other = screen.getByRole("link", { name: /開催回の指定がない投稿・お知らせ/ });
  const map = screen.getByRole("link", { name: "マップにもどる" });
  expect(within(calendar).getByRole("link", { name: /木曜市、開催、投稿2件/ })).toHaveAttribute("href", "/story/mokuyo/2026-12-17");
  expect(within(calendar).getByRole("link", { name: /日曜市、休市/ })).toHaveTextContent("休市");
  expect(within(calendar).getByText("18").closest("a,button")).toBeNull();
  expect(other).toHaveAttribute("href", "/story/other");
  expect(other.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("月を切り替え、絞り込みのリンクにも表示中の月を残す", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, sunday, { ...sunday, date: "2027-01-03", status: "open" }] });
  render(await StoryPage({ searchParams: Promise.resolve({}) }));
  fireEvent.click(screen.getByRole("button", { name: "次の月" }));
  expect(screen.getByText("2027年1月")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "次の月" })).toBeDisabled();
  expect(screen.getByRole("link", { name: "日曜市" })).toHaveAttribute("href", "/story?month=2027-01&market=nichiyo");
  expect(screen.getByRole("link", { name: /日曜市、開催予定/ })).toHaveAttribute("href", "/story/nichiyo/2027-01-03");
});

it("同じ日に複数の市があるときだけ市の選択肢を開く", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, { ...sunday, date: thursday.date }] });
  render(await StoryPage({ searchParams: Promise.resolve({}) }));
  fireEvent.click(screen.getByRole("button", { name: /市を選ぶ/ }));
  const chooser = screen.getByRole("region", { name: /の市$/ });
  expect(within(chooser).getByRole("link", { name: /木曜市/ })).toHaveAttribute("href", "/story/mokuyo/2026-12-17");
  expect(within(chooser).getByRole("link", { name: /日曜市/ })).toHaveAttribute("href", "/story/nichiyo/2026-12-17");
});

it("開催回から戻った月と市を引き継ぐ", async () => {
  load.mockResolvedValue({ today: "2026-12-17", occurrences: [thursday, { ...sunday, date: "2027-01-03", status: "open" }] });
  render(await StoryPage({ searchParams: Promise.resolve({ market: "nichiyo", month: "2027-01" }) }));
  expect(screen.getByText("2027年1月")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /日曜市、開催予定/ })).toHaveAttribute("href", "/story/nichiyo/2027-01-03?market=nichiyo");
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
