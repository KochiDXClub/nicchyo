import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAnalyticsOptOut } from "@/lib/analytics/consentClient";
import { presenceAreaOf, useChomePresenceCount } from "./useChomePresenceCount";

const STALLS = [
  { lat: 33.5614, lng: 133.538, chome: "三丁目" },
  { lat: 33.5614, lng: 133.54, chome: "二丁目" }, // 約 185m 東
];
const FIX = { lat: 33.5614, lng: 133.5381, inMarket: true, accuracyMeters: 10 };
const SUNDAY = "2026-12-20";

describe("presenceAreaOf", () => {
  it("会場の中なら、いちばん近い区画の丁目", () => {
    expect(presenceAreaOf(FIX, STALLS)).toBe("3");
    expect(presenceAreaOf({ ...FIX, lng: 133.5399 }, STALLS)).toBe("2");
  });
  it("会場の外は outside", () => {
    expect(presenceAreaOf({ ...FIX, inMarket: false }, STALLS)).toBe("outside");
  });
  it("誤差が大きい・近くに区画が無い・丁目を読めないときは unknown", () => {
    expect(presenceAreaOf({ ...FIX, accuracyMeters: 101 }, STALLS)).toBe("unknown");
    expect(presenceAreaOf({ ...FIX, inMarket: false, accuracyMeters: 500 }, STALLS)).toBe("unknown");
    expect(presenceAreaOf({ ...FIX, lat: 33.57 }, STALLS)).toBe("unknown");
    expect(presenceAreaOf(FIX, [])).toBe("unknown");
    for (const chome of ["八丁目", "東エリア", undefined]) {
      expect(presenceAreaOf(FIX, [{ ...STALLS[0], chome }])).toBe("unknown");
    }
  });
});

describe("useChomePresenceCount", () => {
  const fetchMock = vi.fn();
  type Props = Parameters<typeof useChomePresenceCount>[0];
  const setup = (props: Partial<Props> = {}) =>
    renderHook((p: Props) => useChomePresenceCount(p), {
      initialProps: { enabled: true, openDateIso: SUNDAY, stalls: STALLS, ...props },
    });
  const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${SUNDAY}T10:01:00+09:00`));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("案内を閉じるまで送らず、閉じたあとは 10 分に 1 回、丁目だけを Cookie なしで送る", () => {
    const { result } = setup();
    act(() => result.current.onFix(FIX));
    expect(result.current.noticeVisible).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => result.current.closeNotice());
    expect(result.current.noticeVisible).toBe(false);
    act(() => result.current.onFix(FIX));
    act(() => result.current.onFix(FIX));
    expect(bodies()).toEqual([{ kind: "chome", area: "3" }]);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/analytics/count");
    expect(fetchMock.mock.calls[0][1].credentials).toBe("omit");

    vi.setSystemTime(new Date(`${SUNDAY}T10:10:00+09:00`));
    act(() => result.current.onFix({ ...FIX, inMarket: false }));
    expect(bodies()).toEqual([{ kind: "chome", area: "3" }, { kind: "chome", area: "outside" }]);
  });

  it("一度閉じた端末では、開き直しても案内を出さずに送る", () => {
    const first = setup();
    act(() => first.result.current.closeNotice());
    first.unmount();
    const { result } = setup();
    act(() => result.current.onFix(FIX));
    expect(result.current.noticeVisible).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("測位に失敗したときの仮の位置（誤差なし）では、案内も出さず送りもしない", () => {
    const { result } = setup();
    const fake = { lat: 33.5614118, lng: 133.5379706, inMarket: false };
    act(() => result.current.onFix(fake));
    expect(result.current.noticeVisible).toBe(false);
    act(() => result.current.closeNotice());
    act(() => result.current.onFix(fake));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["取得設定が OFF・日曜市以外の地図", { enabled: false }, `${SUNDAY}T10:01:00+09:00`],
    ["中止・休市・開催日が不明", { openDateIso: undefined }, `${SUNDAY}T10:01:00+09:00`],
    ["次の開催日が今日ではない", { openDateIso: "2026-12-27" }, `${SUNDAY}T10:01:00+09:00`],
    ["開催時間の外", {}, `${SUNDAY}T16:00:00+09:00`],
  ])("%s なら、案内も出さず送りもしない", (_name, props, now) => {
    vi.setSystemTime(new Date(now));
    const { result } = setup(props);
    act(() => result.current.onFix(FIX));
    expect(result.current.noticeVisible).toBe(false);
    act(() => result.current.closeNotice());
    act(() => result.current.onFix(FIX));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("アクセス解析を止めた端末では、案内も出さず送りもしない", () => {
    setAnalyticsOptOut(true);
    const { result } = setup();
    act(() => result.current.onFix(FIX));
    expect(result.current.noticeVisible).toBe(false);
    act(() => result.current.closeNotice());
    act(() => result.current.onFix(FIX));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
