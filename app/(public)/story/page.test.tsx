import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import StoryPage from "./page";

const { load, notFound } = vi.hoisted(() => ({
  load: vi.fn(),
  notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }),
}));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/i18n/server", () => ({ getLocale: async () => "ja" }));
vi.mock("@/lib/story/occurrences.server", () => ({ loadStoryOccurrences: load }));
vi.mock("./components/OccurrencePosts", () => ({
  default: ({ query }: { query: string }) => <p>{query}</p>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  load.mockResolvedValue({ today: "2026-12-14", occurrences: [] });
});

it("開催回が主役のまま、過去の開催より前に開催回未指定の投稿への入口を出す", async () => {
  render(await StoryPage({ searchParams: Promise.resolve({}) }));
  const upcoming = screen.getByRole("heading", { name: "これからの開催" });
  const link = screen.getByRole("link", { name: /開催回の指定がない投稿・お知らせ/ });
  const past = screen.getByRole("heading", { name: "過去の開催" });

  expect(link).toHaveAttribute("href", "/story/other");
  expect(upcoming.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(link.compareDocumentPosition(past) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
