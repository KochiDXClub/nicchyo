import { expect, it } from "vitest";
import { storyMapExpiry } from "./expiration";

it("木曜市の地図掲載は、端末のタイムゾーンによらず開催日翌日のJST 0時まで", () => {
  expect(storyMapExpiry("2026-12-17").toISOString()).toBe("2026-12-17T15:00:00.000Z");
  expect(storyMapExpiry("2026-12-31").toISOString()).toBe("2026-12-31T15:00:00.000Z");
});
