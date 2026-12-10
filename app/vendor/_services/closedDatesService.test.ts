import { beforeEach, describe, expect, it, vi } from "vitest";

const updateResult = vi.hoisted(() => ({ current: { data: [] as unknown[] | null, error: null as unknown } }));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const chain = {
      update: () => chain,
      eq: () => chain,
      select: async () => updateResult.current,
    };
    return { from: () => chain };
  },
}));

import { saveClosedDates } from "./closedDatesService";

describe("saveClosedDates", () => {
  beforeEach(() => {
    updateResult.current = { data: [{ id: "v1" }], error: null };
  });

  it("1 件更新できたら成功する", async () => {
    await expect(saveClosedDates("v1", ["2026-12-13"])).resolves.toBeUndefined();
  });

  it("0 件（RLS で弾かれた・店舗が無い）なら成功と扱わず投げる", async () => {
    updateResult.current = { data: [], error: null };
    await expect(saveClosedDates("v1", ["2026-12-13"])).rejects.toThrow("休業日を保存できませんでした");
  });
});
