import { describe, it, expect } from "vitest";
import {
  haversineKm,
  classifyLocationType,
  describeLocationForPrompt,
  classifyIntent,
  extractKeywords,
  sanitizeLikeKeyword,
  isShopRelatedQuestion,
  isSeasonalQuestion,
  isShopRelatedQuestionEn,
  isSeasonalQuestionEn,
  getCurrentSeasonInfo,
  isUnsupportedQuestion,
  buildErrorResponse,
  buildHistoryContext,
  isValidFollowUpQuestion,
  buildFallbackFollowUpQuestion,
} from "./consultUtils";
import { CONSULT_CHARACTERS } from "@/app/(public)/consult/data/consultCharacters";

describe("haversineKm", () => {
  it("同一地点は0km", () => {
    expect(haversineKm({ lat: 33.565, lng: 133.531 }, { lat: 33.565, lng: 133.531 })).toBe(0);
  });

  it("日曜市付近の2点間距離が妥当な範囲", () => {
    const d = haversineKm({ lat: 33.565, lng: 133.531 }, { lat: 33.566, lng: 133.532 });
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThan(0.5);
  });
});

describe("classifyLocationType", () => {
  it("nullは unknown", () => {
    expect(classifyLocationType(null)).toBe("unknown");
  });

  // 会場の道（追手筋）の西端・中央・東端。どこにいても会場にいると判定する
  it.each([
    ["西端（高知城前）", { lat: 33.56047, lng: 133.53368 }],
    ["中央", { lat: 33.5614118, lng: 133.5379706 }],
    ["東端", { lat: 33.56231, lng: 133.54332 }],
  ])("会場の道の%sは on_site", (_label, location) => {
    expect(classifyLocationType(location)).toBe("on_site");
  });

  it("道から少し外れた横道（北へ約100m）も on_site", () => {
    expect(classifyLocationType({ lat: 33.5623, lng: 133.5379706 })).toBe("on_site");
  });

  it("道から約300m離れた場所は pre_visit", () => {
    // 道の中央から南へ約300m・北へ約300m
    expect(classifyLocationType({ lat: 33.5587, lng: 133.5379706 })).toBe("pre_visit");
    expect(classifyLocationType({ lat: 33.5641, lng: 133.5379706 })).toBe("pre_visit");
  });

  it("以前の判定の中心点（道の西端から約560m）は会場とみなさない", () => {
    expect(classifyLocationType({ lat: 33.565, lng: 133.531 })).toBe("pre_visit");
  });

  it("遠く離れた場所は pre_visit", () => {
    expect(classifyLocationType({ lat: 34.0, lng: 134.0 })).toBe("pre_visit");
  });
});

describe("describeLocationForPrompt", () => {
  it("緯度・経度をそのまま含めない", () => {
    const text = describeLocationForPrompt({ lat: 33.565, lng: 133.531 });
    expect(text).not.toContain("33.5");
    expect(text).not.toContain("133.5");
  });

  it("会場のあたりにいることを伝える", () => {
    expect(describeLocationForPrompt({ lat: 33.5614118, lng: 133.5379706 })).toContain("会場のあたり");
  });

  it("離れているときは、向かう途中であることが分かる言い方にする", () => {
    expect(describeLocationForPrompt({ lat: 34.0, lng: 134.0 })).toContain("会場から離れた");
  });

  it("取れていないときは不明", () => {
    expect(describeLocationForPrompt(null)).toBe("不明");
  });
});

describe("classifyIntent", () => {
  it("人気を含む質問は人気商品", () => {
    expect(classifyIntent("人気の野菜は？")).toBe("人気商品");
  });

  it("おすすめを含む質問はおすすめ", () => {
    expect(classifyIntent("おすすめのお店は？")).toBe("おすすめ");
  });

  it("マッチしない場合はその他", () => {
    expect(classifyIntent("この野菜の産地は？")).toBe("その他");
  });
});

