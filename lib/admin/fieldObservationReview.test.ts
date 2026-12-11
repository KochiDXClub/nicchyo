import { describe, expect, it } from "vitest";
import type { EditableShop, EditableVendor } from "@/app/(public)/map/types/editableShop";
import { buildFieldReviewRows, summarizeFieldReview } from "./fieldObservationReview";

const shop = (over: Partial<EditableShop>): EditableShop => ({ locationId: "l1", id: 1, name: "店", lat: 33.56, lng: 133.538, position: 574, ...over });
const vendor = (id: string, observation?: { lat: number; lng: number; storeNumber: number | null }): EditableVendor => ({
  id, name: `店${id}`, categoryId: null, strength: "", mainProducts: [],
  fieldObservation: observation ? { ...observation, accuracyM: 5, source: "gps", updatedAt: "2026-12-06T05:00:00Z" } : undefined,
});
// 緯度 0.0001° ≒ 11m
const near = (m: number) => 33.56 + (m / 11.1) * 0.0001;

describe("buildFieldReviewRows", () => {
  it("記録の無い出店者は含めない", () => {
    expect(buildFieldReviewRows([shop({ vendorId: "a" })], [vendor("a")])).toEqual([]);
  });

  it("位置が同じなら反映済み、少しずれていれば未反映", () => {
    const rows = buildFieldReviewRows(
      [shop({ locationId: "l1", vendorId: "a" }), shop({ locationId: "l2", position: 575, vendorId: "b" })],
      [vendor("a", { lat: 33.56, lng: 133.538, storeNumber: 574 }), vendor("b", { lat: near(8), lng: 133.538, storeNumber: 575 })]
    );
    expect(rows.map((r) => [r.vendorId, r.status])).toEqual([["b", "pending"], ["a", "applied"]]);
    expect(rows[0].distanceM).toBeGreaterThan(5);
    expect(rows[0].distanceM).toBeLessThan(11);
  });

  it("記録した店番が区画と違う、または30m 以上離れていれば要確認", () => {
    const rows = buildFieldReviewRows(
      [shop({ locationId: "l1", vendorId: "a" }), shop({ locationId: "l2", position: 575, vendorId: "b" })],
      [vendor("a", { lat: 33.56, lng: 133.538, storeNumber: 573 }), vendor("b", { lat: near(60), lng: 133.538, storeNumber: 575 })]
    );
    expect(rows.map((r) => [r.vendorId, r.status, r.storeNumberMismatch])).toEqual([["b", "needsCheck", false], ["a", "needsCheck", true]]);
  });

  it("店番が空の記録は、店番が違うとは数えない", () => {
    const [row] = buildFieldReviewRows([shop({ vendorId: "a" })], [vendor("a", { lat: near(5), lng: 133.538, storeNumber: null })]);
    expect(row.storeNumberMismatch).toBe(false);
    expect(row.status).toBe("pending");
  });

  it("区画の無い出店者は unplaced、複数の店舗が使う場所は shared", () => {
    const rows = buildFieldReviewRows(
      [shop({ locationId: "l2", vendorId: "b", placeVendors: [{ id: "b", name: "b" }, { id: "c", name: "c" }] })],
      [vendor("a", { lat: 33.5, lng: 133.5, storeNumber: null }), vendor("b", { lat: near(5), lng: 133.538, storeNumber: 574 })]
    );
    expect(rows.map((r) => [r.vendorId, r.status, r.locationId, r.distanceM === null])).toEqual([
      ["a", "unplaced", null, true],
      ["b", "shared", "l2", false],
    ]);
  });

  it("住所録の番号がある区画は、その番号を表示用の番号にする", () => {
    const [row] = buildFieldReviewRows([shop({ vendorId: "a", officialNumber: 593, branchNumber: 2 })], [vendor("a", { lat: near(5), lng: 133.538, storeNumber: 574 })]);
    expect(row.stallLabel).toBe("593-2");
  });
});

describe("summarizeFieldReview", () => {
  it("要確認・未反映（区画なし・共有を含む）・反映済みを数え、反映済み以外をバッジの数にする", () => {
    const rows = buildFieldReviewRows(
      [shop({ locationId: "l1", vendorId: "a" }), shop({ locationId: "l2", position: 575, vendorId: "b" })],
      [vendor("a", { lat: 33.56, lng: 133.538, storeNumber: 574 }), vendor("b", { lat: near(8), lng: 133.538, storeNumber: 575 }), vendor("c", { lat: 33.5, lng: 133.5, storeNumber: null })]
    );
    expect(summarizeFieldReview(rows)).toEqual({ total: 3, needsCheck: 0, pending: 2, applied: 1, unapplied: 2 });
  });
});
