import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShopAttendanceBadge } from "./ShopAttendanceBadge";

const occurrence = { date: "2026-12-27", marketName: "日曜市" };

describe("ShopAttendanceBadge", () => {
  it.each([
    ["confirmed", "出店予定です（お店が確認）"],
    ["unconfirmed", "この日の出店は、まだ確認できていません"],
    ["closed", "この日はお休みです"],
  ] as const)("%s の説明はタップ時だけ見せる", (status, copy) => {
    render(<ShopAttendanceBadge {...occurrence} status={status} />);
    const button = screen.getByRole("button", { name: new RegExp(copy.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) });
    const popup = document.getElementById(button.getAttribute("aria-controls")!);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe("");
    expect(popup?.hidden).toBe(true);

    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(popup?.hidden).toBe(false);
    expect(popup?.textContent).toContain("2026/12/27の日曜市");
    expect(popup?.textContent).toContain(copy);

    fireEvent.click(button);
    expect(popup?.hidden).toBe(true);
  });

  it("親のクリックや Escape を発火せず、キーボードのフォーカスを保つ", () => {
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <div onClick={onClick} onKeyDown={onKeyDown}>
        <ShopAttendanceBadge {...occurrence} status="confirmed" />
      </div>
    );
    const button = screen.getByRole("button");
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("対象の開催回が変わったり外をタップすると説明を閉じる", () => {
    const { rerender } = render(<ShopAttendanceBadge {...occurrence} status="closed" />);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    rerender(<ShopAttendanceBadge {...occurrence} date="2027-01-03" status="closed" />);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});
