import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useMapEditData } from "./useMapEditData";

afterEach(() => vi.unstubAllGlobals());

const layout = (layoutVersion: number) =>
  new Response(JSON.stringify({ shops: [], vendors: [], roads: [], landmarks: [], layoutVersion }), { status: 200 });

function putBodies(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method === "PUT")
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { layoutVersion?: number });
}

describe("地図の版（楽観ロック）", () => {
  it("読み込んだときの版を保存で送り、保存後は読み直した版を送る", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(layout(3)) // 最初の読み込み
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, layoutVersion: 4 }), { status: 200 })) // 保存
      .mockResolvedValueOnce(layout(4)) // 保存後の読み直し
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, layoutVersion: 5 }), { status: 200 }))
      .mockResolvedValueOnce(layout(5));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMapEditData({ changes: [] }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.handleSave());
    await act(() => result.current.handleSave());

    expect(putBodies(fetchMock).map((body) => body.layoutVersion)).toEqual([3, 4]);
  });

  it("保存後の読み直しに失敗しても、保存の応答の版を持ち、続けて保存できる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(layout(3))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, layoutVersion: 4 }), { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 500 })) // 読み直しが失敗
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, layoutVersion: 5 }), { status: 200 }))
      .mockResolvedValueOnce(layout(5));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMapEditData({ changes: [], clearPending: vi.fn() }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.handleSave());
    await act(() => result.current.handleSave());

    expect(putBodies(fetchMock).map((body) => body.layoutVersion)).toEqual([3, 4]);
  });

  it("ほかの人が先に保存していたら、サーバーの文言を出し、画面の内容は読み直さない", async () => {
    const stale = { error: "ほかの人が先に地図を保存しました。ページを再読み込みして、最新の内容で直してください。", code: "STALE" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(layout(3))
      .mockResolvedValueOnce(new Response(JSON.stringify(stale), { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    const clearPending = vi.fn();

    const { result } = renderHook(() => useMapEditData({ changes: [], clearPending }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(() => result.current.handleSave());

    expect(result.current.message).toBe(stale.error);
    // 未保存の変更は消さない（手元で控えてから再読み込みできるように）
    expect(clearPending).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
