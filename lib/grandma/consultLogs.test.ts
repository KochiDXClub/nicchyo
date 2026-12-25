import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { insertConsultLogs } from "./consultLogs";

const insert = vi.fn();
const vendorsIn = vi.fn();
const supabase = {
  from: (table: string) =>
    table === "vendors" ? { select: () => ({ in: vendorsIn }) } : { insert },
} as unknown as SupabaseClient<Database>;

const log = (storeId: string | null) => ({
  store_id: storeId,
  intent_category: "おすすめ",
  keywords: [],
  location_type: "unknown",
  is_recommendation: storeId !== null,
  visitor_key: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("insertConsultLogs", () => {
  it("ふつうはまとめて 1 回で入れる", async () => {
    insert.mockResolvedValue({ error: null });
    await insertConsultLogs(supabase, [log("a"), log("b")]);
    expect(insert).toHaveBeenCalledOnce();
    expect(vendorsIn).not.toHaveBeenCalled();
  });

  it("消えた店があって外部キー違反になったら、その店だけ store_id を null にして入れ直す（#1503）", async () => {
    insert.mockResolvedValueOnce({ error: { code: "23503", message: "fk" } }).mockResolvedValueOnce({ error: null });
    vendorsIn.mockResolvedValue({ data: [{ id: "a" }], error: null });

    await insertConsultLogs(supabase, [log("a"), log("gone")]);

    expect(vendorsIn).toHaveBeenCalledWith("id", ["a", "gone"]);
    expect(insert).toHaveBeenLastCalledWith([log("a"), { ...log("gone"), store_id: null }]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("外部キー以外のエラーは入れ直さず、ログに出すだけ", async () => {
    insert.mockResolvedValue({ error: { code: "42501", message: "denied" } });
    await insertConsultLogs(supabase, [log("a")]);
    expect(insert).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledOnce();
  });
});
