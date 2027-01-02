import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { StallPositionClient } from "./StallPositionClient";

type MapProps = { selectedId: string; onAim: (at: { lat: number; lng: number }) => void; onPick: (id: string) => void };

// 地図の代わりに、地図を動かす操作と、点を押す操作だけを置く
vi.mock("next/dynamic", () => ({
  default: () => function FakeMap({ selectedId, onAim, onPick }: MapProps) {
    return (
      <>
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
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
  Response.json(init?.method === "POST" ? { version: 1 } : { market: { id: "m", name: "日曜市" }, markets: [], places: [place], positions: [] }),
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
