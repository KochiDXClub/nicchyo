import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import WebVitalsReporter from "./WebVitalsReporter";

afterEach(() => vi.unstubAllGlobals());

it("初回の設定値が0でも追加取得せず、設定が渡らない文書だけAPIへ戻る", () => {
  vi.stubGlobal("PerformanceObserver", class {});
  const fetcher = vi.fn().mockResolvedValue(Response.json({ rate: 0 }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<WebVitalsReporter initialRate={0} />);
  view.rerender(<WebVitalsReporter />);
  expect(fetcher).not.toHaveBeenCalled();
  view.unmount();
  render(<WebVitalsReporter />);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/analytics/web-vitals/sampling", { cache: "no-store" });
});
