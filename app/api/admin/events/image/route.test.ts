// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
const logAdminAudit = vi.fn();
const put = vi.fn();
let r2: { put: typeof put; publicUrl: (key: string) => string } | null = null;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/auth/permissions", () => ({ getRole: () => "admin" }));
vi.mock("../_helpers", () => ({ authorizeAdmin: async () => ({ user: { id: "admin-1", email: "a@example.com" }, error: null }) }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: (...args: unknown[]) => logAdminAudit(...args) }));
vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => upload(...args),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/vendor-images/${path}` } }),
      }),
    },
  }),
}));
vi.mock("@/lib/objectStorage/r2.server", () => ({ getR2: () => r2 }));

import { POST } from "./route";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);

function request() {
  const form = new FormData();
  form.append("file", new File([JPEG], "a.jpg", { type: "image/jpeg" }));
  return new Request("https://nicchyo.example/api/admin/events/image", { method: "POST", body: form });
}

beforeEach(() => {
  vi.clearAllMocks();
  r2 = null;
  upload.mockResolvedValue({ error: null });
  put.mockResolvedValue(undefined);
});

describe("POST /api/admin/events/image", () => {
  it("R2 が無ければ、今までどおり Supabase の market-events/ に置く", async () => {
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(upload.mock.calls[0][0]).toMatch(/^market-events\/\d+-[0-9a-f-]{36}\.jpg$/);
    expect(((await res.json()) as { url: string }).url).toContain("/vendor-images/market-events/");
  });

  it("R2 があれば、公開バケットの events/{年}/ に置き、その URL を返す", async () => {
    r2 = { put, publicUrl: (key) => `https://media.nicchyo.jp/${key}` };
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(upload).not.toHaveBeenCalled();
    const [bucket, key, bytes, options] = put.mock.calls[0];
    expect(bucket).toBe("public");
    expect(key).toMatch(/^events\/20\d\d\/[0-9a-f-]{36}\.jpg$/);
    expect(bytes).toEqual(JPEG);
    expect(options).toEqual({ contentType: "image/jpeg" });
    expect(await res.json()).toEqual({ url: `https://media.nicchyo.jp/${key}` });
    expect(logAdminAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ action: "event_image_uploaded", targetId: key }),
    );
  });

  it("R2 に置けなければ 500", async () => {
    r2 = { put, publicUrl: (key) => key };
    put.mockRejectedValueOnce(new Error("down"));
    expect((await POST(request())).status).toBe(500);
    expect(logAdminAudit).not.toHaveBeenCalled();
  });
});
