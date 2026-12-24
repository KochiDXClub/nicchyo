import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/utils/supabase/client";

vi.mock("@/utils/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/image/clientCompression", () => ({
  createPostImage: async () => new Blob(["x"], { type: "image/webp" }),
  imageUploadInfo: () => ({ contentType: "image/webp", ext: "webp" }),
}));

import { PHOTO_ONLY_TITLE, REPOST_IMAGE_UNAVAILABLE_MESSAGE, createPost, hideVendorPost, postTitle } from "./postsService";

describe("postTitle（管理画面などの見出しに使う title）", () => {
  it("ひとことの先頭50字を使う", () => {
    expect(postTitle("今日は文旦が入りました")).toBe("今日は文旦が入りました");
    expect(postTitle("あ".repeat(60))).toHaveLength(50);
  });

  it("ひとこと無しの投稿は「写真だけの投稿」にして、見出しを空欄にしない", () => {
    expect(postTitle("")).toBe(PHOTO_ONLY_TITLE);
    expect(postTitle("   ")).toBe(PHOTO_ONLY_TITLE);
  });
});

const occurrence = { marketId: "thu", date: "2026-12-17" };
const photo = new File(["x"], "photo.jpg", { type: "image/jpeg" });

/** 写真の API（/api/vendor/story-image）と投稿の行の保存をまねる。photo は再投稿の元写真の取得 */
function mockStorage(
  error: { message: string } | null = null,
  photo: (url: string, init?: RequestInit) => unknown = () => ({ ok: false }),
) {
  const upload = vi.fn((_form: FormData) => {});
  const remove = vi.fn((_body: unknown) => {});
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== "/api/vendor/story-image") return photo(url, init);
    if (init?.method === "POST") upload(init.body as FormData);
    else remove(JSON.parse(String(init?.body)));
    return Response.json({ ok: true });
  });
  vi.stubGlobal("fetch", fetchMock);
  const rows: Record<string, unknown>[] = [];
  const chain = {
    insert: vi.fn((row: Record<string, unknown>) => { rows.push(row); return chain; }),
    select: () => chain,
    single: async () => ({ data: error ? null : rows.at(-1), error }),
  };
  vi.mocked(createClient).mockReturnValue({ from: () => chain } as unknown as ReturnType<typeof createClient>);
  return { upload, remove, rows, fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

describe("createPost", () => {
  it("公開履歴に同意するまで画像や投稿を保存しない", async () => {
    const { upload, rows } = mockStorage();
    await expect(createPost("v1", "文旦", occurrence, photo)).rejects.toThrow("公開期間を確認");
    expect(upload).not.toHaveBeenCalled();
    expect(rows).toEqual([]);
  });

  it("投稿のIDで写真の API に送り、DBには同意とプロキシURLを保存する", async () => {
    const { upload, rows } = mockStorage();
    const post = await createPost("v1", "文旦", occurrence, photo, undefined, true);
    expect(upload).toHaveBeenCalledOnce();
    const form = upload.mock.calls[0][0];
    expect(form.get("vendorId")).toBe("v1");
    expect(form.get("postId")).toBe(post.id);
    expect(form.get("photo")).toBeInstanceOf(Blob);
    expect(rows[0]).toMatchObject({ id: post.id, archive_opted_in: true, image_url: `/api/stories/media/${post.id}` });
  });

  it("旧投稿と非公開バケットの投稿を再投稿するとき、新しい画像を作って元のURLを引き継がない", async () => {
    const { upload, rows, fetchMock: fetchPhoto } = mockStorage(null, () => ({
      ok: true,
      blob: async () => new Blob(["x"], { type: "image/webp" }),
    }));
    const legacy = "https://example.supabase.co/old.webp";
    const proxy = "/api/stories/media/old-id";
    const first = await createPost("v1", "文旦", occurrence, undefined, legacy, true);
    const second = await createPost("v1", "柚子", occurrence, undefined, proxy, true);
    expect(fetchPhoto).toHaveBeenNthCalledWith(1, legacy, expect.objectContaining({ credentials: "omit", cache: "no-store" }));
    // 1 回目の投稿の写真の保存（/api/vendor/story-image）をはさんで、2 回目の元写真を取りに行く
    expect(fetchPhoto).toHaveBeenNthCalledWith(3, proxy, expect.objectContaining({ credentials: "same-origin", cache: "no-store" }));
    expect(upload.mock.calls).toHaveLength(2);
    expect(first.id).not.toBe(second.id);
    expect(rows.map((row) => row.image_url)).toEqual([`/api/stories/media/${first.id}`, `/api/stories/media/${second.id}`]);
  });

  it("前の画像を読めないときは写真の選び直しを案内し、元のURLで投稿しない", async () => {
    const { upload, rows } = mockStorage();
    await expect(createPost("v1", "文旦", occurrence, undefined, "https://example.supabase.co/old.webp", true)).rejects.toThrow(REPOST_IMAGE_UNAVAILABLE_MESSAGE);
    expect(upload).not.toHaveBeenCalled();
    expect(rows).toEqual([]);
  });

  it("投稿を保存できなかったら、今回上げた画像だけを消す", async () => {
    const { remove, rows } = mockStorage({ message: "insert failed" });
    await expect(createPost("v1", "文旦", occurrence, photo, undefined, true)).rejects.toBeTruthy();
    expect(remove).toHaveBeenCalledExactlyOnceWith({ vendorId: "v1", postId: rows[0].id });
  });
});

describe("hideVendorPost", () => {
  it("自分の店舗の対象行だけを非公開にし、削除しない", async () => {
    const chain = {
      update: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      select: vi.fn(async () => ({ data: [{ id: "p1" }], error: null })),
    };
    vi.mocked(createClient).mockReturnValue({ from: () => chain } as unknown as ReturnType<typeof createClient>);
    await hideVendorPost("v1", "p1");
    expect(chain.update).toHaveBeenCalledExactlyOnceWith({ status: "hidden" });
    expect(chain.eq.mock.calls).toEqual([["vendor_id", "v1"], ["id", "p1"], ["status", "active"]]);
    chain.select.mockResolvedValueOnce({ data: [], error: null });
    await expect(hideVendorPost("v1", "p1")).rejects.toThrow("非公開にできませんでした");
  });
});
