import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useFavoriteEntriesState } from "./useFavorites";

describe("useFavoriteEntriesState", () => {
  it("localStorage を読み終えたら loaded になる（読み終える前の空配列を「なし」と取り違えないため）", () => {
    const { result } = renderHook(() => useFavoriteEntriesState());

    expect(result.current.loaded).toBe(true);
    expect(result.current.entries).toEqual([]);
  });
});
