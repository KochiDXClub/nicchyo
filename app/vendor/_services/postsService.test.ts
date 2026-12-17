import { describe, expect, it, vi } from "vitest";
import { createClient } from "@/utils/supabase/client";

vi.mock("@/utils/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/image/clientCompression", () => ({
  createPostImage: async () => new Blob(["x"], { type: "image/webp" }),
  imageUploadInfo: () => ({ contentType: "image/webp", ext: "webp" }),
}));

import { PHOTO_ONLY_TITLE, createPost, postTitle } from "./postsService";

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

describe("createPost", () => {
  it("投稿を保存できなかったら、今回上げた画像を消す（使われない画像を Storage に残さない）", async () => {
    const remove = vi.fn(async (_paths: string[]) => ({ error: null }));
    const storageBucket = {
      upload: async () => ({ error: null }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.supabase.co/${path}` } }),
      remove,
    };
    const insertChain = {
      insert: () => insertChain,
      select: () => insertChain,
      single: async () => ({ data: null, error: { message: "insert failed" } }),
    };
    vi.mocked(createClient).mockReturnValue({
      storage: { from: () => storageBucket },
      from: () => insertChain,
    } as unknown as ReturnType<typeof createClient>);

    const file = new File(["x"], "photo.jpg", { type: "image/jpeg" });
    await expect(createPost("v1", "文旦が入りました", { marketId: "thu", date: "2026-12-17" }, file)).rejects.toBeTruthy();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.calls[0][0]).toEqual([expect.stringMatching(/^v1\/\d+\.webp$/)]);
  });
});
