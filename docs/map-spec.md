▼ nicchyo マップ・相談まわり 実装仕様書（app/(public)/map, consult, story, facilities, calendar 一式）
<!-- doc-path-base: app/(public)/map/ -->

あなたは「nicchyo研究プロジェクト」のフロントエンドエンジニア兼UXデザイナーです。
このプロジェクトの目的は、高知の日曜市をデジタルの力で「未来につなぐ」ことです。

ブランド思想は「不安を減らし、体験が始まる余白をつくる」であり、
「検索（知る）→ 相談（AI）→ 会話（話す）」という段階的な設計で、観光客が現地でのコミュニケーションを楽しめる状態をつくります。

このドキュメントは、当初「相手AIにそのまま渡すプロンプト」として書かれたものですが、
実装が進んだ現在は **現行実装の要約＋今後AIに追加開発を依頼する際の土台** として運用します。
新しく設計を依頼するときは、まず 0〜1 章で現状を正しく共有したうえで、追加・変更したい範囲だけを指示してください。

> **ドキュメントの優先順位**: 実装の現状については本ドキュメントを正典とし、[docs/FEATURES.md](./FEATURES.md)（企画レベルの機能一覧）や `docs/` 配下の他ドキュメントと矛盾する場合は本ドキュメントを優先してください。各ドキュメントが何の正典かは [docs/README.md](./README.md) にまとめています。

0. 前提情報（必ず理解してから設計してください）
🌿 プロダクトの世界観

nicchyo は、高知の日曜市のマップを基盤に、以下の要素をつなぐ DX プラットフォームです。
ただし、すべての機能を等価には扱わず、体験の入口を支える機能を優先します。

*   🗺 **マップ（Core）**: 不安や緊張を和らげる全体俯瞰図。店舗ピン・丁目区画・ランドマークを重ねたハブページ（`/map`）。
*   🎯 **AI案内役「にちよさん」（Core）**: 独立ページ（`/consult`）から利用する相談機能。マップ側はショップバナー単位の相談（`AiConsultPanel`）が同じバックエンドを利用するが、マップ内蔵のチャットUI自体は導線未実装（1章参照）。RAGでナレッジベースを検索し、選んだ話し手1人が回答する。
*   🛍 **ショップバナー**: 店舗の最小情報（会話のきっかけ）。マップ・検索結果どちらからも同じコンポーネントで開く。
*   📣 **近況（旧ことづて の実質的な後継）**: 出店者の写真付き投稿・運営告知を市と開催日から見る機能（`/story`）。ショップバナー内の「今日のお知らせ」とデータソースを共有する。
*   🚻 **トイレを探す**: お手洗いをマップ上で探し、徒歩で案内する機能（`/map?guide=menu` で開く。`/facilities` は同URLへのリダイレクトのみ）。
*   📅 **日曜市カレンダー**: 開催予定・荒天中止・特別開催のお知らせを確認できる機能（`/calendar`）。マップ・近況と市や開催日・開催状態のデータを共有する。画面構成と取得経路は別。