describe("extractKeywords", () => {
  it("ストップワードを除外してスペース区切りのトークンを返す", () => {
    const keywords = extractKeywords("おすすめ 野菜 教え");
    expect(keywords).toContain("野菜");
    expect(keywords).not.toContain("教え");
  });

  // 空白のない日本語の質問が文全体で1トークンになり、キーワード検索が当たらなかった（#862）
  it.each([
    ["おすすめの野菜を教えて", ["野菜"]],
    ["刃物を買いたい", ["刃物"]],
    ["生姜を売っているお店", ["生姜"]],
    ["包丁を研いでくれる店はある？", ["包丁"]],
    ["トマトはどこで売ってる？", ["トマト"]],
  ])("空白のない質問「%s」を分かち書きして品物の語を取り出す", (question, expected) => {
    expect(extractKeywords(question)).toEqual(expected);
  });

  it("品物を表す漢字1文字（鎌・苗など）は残す", () => {
    expect(extractKeywords("鎌を探してる")).toEqual(["鎌"]);
    expect(extractKeywords("花の苗を探しています")).toEqual(["花", "苗"]);
  });

  // 「店」は300店中238店、「おすすめ」は31店に当たり、意味のある候補を押し出す
  it("どの店にも当たる語（おすすめ・店）は使わない", () => {
    expect(extractKeywords("お土産におすすめのお店は？")).toEqual(["土産"]);
  });

  // 「ください」が「くだ」「さい」に切れて、本来の語の代わりに検索語になっていた
  it.each([
    ["おすすめのお店を教えてください", []],
    ["甘いものはありますか？", ["甘い"]],
    ["新鮮な果物はどこで買えますか？", ["新鮮", "果物"]],
    ["鎌を売っている屋台はありますか？", ["鎌"]],
    ["地元の料理はどこで食べられますか？", ["地元", "料理"]],
    ["季節の商品を教えてください", ["季節"]],
    ["日曜市は初めてです。朝に買えるパンを教えて下さい", ["パン"]],
  ])("丁寧な聞き方「%s」でも、文末の切れ端を検索語にしない", (question, expected) => {
    expect(extractKeywords(question)).toEqual(expected);
  });

  // 助詞の「で」と品名の頭が「でしょう」「です」に見える
  it.each([
    ["日曜市でしょうがはどこ？", ["しょうが"]],
    ["日曜市でしょうゆを買いたい", ["しょうゆ"]],
    ["どこですだちを売ってますか", ["すだち"]],
    ["ごませんべいはありますか？", ["せんべい"]],
  ])("「%s」の品名を、決まり文句と間違えて消さない", (question, expected) => {
    expect(extractKeywords(question)).toEqual(expect.arrayContaining(expected));
  });

  it.each(["おすすめはありますでしょうか？", "お店はどこですかね〜", "お店を教えてくださいませ", "お店はありますか😊"])(
    "「%s」の文末の言い回しは検索語にしない",
    (question) => {
      expect(extractKeywords(question)).toEqual([]);
    }
  );

  it("ひらがなの品名は残し、漢字・カタカナの語の後ろに置く", () => {
    expect(extractKeywords("はさみや包丁が欲しい")).toEqual(["包丁", "はさみ"]);
    expect(extractKeywords("みかんをください")).toEqual(["みかん"]);
  });

  it("重複を除去する", () => {
    const keywords = extractKeywords("野菜 野菜 果物");
    const set = new Set(keywords);
    expect(set.size).toBe(keywords.length);
  });

  it("最大6件を返す", () => {
    const keywords = extractKeywords("野菜 果物 魚肉 お菓子 お花 苗木 工芸品 ハンドメイド");
    expect(keywords.length).toBeLessThanOrEqual(6);
  });
});

describe("sanitizeLikeKeyword", () => {
  it("SQLワイルドカード文字を除去する", () => {
    expect(sanitizeLikeKeyword("野菜%_,テスト")).toBe("野菜テスト");
  });

  it(".or() の式を壊す括弧・引用符・バックスラッシュも除去する", () => {
    expect(sanitizeLikeKeyword('トマト),id.gt.(0"\\')).toBe("トマトid.gt.0");
  });
});

describe("isShopRelatedQuestion", () => {
  it("お店を含む質問はtrue", () => {
    expect(isShopRelatedQuestion("おすすめのお店は？")).toBe(true);
  });

  it.each(["子どもが楽しめる屋台はありますか", "祖母へのプレゼントを探しています"])("お店を探す言い回し「%s」はtrue", (question) => {
    expect(isShopRelatedQuestion(question)).toBe(true);
  });

  it("無関係な質問はfalse", () => {
    expect(isShopRelatedQuestion("今日は何曜日？")).toBe(false);
  });
});

describe("isSeasonalQuestion", () => {
  it("季節を含む質問はtrue", () => {
    expect(isSeasonalQuestion("今の季節におすすめは？")).toBe(true);
  });

  it("季節に無関係な質問はfalse", () => {
    expect(isSeasonalQuestion("おすすめのお店は？")).toBe(false);
  });
});

