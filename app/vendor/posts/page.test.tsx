import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import VendorPostsPage from "./page";

const createPost = vi.fn();
const hideVendorPost = vi.fn();
const fetchVendorPostsMock = vi.fn();

// 本物と同じく、描き直しても同じ user を返す
// 店舗の ID（shop-1）はアカウントの ID（v1）と別の値にして、user.id を店舗 ID に使っていないことも確かめる
const AUTH = { user: { id: "v1", name: "yamada", vendorId: "shop-1", shopMembership: { role: "owner", permissions: [] } } };
vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => AUTH,
}));

vi.mock("@/lib/image/clientCompression", () => ({
  canDecodeImage: async () => true,
  imageErrorMessage: (_err: unknown, fallback: string) => fallback,
  IMAGE_DECODE_ERROR_MESSAGE: "読めない写真です",
}));

vi.mock("../_services/postsService", () => ({
  createPost: (...args: unknown[]) => createPost(...args),
  hideVendorPost: (...args: unknown[]) => hideVendorPost(...args),
  REPOST_IMAGE_UNAVAILABLE_MESSAGE: "前の写真を読み込めませんでした。写真を選び直してください。",
  fetchPostIdentity: async () => ({ shopName: "山田農園", shopImageUrl: null }),
  fetchVendorPosts: (...args: unknown[]) => fetchVendorPostsMock(...args),
  REPOST_NO_IMAGE_MESSAGE: "画像のない投稿は再投稿できません。画像を追加して新規投稿してください",
}));

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function pickPhoto() {
  const file = new File(["x"], "tomato.jpg", { type: "image/jpeg" });
  await act(async () => {
    fireEvent.change(screen.getByLabelText("写真を選ぶ"), { target: { files: [file] } });
  });
  await flush();
  return file;
}

function acceptArchive() {
  fireEvent.click(screen.getByRole("checkbox", { name: /公開期間を確認しました/ }));
}

const SUNDAY = { marketId: "sun", marketName: "日曜市", date: "2026-12-20" };
const THURSDAY = { marketId: "thu", marketName: "木曜市", date: "2026-12-17" };

function mockOptions(defaultKey: string | null = "sun:2026-12-20") {
  const fetchOptions = vi.fn(async () => Response.json({ occurrences: [THURSDAY, SUNDAY], defaultKey }));
  vi.stubGlobal("fetch", fetchOptions);
  return fetchOptions;
}

const OLD_POST = {
  id: "old",
  vendor_id: "shop-1",
  text: "前のひとこと",
  image_url: "https://example.supabase.co/old.webp",
  created_at: "2026-01-01T00:00:00Z",
  expiration_time: "2026-01-04T00:00:00Z",
  status: "expired",
  viewCount: 3,
  heartCount: 1,
};

