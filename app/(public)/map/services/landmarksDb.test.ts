import { describe, it, expect, vi } from "vitest";
import { fetchLandmarksFromDb } from "./landmarksDb";

const makeSupabase = (result: { data?: unknown[]; error?: { message: string } | null }) => {
  return {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({
          data: result.data ?? null,
          error: result.error ?? null,
        }),
      }),
    }),
  } as unknown as Parameters<typeof fetchLandmarksFromDb>[0];
};

describe("fetchLandmarksFromDb", () => {
  it("正常時は行をLandmarkに変換して返す", async () => {
    const supabase = makeSupabase({
      data: [
        {
          key: "landmark-1",
          name: "高知城",
          description: "説明",
          image_url: "https://example.com/image.png",
          latitude: 33.56,
          longitude: 133.53,
          width_px: 100,
          height_px: 80,
          show_at_min_zoom: true,
        },
      ],
    });

    const result = await fetchLandmarksFromDb(supabase);

    expect(result).toEqual([
      {
        key: "landmark-1",
        name: "高知城",
        description: "説明",
        url: "https://example.com/image.png",
        lat: 33.56,
        lng: 133.53,
        widthPx: 100,
        heightPx: 80,
        showAtMinZoom: true,
        // スポット用の列が無い行は既定値で埋める
        category: undefined,
        transitMode: undefined,
        lines: [],
        tags: [],
        notes: undefined,
        externalUrl: undefined,
        photoUrl: undefined,
        photoCredit: undefined,
        openFrom: undefined,
        openUntil: undefined,
        showOnMap: true,
        // verified 列が無い行は「未確認」と断定しない
        verified: undefined,
      },
    ]);
  });

  it("スポット用の列（category・写真・タグなど）を引き継ぐ", async () => {
    const supabase = makeSupabase({
      data: [
        {
          key: "tram-harimayabashi",
          name: "はりまや橋停留場",
          description: "説明",
          image_url: "/tram.svg",
          latitude: 33.5596,
          longitude: 133.5424,
          width_px: 40,
          height_px: 40,
          show_at_min_zoom: true,
          category: "transit",
          transit_mode: "tram",
          lines: ["伊野線"],
          tags: ["屋根あり"],
          notes: "補足",
          external_url: "https://example.com/timetable",
          photo_url: "https://example.com/photo.jpg",
          photo_credit: "写真: someone",
          open_from: "06:00",
          open_until: "23:00",
          show_on_map: false,
          verified: true,
        },
      ],
    });

    const [result] = await fetchLandmarksFromDb(supabase);

    expect(result.category).toBe("transit");
    expect(result.transitMode).toBe("tram");
    expect(result.lines).toEqual(["伊野線"]);
    expect(result.tags).toEqual(["屋根あり"]);
    expect(result.notes).toBe("補足");
    expect(result.externalUrl).toBe("https://example.com/timetable");
    expect(result.photoUrl).toBe("https://example.com/photo.jpg");
    expect(result.photoCredit).toBe("写真: someone");
    expect(result.openFrom).toBe("06:00");
    expect(result.openUntil).toBe("23:00");
    expect(result.showOnMap).toBe(false);
    expect(result.verified).toBe(true);
  });

  it("既知の目印写真だけに説明を付け、同じ施設の別写真には引き継がない", async () => {
    const row = {
      key: "restroom-hirome", name: "ひろめ市場", image_url: "/hirome.svg",
      latitude: 33.56, longitude: 133.53, width_px: 40, height_px: 40,
    };
    const original = await fetchLandmarksFromDb(makeSupabase({
      data: [{
        ...row,
        photo_url: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/Hirome_Market_Entrance.jpg/960px-Hirome_Market_Entrance.jpg",
      }],
    }));
    const changed = await fetchLandmarksFromDb(makeSupabase({
      data: [{ ...row, photo_url: "https://example.com/replacement.jpg" }],
    }));
    expect(original[0].photoLandmark).toEqual({
      label: "ひろめ市場の建物入口",
      note: "お手洗いの入口ではありません",
    });
    expect(changed[0].photoLandmark).toBeUndefined();
  });

  it("スポット用の列が無い環境では基本列だけで取り直す", async () => {
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const order = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: "column map_landmarks.category does not exist" } })
      .mockResolvedValueOnce({ data: null, error: { message: "column map_landmarks.category does not exist" } })
      .mockResolvedValueOnce({
        data: [
          {
            key: "castle",
            name: "高知城",
            description: "",
            image_url: "/castle.png",
            latitude: 33.56,
            longitude: 133.53,
            width_px: 80,
            height_px: 60,
            show_at_min_zoom: true,
          },
        ],
        error: null,
      });
    const select = vi.fn().mockReturnValue({ order });
    const supabase = { from: vi.fn().mockReturnValue({ select }) } as unknown as Parameters<
      typeof fetchLandmarksFromDb
    >[0];

    const result = await fetchLandmarksFromDb(supabase);

    expect(select).toHaveBeenCalledTimes(3);
    expect(select.mock.calls[2][0]).not.toContain("category");
    expect(result.map((l) => l.key)).toEqual(["castle"]);
    expect(result[0].category).toBeUndefined();
    // 列が無いだけなのに全件「未確認」にしない（SpotCardの注記が誤って一斉に出る）
    expect(result[0].verified).toBeUndefined();
    consoleWarnSpy.mockRestore();
  });

  it("英語名・英語の説明を引き継ぎ、未登録なら付けない", async () => {
    const row = {
      key: "restroom-central-park", name: "中央公園 公衆お手洗い", description: "通りから南へすぐ", image_url: "/restroom.svg",
      latitude: 33.56, longitude: 133.54, width_px: 40, height_px: 40,
    };
    const [registered, missing] = await fetchLandmarksFromDb(makeSupabase({
      data: [
        { ...row, name_en: "Central Park Public Restroom", description_en: "Just south of the market." },
        { ...row, name_en: null, description_en: null },
      ],
    }));

    expect(registered).toMatchObject({
      name: "中央公園 公衆お手洗い",
      nameEn: "Central Park Public Restroom",
      descriptionEn: "Just south of the market.",
    });
    expect(missing).not.toHaveProperty("nameEn");
    expect(missing).not.toHaveProperty("descriptionEn");
  });

  it("英語の列だけが無い環境では、スポット用の列を保ったまま取り直す", async () => {
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const order = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: "column map_landmarks.name_en does not exist" } })
      .mockResolvedValueOnce({
        data: [{
          key: "restroom-central-park", name: "中央公園 公衆お手洗い", image_url: "/restroom.svg",
          latitude: 33.56, longitude: 133.54, width_px: 40, height_px: 40, category: "restroom",
        }],
        error: null,
      });
    const select = vi.fn().mockReturnValue({ order });
    const supabase = { from: vi.fn().mockReturnValue({ select }) } as unknown as Parameters<
      typeof fetchLandmarksFromDb
    >[0];

    const [result] = await fetchLandmarksFromDb(supabase);

    expect(select).toHaveBeenCalledTimes(2);
    expect(select.mock.calls[1][0]).not.toContain("name_en");
    expect(result.category).toBe("restroom");
    consoleWarnSpy.mockRestore();
  });

  it("必須項目が欠けている行は除外する", async () => {
    const supabase = makeSupabase({
      data: [
        {
          key: "landmark-broken",
          name: null,
          description: null,
          image_url: "https://example.com/image.png",
          latitude: 33.56,
          longitude: 133.53,
          width_px: 100,
          height_px: 80,
          show_at_min_zoom: false,
        },
      ],
    });

    const result = await fetchLandmarksFromDb(supabase);

    expect(result).toEqual([]);
  });

  it("取得エラー時は例外を投げず空配列を返す（他のマップデータ表示を巻き込まないため）", async () => {
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const supabase = makeSupabase({ error: { message: "permission denied for table map_landmarks" } });

    const result = await fetchLandmarksFromDb(supabase);

    expect(result).toEqual([]);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "[fetchLandmarksFromDb] failed:",
      "permission denied for table map_landmarks"
    );

    consoleWarnSpy.mockRestore();
  });
});
