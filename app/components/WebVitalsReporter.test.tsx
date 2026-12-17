import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import WebVitalsReporter from "./WebVitalsReporter";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
vi.mock("@/lib/analytics/consentClient", () => ({ isAnalyticsOptedOut: () => false }));
vi.mock("@/lib/observability/webVitalsSampling", () => ({
  WEB_VITALS_VISITOR_COOKIE: "visitor",
  isValidVisitorKey: () => true,
  isVisitorSampled: () => true,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  route.pathname = "/";
  history.replaceState({}, "", "/");
});

it("records the buffered LCP, flushes at a route change, and does not attribute later interactions to the entry path", async () => {
  const callbacks = new Map<string, (entries: { startTime: number; duration?: number; interactionId?: number }[]) => void>();
  class Observer {
    constructor(private callback: (list: { getEntries: () => unknown[] }) => void) {}
    observe({ type }: { type: string }) {
      callbacks.set(type, (entries) => this.callback({ getEntries: () => entries }));
    }
    disconnect() {}
  }
  vi.stubGlobal("PerformanceObserver", Observer);
  const beacon = vi.fn();
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
  try {
    const { rerender } = render(<WebVitalsReporter initialRate={1} />);
    await waitFor(() => expect(callbacks.has("event")).toBe(true));
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
      callbacks.get("largest-contentful-paint")?.([{ startTime: 310 }]);
      callbacks.get("event")?.([{ startTime: 500, duration: 72, interactionId: 1 }]);
      history.replaceState({}, "", "/map");
      callbacks.get("event")?.([{ startTime: 800, duration: 440, interactionId: 2 }]);
    });
    route.pathname = "/map";
    rerender(<WebVitalsReporter initialRate={1} />);
    expect(beacon).toHaveBeenCalledOnce();
    expect(beacon.mock.calls[0][0]).toBe("/api/analytics/web-vitals");
    const blob: Blob = beacon.mock.calls[0][1];
    const json = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(JSON.parse(json)).toMatchObject({ path: "/", values: { LCP: 310, INP: 72 } });
    history.replaceState({}, "", "/");
    route.pathname = "/";
    rerender(<WebVitalsReporter initialRate={1} />);
    window.dispatchEvent(new Event("pagehide"));
    expect(beacon).toHaveBeenCalledOnce();
  } finally {
    Reflect.deleteProperty(navigator, "sendBeacon");
  }
});
