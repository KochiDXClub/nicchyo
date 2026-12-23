import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mock = vi.hoisted(() => ({ pub: vi.fn(), own: vi.fn(), auth: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/supabase/anonClient", () => ({ createAnonClient: () => ({ from: () => ({
  select: () => {
    const query = { eq: () => query, maybeSingle: mock.pub };
    return query;
  },
}) }) }));
vi.mock("@/lib/supabase/adminClient", () => ({ createTypedAdminClient: () => ({
  storage: { from: () => ({ download: mock.download }) },
}) }));
vi.mock("@/lib/vendor/shopContext.server", () => ({ requireVendorContext: mock.auth }));

const ID = "00000000-0000-0000-0000-000000000046";

function call(id: string = ID) {
  return GET(new Request("https://example.com"), { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.pub.mockResolvedValue({ data: null, error: null });
  mock.auth.mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
  mock.download.mockResolvedValue({ error: null, data: new Blob(["mock"], { type: "image/webp" }) });
});

it("公開RLSが許した場合だけ、キャッシュなしで写真を返す", async () => {
  mock.pub.mockResolvedValue({ data: { vendor_id: "shop" }, error: null });
  const res = await call();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(res.headers.get("content-type")).toBe("image/webp");
  expect(mock.download).toHaveBeenCalledWith(`shop/${ID}`);
  expect(mock.auth).not.toHaveBeenCalled();
});

it("期限切れや非公開の写真は、直リンクを知っていても取得できない", async () => {
  expect((await call()).status).toBe(404);
  expect(mock.download).not.toHaveBeenCalled();
});

it("投稿権限のある別店舗も、他店の非公開写真は取得できない", async () => {
  mock.auth.mockResolvedValue({ ok: true, vendorId: "other", supabase: {
    from: () => ({ select: () => {
      const query = { eq: vi.fn(() => query), maybeSingle: mock.own };
      return query;
    } }),
  } });
  mock.own.mockResolvedValue({ data: null, error: null });
  expect((await call()).status).toBe(404);
  expect(mock.download).not.toHaveBeenCalled();
});

it("不正なIDや画像以外の応答は配信しない", async () => {
  expect((await call("not-an-id")).status).toBe(404);
  expect(mock.pub).not.toHaveBeenCalled();
  mock.pub.mockResolvedValue({ data: { vendor_id: "shop" } });
  mock.download.mockResolvedValue({ error: null, data: new Blob(["mock"], { type: "image/svg+xml" }) });
  expect((await call()).status).toBe(404);
});

it("取り下げ後の写真は公開せず、自店の投稿履歴には返す", async () => {
  expect((await call()).status).toBe(404);
  expect(mock.download).not.toHaveBeenCalled();

  const eq = vi.fn(() => query);
  const query = { eq, maybeSingle: mock.own };
  mock.auth.mockResolvedValue({ ok: true, vendorId: "owner-shop", supabase: {
    from: () => ({ select: () => query }),
  } });
  mock.own.mockResolvedValue({ data: { id: ID }, error: null });
  const res = await call();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(eq).toHaveBeenCalledWith("vendor_id", "owner-shop");
  expect(mock.download).toHaveBeenCalledOnce();
  expect(mock.download).toHaveBeenCalledWith(`owner-shop/${ID}`);
});
