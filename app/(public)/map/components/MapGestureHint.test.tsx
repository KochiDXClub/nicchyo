import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapCamera } from "../types/mapCamera";
import MapGestureHint, { MAP_GESTURE_HINT_SEEN } from "./MapGestureHint";

function fakeMap() {
  const on = vi.fn<(name: string, handler: (event?: { originalEvent?: unknown }) => void) => void>();
  const off = vi.fn();
  const container = document.createElement("div");
  return { on, off, container, map: { on, off, getContainer: () => container } as unknown as MapCamera };
}

function advance(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

describe("地図の拡大・縮小ヒント", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("操作できる地図にだけ表示し、時間経過で消えて再訪では表示しない", () => {
    const { map, on, off } = fakeMap();
    const { rerender, unmount } = render(<MapGestureHint enabled={false} map={map} />);
    advance(1000);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(on).not.toHaveBeenCalled();
    rerender(<MapGestureHint enabled map={map} />);
    advance(350);
    expect(screen.getByRole("status").textContent).toContain("2本指で地図を拡大・縮小");
    expect(screen.getByRole("status").textContent).toContain("ホイールで地図を拡大・縮小");
    expect(localStorage.getItem(MAP_GESTURE_HINT_SEEN)).toBe("1");
    advance(9000);
    expect(screen.getByRole("status").textContent).toBe("");
    unmount();
    expect(off).toHaveBeenCalledWith("zoomstart", on.mock.calls[0][1]);
    render(<MapGestureHint enabled map={map} />);
    advance(350);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("自動ズームでは残し、利用者がズームしたらすぐ消す", () => {
    const { map, on } = fakeMap();
    render(<MapGestureHint enabled map={map} />);
    advance(350);
    const handler = on.mock.calls[0][1];
    act(() => handler({}));
    expect(screen.getByRole("status").textContent).not.toBe("");
    act(() => handler({ originalEvent: new WheelEvent("wheel") }));
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("地図へのホイール入力はズーム通知がなくても閉じ、既定動作は止めない", () => {
    const { map, container } = fakeMap();
    render(<MapGestureHint enabled map={map} />);
    advance(350);
    const wheel = new WheelEvent("wheel", { deltaY: -300, cancelable: true });
    act(() => { container.dispatchEvent(wheel); });
    expect(wheel.defaultPrevented).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("1本指の移動では残し、2本指で地図を触ると閉じる", () => {
    const { map, container } = fakeMap();
    render(<MapGestureHint enabled map={map} />);
    advance(350);
    const move = (count: number) => {
      const event = new Event("touchmove", { cancelable: true });
      Object.defineProperty(event, "touches", { value: { length: count } });
      act(() => { container.dispatchEvent(event); });
      expect(event.defaultPrevented).toBe(false);
    };
    move(1);
    expect(screen.getByRole("status").textContent).not.toBe("");
    move(2);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("先にズームしたときは表示しない", () => {
    const { map, on } = fakeMap();
    render(<MapGestureHint enabled map={map} />);
    act(() => on.mock.calls[0][1]({ originalEvent: new WheelEvent("wheel") }));
    advance(350);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(localStorage.getItem(MAP_GESTURE_HINT_SEEN)).toBe("1");
  });

  it("保存不可でも表示でき、途中で別パネルを開いたら再表示しない", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage blocked"); });
    const { map } = fakeMap();
    const { rerender } = render(<MapGestureHint enabled map={map} />);
    advance(350);
    expect(screen.getByRole("status").textContent).not.toBe("");
    rerender(<MapGestureHint enabled={false} map={map} />);
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(<MapGestureHint enabled map={map} />);
    advance(350);
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
