import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
const rollout = vi.hoisted(() => vi.fn());
vi.mock("./rollout.server", () => ({ readPublicScheduleRollout: rollout }));
import { marketOfScheduleTarget, readScheduleVisibility } from "./markets.server";

it("日曜市は公開切り替えの設定、ほかの市は市の公開状態で判定する", async () => {
  rollout.mockResolvedValue(false);
  expect(await readScheduleVisibility({ slug: "nichiyo", is_public: true })).toBe(false);
  expect(await readScheduleVisibility({ slug: "mokuyo", is_public: true })).toBe(true);
  expect(await readScheduleVisibility({ slug: "mokuyo", is_public: false })).toBe(false);
  expect(rollout).toHaveBeenCalledTimes(1);
});

it("場所・登録・繰り返しのどれからでも、その市をたどる。見つからなければ null", async () => {
  const rows: Record<string, Record<string, Record<string, string>>> = {
    market_place_schedule_rules: { r: { membership_id: "m" } },
    market_place_memberships: { m: { location_id: "l" } },
    market_locations: { l: { market_id: "thu" } },
  };
  const db = { from: (table: string) => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: async () => ({ data: rows[table]?.[id] ?? null, error: null }) }) }) }) } as unknown as SupabaseClient;
  for (const target of [{ locationId: "l" }, { membershipId: "m" }, { ruleId: "r" }]) expect(await marketOfScheduleTarget(db, target)).toBe("thu");
  expect(await marketOfScheduleTarget(db, { ruleId: "none" })).toBeNull();
  expect(await marketOfScheduleTarget(db, {})).toBeNull();
});
