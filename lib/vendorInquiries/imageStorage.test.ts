import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const r2 = vi.hoisted(() => ({ storage: null as null | { presignGet: ReturnType<typeof vi.fn> } }));
vi.mock("@/lib/objectStorage/r2.server", () => ({ getR2: () => r2.storage }));

import {
  inquiryImageLocation,
  inquiryImagePath,
  inquiryImageReference,
  inquiryR2ImageReference,
  INQUIRY_IMAGE_BUCKET,
} from "./imageStorage";
import { withSignedInquiryImage } from "./imageStorage.server";
const vendor = "11111111-1111-4111-8111-111111111111";
const path = `${vendor}/inquiries/photo.webp`;
const ref = inquiryImageReference(path);
const key = `inquiries/${vendor}/33333333-3333-4333-8333-333333333333.webp`;
const r2Ref = inquiryR2ImageReference(key);

afterEach(() => {
  r2.storage = null;
});

describe("非公開の連絡画像", () => {
  it("外部URL、旧公開URL、パストラバーサル、別店舗の参照を拒否する", () => {
    for (const bad of ["https://example.test/a.webp", "/images/a.webp", `inquiry-image:${vendor}/inquiries/../x.webp`, `inquiry-image:${path}?token=foo`]) {
      expect(inquiryImagePath(bad, vendor)).toBeNull();
    }
    expect(inquiryImagePath(ref, "22222222-2222-4222-8222-222222222222")).toBeNull();
    expect(inquiryImagePath(ref, null)).toBeNull();
    expect(inquiryImagePath(ref, vendor)).toBe(path);
  });
  it("認可済み店舗の参照だけを5分間の署名URLへ変換する", async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: "https://project.supabase.co/signed" }, error: null });
    const from = vi.fn().mockReturnValue({ createSignedUrl });
    const client = { storage: { from } } as unknown as SupabaseClient;
    const inquiry = { vendor_id: vendor, image_url: ref };
    expect((await withSignedInquiryImage(client, inquiry)).image_url).toBe("https://project.supabase.co/signed");
    expect(from).toHaveBeenCalledWith(INQUIRY_IMAGE_BUCKET);
    expect(createSignedUrl).toHaveBeenCalledWith(path, 300);
    expect(inquiry.image_url).toBe(ref);
    await withSignedInquiryImage(client, { vendor_id: null, image_url: ref });
    await withSignedInquiryImage(client, { vendor_id: vendor, image_url: "https://project.supabase.co/storage/v1/object/public/vendor-images/a.webp" });
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
  });
  it("署名に失敗しても公開URLへ戻さず、秘密を含まない診断だけを記録する", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = { storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: "secret-path?token=secret" } }) }) } } as unknown as SupabaseClient;
    expect((await withSignedInquiryImage(client, { vendor_id: vendor, image_url: ref })).image_url).toBeNull();
    expect(warning).toHaveBeenCalledWith("[inquiry-image] signing failed");
    expect(JSON.stringify(warning.mock.calls)).not.toContain("secret");
    warning.mockRestore();
  });
  it("R2 の参照は、店舗が合うときだけ読める（形の違うキー・別店舗・拡張子違いは拒否）", () => {
    expect(inquiryImageLocation(r2Ref, vendor)).toEqual({ store: "r2", key });
    expect(inquiryImageLocation(ref, vendor)).toEqual({ store: "supabase", path });
    expect(inquiryImageLocation(r2Ref, "22222222-2222-4222-8222-222222222222")).toBeNull();
    expect(inquiryImageLocation(r2Ref, null)).toBeNull();
    for (const bad of [
      `private-media:inquiries/${vendor}/../x.webp`,
      `private-media:inquiries/${vendor}/33333333-3333-4333-8333-333333333333.png`,
      `private-media:stories/${vendor}/33333333-3333-4333-8333-333333333333`,
      `private-media:${key}?x=1`,
    ]) {
      expect(inquiryImageLocation(bad, vendor)).toBeNull();
    }
    expect(() => inquiryR2ImageReference("inquiries/x/y.webp")).toThrow();
  });
  it("R2 の参照は、R2 の5分間の署名URLに変える。R2 が使えなければ画像を出さない", async () => {
    const client = { storage: { from: vi.fn() } } as unknown as SupabaseClient;
    const presignGet = vi.fn().mockResolvedValue("https://acct.r2.cloudflarestorage.com/private-media/x?X-Amz-Signature=s");
    r2.storage = { presignGet };
    expect((await withSignedInquiryImage(client, { vendor_id: vendor, image_url: r2Ref })).image_url).toContain("X-Amz-Signature");
    expect(presignGet).toHaveBeenCalledWith("private", key, 300);

    r2.storage = null;
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await withSignedInquiryImage(client, { vendor_id: vendor, image_url: r2Ref })).image_url).toBeNull();
    warning.mockRestore();
  });
});
