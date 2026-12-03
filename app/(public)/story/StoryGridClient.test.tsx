import React from "react";
import { render, screen, act, fireEvent, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import StoryGridClient from "./StoryGridClient";
import type { StoryItem } from "./types";
import { fetchReactionCounts } from "@/lib/story/reactions";

// ナビゲーションバーは Auth/Bag/Menu の各 Context に依存するため、
// このテストの対象外としてスタブに差し替える
vi.mock("@/app/components/NavigationBar", () => ({
  default: () => <div data-testid="navigation-bar-stub" />,
}));

vi.mock("@/lib/story/reactions", () => ({
  fetchReactionCounts: vi.fn().mockResolvedValue({ counts: {}, reactedIds: [] }),
  fetchReactionState: vi.fn().mockResolvedValue({ count: 0, reacted: false }),
  toggleReaction: vi.fn().mockResolvedValue({ count: 1, reacted: true }),
}));

// シートの開閉アニメーションを待たずに結果を確かめるため、動きを減らす設定で描く
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof import("framer-motion")>()),
  useReducedMotion: () => true,
}));

function makeStory(overrides: Partial<StoryItem>): StoryItem {
  return {
    id: "id",
    body: null,
    image_url: "https://example.supabase.co/storage/v1/object/public/stories/x.jpg",
    expires_at: "2099-01-01T00:00:00.000Z",
    created_at: new Date().toISOString(), // 「今週」扱い
    vendor: { id: "v", shop_name: "出店者", shop_image_url: null, store_number: 1 },
    ...overrides,
  };
}

const STORIES = [
  makeStory({ id: "a", vendor: { id: "v1", shop_name: "八百屋A", shop_image_url: null, store_number: 1 } }),
  makeStory({ id: "b", vendor: { id: "v2", shop_name: "八百屋B", shop_image_url: null, store_number: 1002 } }),
];

function mockViewport({ desktop }: { desktop: boolean }) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: desktop,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }))
  );
}

async function renderPage(stories: StoryItem[] = STORIES) {
  vi.spyOn(global, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    return {
      ok: true,
      json: async () => (url.includes("/api/stories") ? stories : {}),
    } as Response;
  });
  render(<StoryGridClient />);
  // /api/stories のフェッチ完了を待つ
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("StoryGridClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  it("スマホでは一覧を先に表示し、投稿を選ぶと全画面で再生する", async () => {
    mockViewport({ desktop: false });
    await renderPage();

    expect(screen.queryByTestId("story-peek-sheet")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "近況", level: 1 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "八百屋Aの投稿を見る" }));
    expect(await screen.findByLabelText("ハートを送る")).toBeInTheDocument();
  });

  it("PC の幅では表紙やシートを出さず、一覧から投稿を開ける", async () => {
    mockViewport({ desktop: true });
    await renderPage();

    expect(screen.queryByTestId("story-peek-sheet")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "八百屋Aの近況を再生" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "八百屋Bの投稿を見る" }));
    expect(await screen.findByRole("link", { name: "八百屋Bの店舗情報を見る" })).toBeInTheDocument();
  });

  it("?content= 付きで開いたときは、シートを出さずにその投稿を全画面で開く", async () => {
    mockViewport({ desktop: false });
    window.history.replaceState(null, "", "/story?content=b");
    await renderPage();

    expect(screen.queryByTestId("story-peek-sheet")).not.toBeInTheDocument();
    expect(await screen.findByLabelText("ハートを送る")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "八百屋Bの店舗情報を見る" })).toBeInTheDocument();
  });

  it("投稿を閉じたら一覧のハート数を更新する", async () => {
    vi.mocked(fetchReactionCounts).mockResolvedValueOnce({ counts: { a: 2 }, reactedIds: [] })
      .mockResolvedValueOnce({ counts: { a: 3 }, reactedIds: [] });
    await renderPage();
    expect(await screen.findByLabelText("ハート 2件")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "八百屋Aの投稿を見る" }));
    fireEvent.click(await screen.findByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(screen.getByLabelText("ハート 3件")).toBeInTheDocument());
  });

  it("出店者のアイコン列は表示しない", async () => {
    await renderPage();
    expect(screen.queryByRole("heading", { name: "出店者の近況" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "八百屋Bの近況を見る" })).not.toBeInTheDocument();
  });

});

describe("StoryGridClient（デモ）", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const DEMO_STORIES = [
    makeStory({
      id: "d1",
      body: "今朝ほった人参です",
      vendor: { id: "dv1", shop_name: "見本の農園", shop_image_url: null, store_number: null },
      character: { name: "農園のげんじい", imageUrl: "/images/demo/story/char-farmer.svg", line: "葉っぱも食べてみいや" },
    }),
  ];

  it("API を読まずに見本の投稿を出し、店のAIキャラのひとことを見せる", async () => {
    mockViewport({ desktop: false });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
    render(<StoryGridClient demo={{ stories: DEMO_STORIES, heartCounts: { d1: 7 } }} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes("/api/stories"))).toBe(false);
    expect(screen.getByText("近況のデモです。お店・投稿・AIキャラのひとことは、すべて見本です。")).toBeInTheDocument();
    expect(screen.queryByTestId("story-peek-sheet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "見本の農園の投稿を見る" }));
    expect(await screen.findByLabelText("ハートを送る")).toBeInTheDocument();
  });

  it("デモのハートはサーバーに送らず、その場で数える", async () => {
    mockViewport({ desktop: true });
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
    const { toggleReaction } = await import("@/lib/story/reactions");
    render(<StoryGridClient demo={{ stories: DEMO_STORIES, heartCounts: { d1: 7 } }} />);

    fireEvent.click(screen.getByRole("button", { name: "見本の農園の投稿を見る" }));
    const heart = await screen.findByLabelText("ハートを送る");
    // ハートのボタンの下に数が出る
    const heartArea = heart.parentElement as HTMLElement;
    expect(heartArea).toHaveTextContent("7");
    fireEvent.click(heart);

    expect(heartArea).toHaveTextContent("8");
    expect(toggleReaction).not.toHaveBeenCalled();
  });
});
