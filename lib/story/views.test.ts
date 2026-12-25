import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recordStoryView } from "./views";

const fetchMock = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

it("来訪者の ID を送らず、この端末で 1 投稿 1 回だけ送る（#1069）", async () => {
  fetchMock.mockResolvedValue({ ok: true });

  recordStoryView("a");
  await flush();
  recordStoryView("a");
  await flush();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/stories/a/views");
  expect(init.body).toBeUndefined();
});

it("送れなかったら覚えず、次に開いたときにもう一度送る", async () => {
  fetchMock.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });

  recordStoryView("a");
  await flush();
  recordStoryView("a");
  await flush();

  expect(fetchMock).toHaveBeenCalledTimes(2);
});
