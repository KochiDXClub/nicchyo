import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SlotVendorPanel from "./SlotVendorPanel";
import type { EditableShop } from "../types";

afterEach(cleanup);

// 日曜市の表示範囲の中の点（SUNDAY_MARKET_LOCATION_BOUNDS の内側）
const INSIDE = { lat: 33.5610, lng: 133.5380 };
const OUTSIDE = { lat: 33.7000, lng: 133.5380 };

function renderPanel(shop: EditableShop, onCoordinateChange = vi.fn()) {
  render(
    <SlotVendorPanel
      shop={shop}
      roadName={null}
      vendor={null}
      onChomeChange={vi.fn()}
      onCoordinateChange={onCoordinateChange}
      onDelete={vi.fn()}
    />
  );
  return onCoordinateChange;
}

describe("SlotVendorPanel の座標", () => {
  it("今の座標を数字で出し、ドラッグで値が変わったら追って変える", () => {
    const shop: EditableShop = { locationId: "loc-1", id: 1, position: 1, name: "空き", lat: INSIDE.lat, lng: INSIDE.lng };
    const { rerender } = render(
      <SlotVendorPanel shop={shop} roadName={null} vendor={null} onChomeChange={vi.fn()} onCoordinateChange={vi.fn()} onDelete={vi.fn()} />
    );
    expect((screen.getByLabelText("緯度") as HTMLInputElement).value).toBe(INSIDE.lat.toFixed(6));

    rerender(
      <SlotVendorPanel shop={{ ...shop, lat: 33.5605 }} roadName={null} vendor={null} onChomeChange={vi.fn()} onCoordinateChange={vi.fn()} onDelete={vi.fn()} />
    );
    expect((screen.getByLabelText("緯度") as HTMLInputElement).value).toBe("33.560500");
  });

  it("入力した座標が表示範囲の中なら設定する", () => {
    const shop: EditableShop = { locationId: "loc-1", id: 1, position: 1, name: "空き", lat: INSIDE.lat, lng: INSIDE.lng };
    const onCoordinateChange = renderPanel(shop);
    fireEvent.change(screen.getByLabelText("経度"), { target: { value: "133.5400" } });
    fireEvent.blur(screen.getByLabelText("経度"));
    expect(onCoordinateChange).toHaveBeenCalledWith(INSIDE.lat, 133.54);
  });

  it("表示範囲の外の座標は設定せず、理由を出す", () => {
    const shop: EditableShop = { locationId: "loc-1", id: 1, position: 1, name: "空き", lat: INSIDE.lat, lng: INSIDE.lng };
    const onCoordinateChange = renderPanel(shop);
    fireEvent.change(screen.getByLabelText("緯度"), { target: { value: String(OUTSIDE.lat) } });
    fireEvent.blur(screen.getByLabelText("緯度"));
    expect(onCoordinateChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("表示範囲");
  });
});
