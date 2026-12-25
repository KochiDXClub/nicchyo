import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadHeartSummary } from "./heartSummary";

function client(result: { data?: unknown; error?: unknown }) {
  const select = vi.fn(async () => result);
  const from = vi.fn(() => ({ select }));
  return { supabase: { from } as unknown as SupabaseClient, from, select };
}

describe("loadHeartSummary", () => {
  it("日ごとの件数を足した view を 1 行で読む（#1069）", async () => {
    const { supabase, from, select } = client({ data: [{ total: 9, this_week: 2 }], error: null });
    expect(await loadHeartSummary(supabase)).toEqual({ total: 9, thisWeek: 2 });
    expect(from).toHaveBeenCalledWith("content_reaction_summary");
    expect(select).toHaveBeenCalledWith("total, this_week");
  });

  it("行が無ければ 0、読めなければ null", async () => {
    expect(await loadHeartSummary(client({ data: [], error: null }).supabase)).toEqual({ total: 0, thisWeek: 0 });
    expect(await loadHeartSummary(client({ data: null, error: { message: "denied" } }).supabase)).toBeNull();
  });
});
