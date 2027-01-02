import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { StallPositionClient } from "./StallPositionClient";

type MapProps = { selectedId: string; start: { lat: number; lng: number }; aimed: boolean; onAim: (at: { lat: number; lng: number }) => void; onPick: (id: string) => void };

// 地図の代わりに、地図を動かす操作と、点を押す操作だけを置く
vi.mock("next/dynamic", () => ({
  default: () => function FakeMap({ selectedId, start, aimed, onAim, onPick }: MapProps) {
    return (
      <>
        <output>{aimed ? "合わせた位置" : `${start.lat}, ${start.lng}`}</output>
        <button type="button" onClick={() => onAim({ lat: 33.5616, lng: 133.5386 })}>地図を動かす</button>
        <button type="button" onClick={() => onPick(selectedId)}>選択中の点を押す</button>
      </>
    );
  },
}));
vi.mock("@/components/admin/MarketScope", () => ({
  MarketScope: ({ children }: { children: (scope: object) => React.ReactNode }) => children({ market: null, loaded: () => {}, lock: () => {} }),
}));

const place = { id: "a", store_number: 1, latitude: 33.5615, longitude: 133.5385, road_id: "main", road_side: "left" };
const sheet = { market: { id: "m", name: "日曜市" }, markets: [], places: [place], positions: [] };
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
  Response.json(init?.method === "POST" ? { version: 1 } : sheet),
);

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

it("合わせたあとに選択中の点を押しても、十字の位置を記録する", async () => {
  render(<StallPositionClient />);
  fireEvent.click(await screen.findByText("地図を動かす"));
  fireEvent.click(screen.getByText("選択中の点を押す"));
  fireEvent.click(screen.getByText("十字の位置で記録"));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ locationId: "a", latitude: 33.5616, longitude: 133.5386 });
});

it("記録したあとは、最後の区画でも、地図を記録した位置に戻す", async () => {
  render(<StallPositionClient />);
  fireEvent.click(await screen.findByText("地図を動かす"));
  fireEvent.click(screen.getByText("十字の位置で記録"));
  expect(await screen.findByText("33.5616, 133.5386")).toBeTruthy();
});

it("ほかの人が先に直していたら、最新の位置を出し、次はその続きとして記録する", async () => {
  const theirs = { location_id: "a", version: 7, latitude: 33.5617, longitude: 133.5387, facing: 90, method: "pin", accuracy_m: 2, recorded_at: "2027-01-01T00:00:00Z" };
  render(<StallPositionClient />);
  fireEvent.click(await screen.findByText("地図を動かす"));
  fetchMock.mockResolvedValueOnce(Response.json({ error: "x" }, { status: 409 }));
  fetchMock.mockResolvedValueOnce(Response.json({ ...sheet, positions: [theirs] }));
  fireEvent.click(screen.getByText("十字の位置で記録"));
  expect(await screen.findByText(/ほかの人が先に直しています/)).toBeTruthy();
  expect(screen.getByText("33.5617, 133.5387")).toBeTruthy();
  fireEvent.click(screen.getByText("十字の位置で記録"));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
  expect(JSON.parse(String(fetchMock.mock.calls[3][1]?.body))).toMatchObject({ expected: 7, facing: 90 });
});

it.each([
  ["つながらない", () => Promise.reject(new TypeError("Failed to fetch")), /通信に失敗しました/],
  ["ログインが切れた", () => Promise.resolve(Response.json({ error: "Unauthorized" }, { status: 401 })), /ログインが切れています/],
])("%sときは、理由を日本語で出し、合わせた位置を残す", async (_name, reply, reason) => {
  render(<StallPositionClient />);
  fireEvent.click(await screen.findByText("地図を動かす"));
  fetchMock.mockImplementationOnce(reply);
  fireEvent.click(screen.getByText("十字の位置で記録"));
  expect(await screen.findByText(reason)).toBeTruthy();
  expect(screen.getByText("合わせた位置")).toBeTruthy();
});
