import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapCamera } from "../types/mapCamera";
import MapGestureHint, { MAP_GESTURE_HINT_SEEN } from "./MapGestureHint";

function fakeMap() {
  const on = vi.fn<(name: string, handler: (event?: { originalEvent?: unknown }) => void) => void>();
  const off = vi.fn();
  return { on, off, map: { on, off } as unknown as MapCamera };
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