describe("近況ページ（近況を出す＋投稿履歴）", () => {
  beforeEach(() => {
    mockOptions();
    hideVendorPost.mockReset();
    hideVendorPost.mockResolvedValue(undefined);
    createPost.mockReset();
    fetchVendorPostsMock.mockReset();
    fetchVendorPostsMock.mockResolvedValue([OLD_POST]);
    window.scrollTo = vi.fn();
    createPost.mockResolvedValue({ id: "p1", text: "", image_url: "https://example.supabase.co/p1.webp" });
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });

  it("はじめは写真を撮る・選ぶだけを出す。投稿のポイントの説明は出さない", async () => {
    render(<VendorPostsPage />);
    await flush();
    expect(screen.getByRole("button", { name: "撮る" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "写真を選ぶ" })).toBeInTheDocument();
    expect(screen.queryByText("投稿のポイント")).not.toBeInTheDocument();
    expect(screen.getByLabelText("カメラで撮る")).toHaveAttribute("capture", "environment");
  });

  it("投稿履歴は、開催回の日本語の日付と市名を表示し、名前が読めない投稿も残す", async () => {
    fetchVendorPostsMock.mockResolvedValue([
      { ...OLD_POST, market_date: "2026-12-17", market_name: "木曜市" },
      { ...OLD_POST, id: "private-market", market_date: "2026-12-20", market_name: null },
    ]);
    render(<VendorPostsPage />);
    await flush();

    expect(screen.getByText("開催回 12/17（木） 木曜市")).toBeInTheDocument();
    expect(screen.getByText("開催回 12/20（日） （市名は表示できません）")).toBeInTheDocument();
  });

  it("写真を選ぶと、店名の入った見本の上でひとことを書け、ひとこと無しでも出せる", async () => {
    render(<VendorPostsPage />);
    await flush();
    const file = await pickPhoto();

    expect(screen.getByAltText("投稿する写真")).toHaveAttribute("src", "blob:preview");
    expect(screen.getByText("山田農園")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "近況に出す" })).toBeDisabled();
    expect(screen.getByText(/開催日から1年間/)).toBeInTheDocument();

    acceptArchive();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /近況に出す/ }));
    });

    expect(createPost).toHaveBeenCalledWith("shop-1", "", SUNDAY, file, undefined, true);
    expect(screen.getByRole("status")).toHaveTextContent("近況に出しました！");
    expect(screen.getByRole("link", { name: /近況で見てみる/ })).toHaveAttribute("href", "/story?content=p1");
  });

  it("予定を確認できない場合は未選択のまま。他の開催回を明示的に選ぶ", async () => {
    const fetchOptions = mockOptions(null);
    render(<VendorPostsPage />);
    const file = await pickPhoto();
    const select = screen.getByRole("combobox", { name: "開催回" });
    expect(select).toHaveValue("");
    expect(screen.getByRole("button", { name: "近況に出す" })).toBeDisabled();
    expect(screen.queryByText("指定なし")).not.toBeInTheDocument();
    expect(screen.queryByText("マップに出しておく期間")).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: "thu:2026-12-17" } });
    acceptArchive();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "近況に出す" })));
    expect(fetchOptions).toHaveBeenCalledWith("/api/vendor/posts/occurrences", expect.anything());
    expect(createPost).toHaveBeenCalledWith("shop-1", "", THURSDAY, file, undefined, true);
    expect(screen.getByText("12/17（木） 木曜市")).toBeInTheDocument();
  });

  it("開催回の再取得で復帰できる", async () => {
    mockOptions().mockRejectedValueOnce(new Error("offline"));
    render(<VendorPostsPage />);
    await pickPhoto();
    expect(screen.getByRole("button", { name: "近況に出す" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await flush();
    expect(screen.getByRole("combobox", { name: "開催回" })).toHaveValue("sun:2026-12-20");
  });

  it("「×」で写真を選び直せる", async () => {
    render(<VendorPostsPage />);
    await flush();
    await pickPhoto();

    fireEvent.click(screen.getByRole("button", { name: "写真を選び直す" }));
    expect(screen.getByRole("button", { name: "撮る" })).toBeInTheDocument();
  });

  it("出せなかったときは理由を出して、書いたものは残す", async () => {
    createPost.mockRejectedValueOnce(new Error("network"));
    render(<VendorPostsPage />);
    await flush();
    await pickPhoto();
    fireEvent.change(screen.getByLabelText("ひとこと（なくても出せます）"), { target: { value: "トマト入荷" } });

    acceptArchive();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /近況に出す/ }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("うまく出せませんでした");
    expect(screen.getByLabelText("ひとこと（なくても出せます）")).toHaveValue("トマト入荷");
  });

  it("同じページに、写真を選ぶ入口と、これまでの投稿の履歴が並ぶ", async () => {
    render(<VendorPostsPage />);
    await flush();

    expect(screen.getByRole("button", { name: "撮る" })).toBeInTheDocument();
    expect(screen.getByText("前のひとこと")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /編集して再投稿/ })).toBeInTheDocument();
  });

  it("出し終えたら「投稿の一覧に戻る」で履歴に戻れ、出した近況が先頭に載る", async () => {
    createPost.mockResolvedValueOnce({ id: "p1", text: "", image_url: "https://example.supabase.co/p1.webp", status: "active" });
    render(<VendorPostsPage />);
    await flush();
    await pickPhoto();
    acceptArchive();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /近況に出す/ }));
    });

    fireEvent.click(screen.getByRole("button", { name: "投稿の一覧に戻る" }));

    expect(screen.getByRole("button", { name: "撮る" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /すべて\s*2/ })).toBeInTheDocument();
  });

  it("画像のない投稿から再投稿できない理由を説明する", async () => {
    fetchVendorPostsMock.mockResolvedValue([{ ...OLD_POST, image_url: null }]);
    render(<VendorPostsPage />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /編集して再投稿/ }));
    expect(screen.getByText(/画像のない投稿は再投稿できません/)).toBeInTheDocument();
  });

  it("「編集して再投稿」で、前の写真とひとことが入った書く画面が開く", async () => {
    render(<VendorPostsPage />);
    await flush();

    fireEvent.click(screen.getByRole("button", { name: /編集して再投稿/ }));

    // 保存済みの写真は next/image の最適化を通る
    expect(screen.getByAltText("投稿する写真").getAttribute("src")).toContain(
      encodeURIComponent("https://example.supabase.co/old.webp")
    );
    expect(screen.getByLabelText("ひとこと（なくても出せます）")).toHaveValue("前のひとこと");
    expect(createPost).not.toHaveBeenCalled();
    await flush();
    acceptArchive();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "近況に出す" })));
    expect(createPost).toHaveBeenCalledWith("shop-1", OLD_POST.text, SUNDAY, undefined, OLD_POST.image_url, true);
  });

  it("旧方式の投稿は履歴から再投稿できるが、無効な非公開操作は表示しない", async () => {
    render(<VendorPostsPage />);
    await flush();

    expect(screen.getByText(OLD_POST.text)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "編集して再投稿" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "非公開にする" })).not.toBeInTheDocument();
    expect(hideVendorPost).not.toHaveBeenCalled();
  });

  it("非公開にしても履歴に残す。失敗した場合は前の状態を保持する", async () => {
    fetchVendorPostsMock.mockResolvedValue([{ ...OLD_POST, archive_opted_in: true }]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    hideVendorPost.mockRejectedValueOnce(new Error("非公開にできませんでした"));
    render(<VendorPostsPage />);
    await flush();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "非公開にする" })));
    expect(screen.getByRole("alert")).toHaveTextContent("非公開にできませんでした");
    expect(screen.getByRole("button", { name: "非公開にする" })).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "非公開にする" })));
    expect(hideVendorPost).toHaveBeenCalledWith("shop-1", OLD_POST.id);
    expect(screen.getByText("非公開", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(OLD_POST.text)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "非公開にする" })).not.toBeInTheDocument();
    vi.mocked(window.confirm).mockRestore();
  });

  it("再投稿で非公開の画像プロキシを画像最適化に渡さない", async () => {
    const imageUrl = "/api/stories/media/old-id";
    fetchVendorPostsMock.mockResolvedValue([{ ...OLD_POST, image_url: imageUrl }]);
    render(<VendorPostsPage />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /編集して再投稿/ }));
    expect(screen.getByAltText("投稿する写真")).toHaveAttribute("src", imageUrl);
    expect(screen.getByRole("checkbox", { name: /公開期間を確認しました/ })).not.toBeChecked();
  });
});

afterEach(() => vi.unstubAllGlobals());
