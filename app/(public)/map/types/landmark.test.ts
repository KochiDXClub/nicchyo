import { describe, expect, it } from "vitest";
import { localizeLandmark, type Landmark } from "./landmark";

const landmark: Landmark = {
  key: "restroom-central-park",
  name: "中央公園 公衆お手洗い",
  description: "日曜市の通りから南へすぐ",
  nameEn: "Central Park Public Restroom",
  descriptionEn: "Just south of the market street.",
  url: "/restroom.svg",
  lat: 33.56,
  lng: 133.54,
  widthPx: 40,
  heightPx: 40,
  showAtMinZoom: false,
};

describe("localizeLandmark", () => {
  it("英語では登録済みの英語名・英語の説明にする", () => {
    expect(localizeLandmark(landmark, "en")).toMatchObject({
      name: "Central Park Public Restroom",
      description: "Just south of the market street.",
    });
  });

  it("英語が未登録の項目だけ日本語のまま出す", () => {
    expect(localizeLandmark({ ...landmark, descriptionEn: undefined }, "en")).toMatchObject({
      name: "Central Park Public Restroom",
      description: "日曜市の通りから南へすぐ",
    });
    expect(localizeLandmark({ ...landmark, nameEn: undefined }, "en").name).toBe("中央公園 公衆お手洗い");
  });

  it("日本語では英語版があっても日本語のままで、英語の列は画面へ渡さない", () => {
    const result = localizeLandmark(landmark, "ja");
    expect(result.name).toBe("中央公園 公衆お手洗い");
    expect(result).not.toHaveProperty("nameEn");
    expect(result).not.toHaveProperty("descriptionEn");
  });
});