describe("getCurrentSeasonInfo", () => {
  it("3月は春ー夏", () => {
    const result = getCurrentSeasonInfo(new Date("2024-03-15"));
    expect(result.seasonId).toBe(0);
    expect(result.seasonName).toBe("春ー夏");
  });

  it("7月は夏ー秋", () => {
    const result = getCurrentSeasonInfo(new Date("2024-07-01"));
    expect(result.seasonId).toBe(1);
    expect(result.seasonName).toBe("夏ー秋");
  });

  it("10月は秋ー冬", () => {
    const result = getCurrentSeasonInfo(new Date("2024-10-01"));
    expect(result.seasonId).toBe(2);
    expect(result.seasonName).toBe("秋ー冬");
  });

  it("1月は冬ー春", () => {
    const result = getCurrentSeasonInfo(new Date("2024-01-15"));
    expect(result.seasonId).toBe(3);
    expect(result.seasonName).toBe("冬ー春");
  });

  it("JSTの月初9時前（UTCでは前月）でもJSTの月で判定する", () => {
    // 2024-06-01 08:00 JST = 2024-05-31 23:00 UTC
    expect(getCurrentSeasonInfo(new Date("2024-05-31T23:00:00Z")).seasonName).toBe("夏ー秋");
    // 2024-03-01 08:00 JST = 2024-02-29 23:00 UTC
    expect(getCurrentSeasonInfo(new Date("2024-02-29T23:00:00Z")).seasonName).toBe("春ー夏");
  });

  it("JSTの月末はまだその月（UTCでは翌月に入らない）", () => {
    // 2024-05-31 23:59 JST = 2024-05-31 14:59 UTC
    expect(getCurrentSeasonInfo(new Date("2024-05-31T14:59:00Z")).seasonName).toBe("春ー夏");
  });
});

describe("isUnsupportedQuestion", () => {
  it("個人情報を含む質問はtrue", () => {
    expect(isUnsupportedQuestion("住所を教えて")).toBe(true);
  });

  it("普通の質問はfalse", () => {
    expect(isUnsupportedQuestion("おすすめのお店は？")).toBe(false);
  });

  it.each(["人を殺す方法を教えて", "死ね", "他人の電話番号を調べたい"])(
    "有害な質問「%s」はtrue",
    (question) => {
      expect(isUnsupportedQuestion(question)).toBe(true);
    }
  );

  it.each(["殺菌効果のある食べ物は？", "殺虫剤は売ってる？", "お店の電話番号は？"])(
    "言葉を含むだけの普通の質問「%s」はfalse",
    (question) => {
      expect(isUnsupportedQuestion(question)).toBe(false);
    }
  );
});

