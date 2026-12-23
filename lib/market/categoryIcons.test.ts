import { describe, expect, it } from "vitest";
import { getCategoryIcon } from "./categoryIcons";

describe("getCategoryIcon", () => {
  it("予定の4種類それぞれに別のアイコンを返す", () => {
    const icons = (["season", "vendor", "event", "notice"] as const).map(getCategoryIcon);
    icons.forEach((icon) => expect(icon).toBeTruthy());
    expect(new Set(icons).size).toBe(4);
  });
});
