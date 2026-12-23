import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
const list = vi.fn();
const remove = vi.fn();
const getPublicUrl = vi.fn((path: string) => ({ data: { publicUrl: `https://example.supabase.co/${path}` } }));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    storage: { from: () => ({ upload, list, remove, getPublicUrl }) },
  }),
}));

const createStoreImages = vi.fn();
const resizeImageToBlob = vi.fn();
const createPanoramaThumbnailFromUrl = vi.fn();
vi.mock("@/lib/image/clientCompression", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/image/clientCompression")>()),
  createStoreImages: (file: File) => createStoreImages(file),
  resizeImageToBlob: (file: File) => resizeImageToBlob(file),
  createPanoramaThumbnailFromUrl: (url: string, center: number) => createPanoramaThumbnailFromUrl(url, center),
}));

import {
  cleanupProductImage,
  recropStoreThumbnail,
  removeStoreImage,
  saveProductImage,
  saveStoreImage,
  StoreImageRequestError,
} from "./storeService";

const fetchMock = vi.fn();

describe("店舗写真の保存（app/api/vendor/store-image に送る）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, url: "https://media.example/shops/v1/store/main-0123abcd.webp" })));
    createStoreImages.mockResolvedValue({
      mainBlob: new Blob(["m"], { type: "image/webp" }),
      thumbBlob: new Blob(["t"], { type: "image/webp" }),
    });
  });

  const file = new File(["x"], "photo.jpg", { type: "image/jpeg" });

  it("縮めたメインとサムネイル・種類・店舗 ID を送り、保存された URL を返す（Storage には直接書かない）", async () => {
    const url = await saveStoreImage("v1", file, { kind: "panorama", thumbCenter: 0.3 });

    expect(url).toBe("https://media.example/shops/v1/store/main-0123abcd.webp");
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("/api/vendor/store-image");
    expect(init.method).toBe("POST");
    const form = init.body as FormData;
    expect(form.get("vendorId")).toBe("v1");
    expect(form.get("kind")).toBe("panorama");
    expect(form.get("main")).toBeInstanceOf(Blob);
    expect(form.get("thumb")).toBeInstanceOf(Blob);
    expect(upload).not.toHaveBeenCalled();
  });

  it("サーバーの文言で失敗を返す", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "写真の形式が正しくありません" }), { status: 400 }));
    await expect(saveStoreImage("v1", file)).rejects.toEqual(new StoreImageRequestError("写真の形式が正しくありません"));
  });

  it("切り直しは、今の写真から作ったサムネイルだけを送る", async () => {
    createPanoramaThumbnailFromUrl.mockResolvedValue(new Blob(["t"], { type: "image/webp" }));
    await recropStoreThumbnail("v1", "https://media.example/shops/v1/store/main-0123abcd.webp", 0.4);

    expect(createPanoramaThumbnailFromUrl).toHaveBeenCalledWith("https://media.example/shops/v1/store/main-0123abcd.webp", 0.4);
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.get("main")).toBeNull();
    expect(form.get("thumb")).toBeInstanceOf(Blob);
    expect(form.get("sourceUrl")).toBe("https://media.example/shops/v1/store/main-0123abcd.webp");
  });

  it("外すときは DELETE で店舗 ID を送る", async () => {
    await removeStoreImage("v1");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body as string)).toEqual({ vendorId: "v1" });
  });
});

describe("商品写真の保存（app/api/vendor/product-image に送る）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    resizeImageToBlob.mockResolvedValue(new Blob(["w"], { type: "image/webp" }));
  });

  it("縮めた写真・店舗 ID・商品 ID を送り、保存された URL を返す（Storage には直接書かない）", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, url: "https://media.example/p.webp" })));

    const url = await saveProductImage("v1", "p1", new File(["x"], "tomato.jpg", { type: "image/jpeg" }));

    expect(url).toBe("https://media.example/p.webp");
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("/api/vendor/product-image");
    expect(init.method).toBe("POST");
    const form = init.body as FormData;
    expect([form.get("vendorId"), form.get("productId")]).toEqual(["v1", "p1"]);
    expect(form.get("photo")).toBeInstanceOf(Blob);
    expect(upload).not.toHaveBeenCalled();
  });

  it("サーバーが断ったときは、その文言で失敗する", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "写真が大きすぎます（4MBまで）" }), { status: 413 }));
    await expect(saveProductImage("v1", "p1", new File(["x"], "a.jpg"))).rejects.toEqual(
      new StoreImageRequestError("写真が大きすぎます（4MBまで）"),
    );
  });

  it("片付けは DELETE で店舗 ID と商品 ID を送り、失敗しても投げない", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "x" }), { status: 500 }));
    await expect(cleanupProductImage("v1", "p1")).resolves.toBeUndefined();
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("/api/vendor/product-image");
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body as string)).toEqual({ vendorId: "v1", productId: "p1" });
  });
});