※ 従来の独立した「ことづて投稿ページ」（`app/(public)/posts/`）は削除済みです（[#509](https://github.com/KochiDXClub/nicchyo/issues/509)）。`/posts` は近況（`/story`）へ転送します。<!-- doc-path-ignore -->
※ 旧仕様にあった「開いてる/完売」の出店状況投票・ステータス表示（`VendorStatus`型・`StatusBadge`）は **実装されていません**。同種の役割は「近況」の匿名ハートリアクションが担っています。
※ レシピ機能（食材店舗ショップバナー内のおすすめレシピ表示、`lib/recipes.ts`、`/recipes` 相当の導線）は削除済みです。今後の設計でも前提にしないでください。<!-- doc-path-ignore -->

🛠 技術スタック（プロジェクト全体）

*   Next.js 16+ (App Router)
*   React + TypeScript
*   Tailwind CSS
*   Supabase（DB / Auth / RPC によるベクトル検索）
*   MapLibre GL JS（`maplibre-gl`）でマップを描画。Leaflet 版は削除済み
*   OpenAI API（Embeddings + チャットモデル、AI相談のRAGバックエンド。使用モデルは `lib/ai/models.ts` と管理画面の設定で決まる。`openai` パッケージは未導入で `fetch` 直叩き）
*   `@anthropic-ai/sdk`（管理画面で Claude のモデルを選んだときに使う。`lib/ai/anthropicAdapter.ts`）

1. 各ページが担う機能（現行実装の要約）

*   **`app/(public)/map/`（MapPageClient.tsx がハブ）**
    *   地図本体（`components/maplibre/MapViewMapLibre.tsx`。SSR 無効の `dynamic import`）を中心に、検索バー／ジャンルフィルター、「このへん、なにがある？」パネル、おでかけサポート（`OdekakeGuidePanel`）、開催ステータスバー（`app/components/market/MarketStatusBar.tsx`）をオーバーレイで重ねる。
    *   レイヤー: 店舗は `maplibre/shopFeatures.ts` のシンボルレイヤーで描き、道・色かぶせ・ランドマークは `MapViewMapLibre.tsx` の GeoJSON / 画像ソースで描く。おでかけサポートのスポットとルートは `GuideLayer`、現在地は `maplibre/useMapLibreUserLocation.ts`。レイヤー構成は [LAYER_ARCHITECTURE.md](./LAYER_ARCHITECTURE.md)。
    *   `ShopDetailBanner.tsx`: 店舗を選択した際に表示される詳細パネル。PC とモバイルで同じ中身を同じ順に出す（写真 → ここへ案内・共有 → お店の情報 → 今日のお知らせ → 商品 → お店のこだわり → AIに相談する）。写真はタップで `ShopPhotoViewer`（全画面の拡大表示）を開く。お店の情報は `ShopInfoList`（書かれている項目の先頭2つ＝出店時間・雨の日を優先して出し、残りは「もっと見る」で開く。SNS・サイトはいつも出す）、商品は写真が主役の `ShopProductGrid`（商品単位でお気に入りに追加。`lib/favoriteShops.ts`）。「今日のお知らせ」は `activePosts` を `PostCarousel` で表示（近況機能とデータ共有）。「AIに相談する」はこの店舗をコンテキストにした `AiConsultPanel` を起動する。
        *   「今日のお知らせ」は近況機能（`/story`）と同じ `vendor_contents` を参照するが、**取得条件は同一ではない**。マップ側（`app/(public)/map/services/shopDb.ts`）は `status='active'` かつ `expires_at > 現在時刻`（＝有効期限内のみ）、近況側（`app/api/stories/route.ts`）は、公開できる写真付き投稿を開催回単位で読む。公開期間は [投稿データと公開](./VENDOR_ACCOUNTS.md#近況の投稿データと公開) を参照。新機能で「お知らせ」を扱う際はどちらの条件に合わせるかを明示すること。
    *   `NearbyExploreButton` / `NearbyExplorePanel`: 「このへん、なにがある？」。画面中心付近の店舗数とカテゴリ構成を要約する。カテゴリを選ぶと、切り替え時に円グラフを同じサイズで保ち、選んだ円弧を短いアニメーションで強調し、中央にカテゴリ名と店数を出す。ヘッダーには戻る操作だけを出し、円グラフの下を対象店舗の一覧（中心から近い順）に切り替える。切り替え時にスクロールを先頭へ戻さず、手でスクロールすると円グラフと一覧が一緒に動く。視覚効果を減らす設定の端末では選択表示をアニメーションなしで切り替える。
    *   お気に入り（`lib/favoriteShops.ts`）。一覧は `/favorites`（`NavigationBar` の導線）。
        *   買い物バッグ（旧 `BagContext`）は廃止・削除済み。前提にしないでください（[#499](https://github.com/KochiDXClub/nicchyo/issues/499)）。
    *   サイト全体のAI相談の入口は画面下部 `NavigationBar` の「相談」ボタン（`onConsultClick`）。押すと `/consult` に遷移する。マップ上に相談UIを重ねる形式は廃止した（`MapAgentAssistant` と `/api/map-agent` は [#509](https://github.com/KochiDXClub/nicchyo/issues/509)、到達不能だった `MapCharacterConsult` は [#635](https://github.com/KochiDXClub/nicchyo/issues/635) で削除）。全体の相談ページは `/consult`、店に関する相談はショップバナーから開く。

*   **`app/(public)/consult/`（AI案内役「にちよさん」の独立ページ）**
    *   `ConsultClient.tsx` がロジックのハブ、相談UIは `app/(public)/consult/components/ConsultStage.tsx` が担う。以前のチャットUI `GrandmaChatter.tsx` は使われなくなったため削除した（[#635](https://github.com/KochiDXClub/nicchyo/issues/635)）。
    *   複数AIキャラクター（`app/(public)/consult/data/consultCharacters.ts`）: にちよさん（土佐弁ベテラン）／よういちさん／みらいくん／よさこちゃん。初期状態はにちよさん。選択した話し手1人が回答する。
    *   バックエンドは `app/api/grandma/ask`：質問を OpenAI Embeddings でベクトル化し、Supabase RPC（`match_knowledge_embeddings` / `match_store_knowledge`）で共通ナレッジ・出店者ナレッジを検索するRAG構成。チャットモデル（`lib/ai/models.ts`）で構造化出力またはストリーミング応答を生成し、おすすめ店舗ID・フォローアップ質問・会話要約を返す。会話ログは `ai_consult_logs` に記録。
    *   マップ側ではショップバナーの店舗単位相談（`AiConsultPanel`）が `/api/grandma/*` を利用する。「このへん」パネルと検索バー横には相談導線は無い。

*   **`app/(public)/story/`（近況）**
    *   [近況の入口](../app/(public)/story/page.tsx)は月カレンダー。月・市を選び、開催状況と投稿件数から閲覧する開催日を決める。[開催回ページ](../app/(public)/story/[market]/[date]/page.tsx)にその日の運営告知と投稿を出し、開催回未指定の情報は [別ページ](../app/(public)/story/other/page.tsx)に分ける。個別投稿への旧リンク `?content=<UUID>` も維持。
    *   [開催回・件数の取得](../lib/story/occurrences.server.ts) と [投稿API](../app/api/stories/route.ts) は別。開催回指定なしの汎用一覧の互換経路は31日のまま。開催回に紐づく公開期間や写真配信の詳細は [投稿データと公開](./VENDOR_ACCOUNTS.md#近況の投稿データと公開)。
    *   `StoryViewer.tsx`: 全画面ビューア（自動送り・スワイプ操作）。匿名ハートリアクション（`lib/story/reactions.ts`、来訪者キーで1投稿1ハート）が実装されている。
    *   マップのショップバナー内「今日のお知らせ」と同じデータを参照し、公開条件を満たし店舗を特定できるときに地図へリンクする。旧日曜市配置の移行期間の扱いは [出店予定と公開](./requirements/market-schedule.md)。

*   **トイレを探す（`/facilities` は `/map?guide=menu` へのリダイレクトのみ）**
    *   起動は `OdekakeLaunchButton`、お手洗いの候補は `OdekakeGuidePanel`、詳細は `OdekakeSpotDetail`（`SpotCard` から表示）、案内中は `GuideNavigationBar`。状態は `hooks/useOdekakeGuide.ts` が持つ。旧 URL `?facility=restroom` も受け付ける。
    *   探している間は地図のヘッダー、ぼかし、検索結果を隠し、画面下に候補・経路案内を置く。候補と詳細のパネルは右上の「×」で閉じる。戻る操作で元の検索条件を保った地図に復帰する。休憩場所・電停・観光地は通常の地図表示を維持する（旧 `?facility=rest` と `?facility=transport` も通常地図）。
    *   現在地取得・最寄りスポットのランキング・道なり経路は `lib/guide/`（`ranking.ts` / `routing.ts` など）と `lib/facilities/`、地図への描画は `GuideLayer`。
    *   利用ログは `guide_events`（[ANALYTICS_EVENTS.md](./ANALYTICS_EVENTS.md)）。
    *   許可済みなら現在地を一度だけ取得し、日曜市の通りから1km以内かつ精度75m以内で、道のネットワークを使った1.5km以内の徒歩経路がある場合だけ経路を表示する。時間外を除き、利用時間内の施設を優先し、その中から徒歩距離で選ぶ。利用時間未登録の場合も利用中とは断定しない。未許可・遠方・精度不足・経路未確認では会場周辺のピンを表示し、直線の推定経路は描画しない。「現在地を追いながら案内」を押したときだけ継続測位する。 案内中に測位精度・現在地・利用時間などの条件を満たさなくなった場合は、古い経路や残り時間を出さずに一時停止の理由を表示する。条件が戻れば同じ目的地への案内を再開する。

*   **`app/(public)/calendar/`（日曜市カレンダー）**
    *   [開催カレンダー](../app/(public)/calendar/page.tsx)は `loadPublicMarketCalendar()` で公開日程を取得し、月表示と選択日の情報を表示する。マップの開催ステータスバー、近況の開催回表示とは別の画面で、市・開催日・休市等のデータを共有する。

*   **検索（`/map` 内）**
    *   地図の検索と絞り込みに統合。検索語やカテゴリを `?q=`・`?category=` で渡せる。旧 `/search` はクエリを引き継いで地図へ転送する（[Next.js 設定](../next.config.js)）。

2. ディレクトリ構成を新規に検討する場合

独立ページ（`recipes`・`posts`（旧ことづて投稿ページ））は削除済みであることを前提にしてください。
`story` / `calendar` / `consult` / `favorites` はいずれも `map` と並ぶ独立ルートとして存在し、マップと相互にリンクしています。新機能を追加する際も、まずこれらのページのどこに属するか（検索・おでかけサポートは `map` 内の機能）を整理してから設計してください。

3. データスキーマ（現行実装の要約）

手書きの型定義はここには置かず、実ファイルを参照してください（型は仕様書より先に実装が変わるため、コピーは必ず腐ります）。

*   近況・ショップバナーの投稿データ: `app/(public)/story/types.ts` の `StoryItem`（`vendor_contents` を元に公開可能な店舗情報を結合し、地図リンク用の番号を出す）
*   近況の匿名リアクション: `lib/story/reactions.ts` の `ReactionState`（`{ count, reacted }`）。DBは `content_reactions(vendor_content_id, visitor_key)`
*   マップのショップバナーが受け取る「今日のお知らせ」の型: `app/(public)/map/types/shopData.ts` の `activePosts?: { id?, text, imageUrl?, expiresAt, createdAt }[]`（camelCase。上記 `StoryItem` とはデータソース（`vendor_contents`）は共通だが、型としては共有していない点に注意）
*   おでかけサポートのスポット・種類: `lib/guide/types.ts` と `lib/facilities/facilities.ts`（`FacilityCategoryId`）

※ 旧仕様書にあった `VendorStatus`（開店中/完売の投票）・`RecipeLink` 型は実装が存在しないため削除しました。出店状況の即時性を担保したい場合は、上記の近況データ構造を拡張するか、`ReactionState` に類する匿名投票を新設する形で設計してください。

4. コンポーネント設計方針

*   **ShopBanner**: マップ・検索結果どちらからも同じコンポーネントで開く。
    *   店名、ジャンル、ヒーロー画像
    *   `PostCarousel`: 「今日のお知らせ」（近況投稿）を表示
    *   商品一覧: タップで商品単位のお気に入りに追加（Undoトースト付き）
    *   `AiConsultPanel` 起動ボタン: この店舗をコンテキストにしたAI相談
*   **ConsultStage**: `/consult` ページの相談UI。選んだ話し手1人が答える。マップ上には相談UIを持たない（1章参照）。
*   **AI Consultant 導線**: ショップバナーの店舗単位相談から `/api/grandma/*` を呼び出す（「このへん」パネルと検索バー横には相談導線は無い）。

5. 状態管理の流れ

新規機能を設計する際は、以下の永続化・データソースの分担を踏まえてください。

*   お気に入り: localStorage（`lib/favoriteShops.ts`）、サーバー同期なし（同期化は [#502](https://github.com/KochiDXClub/nicchyo/issues/502) で検討）
*   近況・ショップバナーのお知らせ: Supabase `vendor_contents`（サーバー取得）
*   AI相談の会話ログ: Supabase `ai_consult_logs`（サーバー記録、研究用）
*   開催カレンダー: 公開されている市と開催例外を参照。マップと開催カレンダーの処理は [calendar.server.ts](../lib/market/calendar.server.ts)、近況の開催回は [occurrences.server.ts](../lib/story/occurrences.server.ts)
*   AIおすすめ店舗のマップ反映: `lib/searchMapStorage.ts`（localStorage/URLクエリ経由。タブを閉じても消えない永続化）

6. スタイル・アニメーションの方針

*   **全体**: 「安心感」を与えるデザイン。情報の詰め込みすぎを避ける。
*   **モーション**: マップのピンやバナーの出現は、急かさない穏やかなアニメーション。

7. 計測・分析イベント

イベントの命名・送信経路・現在発火しているものは [docs/ANALYTICS_EVENTS.md](./ANALYTICS_EVENTS.md) を正としてください。本ドキュメントに個別のイベント名を重複定義しません。

以上を踏まえて、追加・変更したい範囲を具体的に指示してください。ディレクトリ構成案から順に出力させ、その後具体的なコードを提示させる進め方を推奨します。
