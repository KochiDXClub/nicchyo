import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/image/clientCompression", () => ({
  resizeImageToBlob: async () => new Blob(["x"], { type: "image/webp" }),
  imageUploadInfo: (blob: Blob) => ({ contentType: blob.type, ext: "webp" }),
}));

import { deleteAccountAvatars, discardAvatar, keepOnlyAvatar, uploadAccountAvatar } from "./accountAvatar";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, url: "https://media.example/avatars/u-1/abc.webp" })));
});

describe("accountAvatar（app/api/account/avatar に送る）", () => {
  it("縮めた写真を送り、公開 URL を返す（Storage には直接書かない）。前の写真はここでは消さない", async () => {
    const result = await uploadAccountAvatar("u-1", new File(["x"], "me.png", { type: "image/png" }));

    expect(result).toEqual({
      url: "https://media.example/avatars/u-1/abc.webp",
      path: "https://media.example/avatars/u-1/abc.webp",
    });
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("/api/account/avatar");
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("photo")).toBeInstanceOf(Blob);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("サーバーが断ったら、その文言で投げる", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "写真の形式が正しくありません" }), { status: 400 }));
    await expect(uploadAccountAvatar("u-1", new File(["x"], "me.png"))).rejects.toThrow("写真の形式が正しくありません");
  });

  it("差し替えたあと・保存に失敗したとき・外したときは、使っていない写真の片付けを DELETE で頼む。失敗しても投げない", async () => {
    await keepOnlyAvatar("u-1", "https://media.example/avatars/u-1/abc.webp");
    await discardAvatar("https://media.example/avatars/u-1/abc.webp");
    await deleteAccountAvatars("u-1");
    expect(fetchMock.mock.calls.map(([endpoint, init]) => [endpoint, init.method])).toEqual([
      ["/api/account/avatar", "DELETE"],
      ["/api/account/avatar", "DELETE"],
      ["/api/account/avatar", "DELETE"],
    ]);

    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(keepOnlyAvatar("u-1")).resolves.toBeUndefined();
  });
});