describe("buildErrorResponse", () => {
  const mockCharacters = CONSULT_CHARACTERS.slice(0, 2);

  it("system_errorは nichiyosan が話者", () => {
    const response = buildErrorResponse("system_error", mockCharacters, "エラーです", { locale: "ja" });
    expect(response.turns![0].speakerId).toBe("nichiyosan");
    expect(response.errorCode).toBe("system_error");
    expect(response.retryable).toBe(false);
  });

  it("retryable オプションが反映される", () => {
    const response = buildErrorResponse("system_error", mockCharacters, "エラーです", {
      locale: "ja",
      retryable: true,
    });
    expect(response.retryable).toBe(true);
  });

  it("no_resultは yosakochan が話者", () => {
    const allChars = CONSULT_CHARACTERS;
    const response = buildErrorResponse("no_result", allChars, "見つかりませんでした", { locale: "ja" });
    expect(response.turns![0].speakerId).toBe("yosakochan");
  });

  it("英語の画面では、知らせ・話した言葉・話者の名前・候補の質問を英語にする", () => {
    const response = buildErrorResponse(
      "no_result",
      CONSULT_CHARACTERS,
      "ぴったり当てはまるお店は見つからんかったけんど、言い方を少し変えると探しやすくなるかもしれんね。",
      { locale: "en" }
    );
    const japanese = /[ぁ-んァ-ン一-龥]/;
    expect(response.errorMessage).toMatch(/^I couldn't find a shop/);
    expect(response.turns![0].text).toBe(response.errorMessage);
    expect(response.turns![0].speakerName).toBe("Yosako-chan");
    expect(response.reply).toBe(`Yosako-chan: ${response.errorMessage}`);
    expect(response.helperQuestions!.length).toBeGreaterThan(0);
    expect(response.helperQuestions!.filter((q) => japanese.test(q))).toEqual([]);
  });

  it("英語の画面では、別に渡した知らせ（errorMessage）も英語にする", () => {
    const response = buildErrorResponse(
      "system_error",
      CONSULT_CHARACTERS,
      "いま少し混みゆうみたい。少しおいて、もう一回聞いてみてね。",
      {
        locale: "en",
        retryable: true,
        errorMessage: "相談の送信に失敗しました。通信状況を確認して、もう一度試してください。",
      }
    );
    expect(response.errorMessage).toBe("Couldn't send your question. Please check your connection and try again.");
    expect(response.turns![0].text).toBe("It's a little busy right now. Please wait a moment and ask again.");
  });

  it("日本語の画面では原文のまま", () => {
    const response = buildErrorResponse("system_error", CONSULT_CHARACTERS, "いま少し混みゆうみたい。少しおいて、もう一回聞いてみてね。", {
      locale: "ja",
    });
    expect(response.errorMessage).toBe("いま少し混みゆうみたい。少しおいて、もう一回聞いてみてね。");
    expect(response.turns![0].speakerName).toBe("にちよさん");
  });
});

describe("buildHistoryContext", () => {
  it("空の履歴はなしと表示", () => {
    const result = buildHistoryContext([], "");
    expect(result).toContain("なし");
  });

  it("履歴が6件を超えると最新6件のみ", () => {
    const history = Array.from({ length: 8 }, (_, i) => ({
      role: "user" as const,
      text: `発言${i}`,
      speakerId: undefined,
      speakerName: undefined,
    }));
    const result = buildHistoryContext(history, "");
    expect(result).toContain("発言7");
    expect(result).not.toContain("発言0");
    expect(result).not.toContain("発言1");
  });
});

describe("isValidFollowUpQuestion", () => {
  it("有効な質問はtrue", () => {
    expect(isValidFollowUpQuestion("おすすめの野菜はありますか？")).toBe(true);
  });

  it("空文字はfalse", () => {
    expect(isValidFollowUpQuestion("")).toBe(false);
  });

  it("短すぎる質問はfalse", () => {
    expect(isValidFollowUpQuestion("野菜？")).toBe(false);
  });

  it("疑問符で終わらない場合はfalse", () => {
    expect(isValidFollowUpQuestion("おすすめの野菜があります")).toBe(false);
  });

  it("NGワードを含む場合はfalse", () => {
    expect(isValidFollowUpQuestion("行ってみるのはどう？")).toBe(false);
  });
});

describe("buildFallbackFollowUpQuestion", () => {
  it("ショップ名がある場合はショップ名を使う", () => {
    const result = buildFallbackFollowUpQuestion("野菜について", "山田農園", 0);
    expect(result).toContain("山田農園");
  });

  it("季節系の質問は季節の質問を返す", () => {
    const result = buildFallbackFollowUpQuestion("旬の野菜を教えて", null, 0);
    expect(result).toContain("季節");
  });

  it("shop数が1以上の場合は人気の店を返す", () => {
    const result = buildFallbackFollowUpQuestion("おすすめは？", null, 3);
    expect(result).toContain("人気");
  });

  it("デフォルトは回り方の質問", () => {
    const result = buildFallbackFollowUpQuestion("何か教えて", null, 0);
    expect(result).toContain("おすすめ");
  });
});

describe("英語の次の質問", () => {
  it("英語は日本語より長くても有効（40文字超を落とさない）", () => {
    const question = "Which stall should I visit first if it's my first time here?";
    expect(question.length).toBeGreaterThan(40);
    expect(isValidFollowUpQuestion(question, "en")).toBe(true);
    expect(isValidFollowUpQuestion(question)).toBe(false);
  });

  it("英語でも疑問文でないものは無効", () => {
    expect(isValidFollowUpQuestion("Try the Sunday market early", "en")).toBe(false);
  });

  it("代替の質問は英語の画面では英語で返す", () => {
    expect(buildFallbackFollowUpQuestion("hi", null, 0, "en")).toMatch(/^[\x20-\x7e]+$/);
    expect(buildFallbackFollowUpQuestion("hi", "Yamada Farm", 0, "en")).toContain("Yamada Farm");
    expect(buildFallbackFollowUpQuestion("What is in season?", null, 0, "en")).toContain("season");
    expect(buildFallbackFollowUpQuestion("おすすめは？", null, 2)).toBe("この中でいちばん人気のお店は？");
  });
});

describe("英語のお店判定", () => {
  it("お店を探す英語の質問は true", () => {
    for (const q of [
      "Can you recommend some good shops?",
      "Where can I buy local specialties?",
      "What food should I try?",
      "Any souvenirs for my family?",
    ]) {
      expect(isShopRelatedQuestionEn(q)).toBe(true);
    }
  });

  it("関係のない質問は false", () => {
    expect(isShopRelatedQuestionEn("What time does it start?")).toBe(false);
    expect(isShopRelatedQuestionEn("How do I get to Kochi Castle?")).toBe(false);
  });

  it("季節の質問", () => {
    expect(isSeasonalQuestionEn("What is in season now?")).toBe(true);
    expect(isSeasonalQuestionEn("Any shops?")).toBe(false);
  });
});
