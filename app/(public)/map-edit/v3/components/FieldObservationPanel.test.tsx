import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FieldReviewRow } from "@/lib/admin/fieldObservationReview";
import { FieldObservationPanel } from "./FieldObservationPanel";

const to = { lat: 33.56, lng: 133.538 };
const row = (over: Partial<FieldReviewRow>): FieldReviewRow => ({
  vendorId: "a", vendorName: "店A", locationId: "l1", stallLabel: "574", recordedStoreNumber: 574,
  storeNumberMismatch: false, distanceM: 8, status: "pending", from: to, to, ...over,
});
const rows = [
  row({ vendorId: "a", vendorName: "野生蘭の店", status: "needsCheck", storeNumberMismatch: true, recordedStoreNumber: 573, distanceM: 38.4 }),
  row({ vendorId: "b", vendorName: "干し芋の店", stallLabel: "561", status: "pending", distanceM: 11 }),
  row({ vendorId: "c", vendorName: "新しい店", locationId: null, stallLabel: null, recordedStoreNumber: null, distanceM: null, status: "unplaced", from: null }),
  row({ vendorId: "d", vendorName: "反映済みの店", stallLabel: "499", status: "applied", distanceM: 0 }),
];

describe("FieldObservationPanel", () => {
  it("件数・店番の違い・ずれの大きさを出す", () => {
    render(<FieldObservationPanel rows={rows} unavailable={false} selectedVendorId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("店番が違う（記録 573）", { exact: false })).toBeTruthy();
    expect(screen.getByText("いまの区画から約 38m ずれ", { exact: false })).toBeTruthy();
    expect(screen.getByText("出店者に区画がありません", { exact: false })).toBeTruthy();
    expect(screen.getAllByText("反映済み").length).toBeGreaterThan(0);
  });

  it("絞り込みと、行を選んだときの通知", () => {
    const onSelect = vi.fn();
    render(<FieldObservationPanel rows={rows} unavailable={false} selectedVendorId={null} onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "要確認" }));
    expect(screen.queryByText("干し芋の店", { exact: false })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /野生蘭の店/ }));
    expect(onSelect).toHaveBeenCalledWith(rows[0]);
  });

  it("記録が無いとき・読み込めなかったときの案内", () => {
    const { rerender } = render(<FieldObservationPanel rows={[]} unavailable={false} selectedVendorId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("現場の記録はまだありません。")).toBeTruthy();
    rerender(<FieldObservationPanel rows={[]} unavailable selectedVendorId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
