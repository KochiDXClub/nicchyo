import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const optedOut = vi.fn();
vi.mock("@/lib/analytics/consentClient", () => ({ isAnalyticsOptedOut: () => optedOut() }));

import { LOCALE_USAGE_DELAY_MS, startLocaleUsage } from "./localeUsage";

const MINUTE = 60 * 1000;

/** ページの読み込み直し（言語の切り替え）を真似る：前のページの後始末をして、新しい言語で始め直す */
function reload(stop: () => void, locale: "ja" | "en") {
  stop();
  return startLocaleUsage(locale);
}

describe("startLocaleUsage", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/map");
    optedOut.mockReturnValue(false);
    fetchMock.mockReset().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function sentBodies() {
    return fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
  }

  it("3 分たったら、そのときの言語と switched だけを keepalive で 1 回送る", () => {
    expect(LOCALE_USAGE_DELAY_MS).toBe(3 * MINUTE);
    startLocaleUsage("en");
    vi.advanceTimersByTime(3 * MINUTE - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/analytics/count");
    expect(init).toMatchObject({ method: "POST", keepalive: true });
    expect(JSON.parse(init.body)).toEqual({ kind: "locale", locale: "en", switched: false });
  });

  it("3 分より前に止まった（離れた）ら送らない", () => {
    const stop = startLocaleUsage("ja");
    vi.advanceTimersByTime(2 * MINUTE);
    stop();
    vi.advanceTimersByTime(10 * MINUTE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("途中で言語を切り替えて読み込み直しても、最初の 3 分で 1 回だけ、切り替え後の言語と switched: true を送る", () => {
    let stop = startLocaleUsage("ja");
    vi.advanceTimersByTime(1 * MINUTE);
    stop = reload(stop, "en");
    vi.advanceTimersByTime(2 * MINUTE - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(sentBodies()).toEqual([{ kind: "locale", locale: "en", switched: true }]);
    stop();
  });

  it("ja → en → ja と戻しても switched: true", () => {
    let stop = startLocaleUsage("ja");
    vi.advanceTimersByTime(30 * 1000);
    stop = reload(stop, "en");
    vi.advanceTimersByTime(30 * 1000);
    stop = reload(stop, "ja");
    vi.advanceTimersByTime(2 * MINUTE);
    expect(sentBodies()).toEqual([{ kind: "locale", locale: "ja", switched: true }]);
    stop();
  });

  it("同じ言語のまま読み込み直しても switched: false で、送るのは 1 回", () => {
    let stop = startLocaleUsage("ja");
    vi.advanceTimersByTime(1 * MINUTE);
    stop = reload(stop, "ja");
    vi.advanceTimersByTime(2 * MINUTE);
    expect(sentBodies()).toEqual([{ kind: "locale", locale: "ja", switched: false }]);
    stop = reload(stop, "en");
    vi.advanceTimersByTime(10 * MINUTE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });

  it("3 分より前に離れ、3 分を過ぎてから同じタブに戻っても送らない", () => {
    const stop = startLocaleUsage("ja");
    vi.advanceTimersByTime(1 * MINUTE);
    stop();
    vi.advanceTimersByTime(5 * MINUTE);
    const stop2 = startLocaleUsage("ja");
    vi.advanceTimersByTime(10 * MINUTE);
    expect(fetchMock).not.toHaveBeenCalled();
    stop2();
  });

  it("3 分の時点で解析を停止していたら送らない", () => {
    startLocaleUsage("ja");
    optedOut.mockReturnValue(true);
    vi.advanceTimersByTime(3 * MINUTE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("3 分の時点で運営・出店者向けの画面（多言語化の対象外）にいたら送らない", () => {
    startLocaleUsage("ja");
    window.history.replaceState(null, "", "/admin/analytics");
    vi.advanceTimersByTime(3 * MINUTE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("英語の URL（/en/map）は来訪者の画面として送る", () => {
    window.history.replaceState(null, "", "/en/map");
    startLocaleUsage("en");
    vi.advanceTimersByTime(3 * MINUTE);
    expect(sentBodies()).toEqual([{ kind: "locale", locale: "en", switched: false }]);
  });

  it("sessionStorage が使えないときは数えない（切り替えをまたいで正しく数えられないため）", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    startLocaleUsage("ja");
    vi.advanceTimersByTime(10 * MINUTE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("壊れた値が保存されていたら、新しい訪問として始め直す", () => {
    window.sessionStorage.setItem("nicchyo:locale-usage", "{not json");
    startLocaleUsage("en");
    vi.advanceTimersByTime(3 * MINUTE);
    expect(sentBodies()).toEqual([{ kind: "locale", locale: "en", switched: false }]);
  });

  it("送信の失敗は外に出さない", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    startLocaleUsage("ja");
    expect(() => vi.advanceTimersByTime(3 * MINUTE)).not.toThrow();
    await Promise.resolve();
  });
});
