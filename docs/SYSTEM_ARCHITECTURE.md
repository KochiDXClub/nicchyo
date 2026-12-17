# システム設計：現行実装の全体像

確認対象: `develop` の [`4adecc36`](https://github.com/KochiDXClub/nicchyo/tree/4adecc36cfa3c6d1ed32ea58784c0dc09b7174b8)。リポジトリにある実装の断面であり、本番反映・有効な機能フラグ・DBの登録状況を保証するものではない。機能の目的と優先度は [ロール別要件](./requirements/README.md)、将来案は [ROADMAP](./ROADMAP.md) を参照。

## 入口と権限

| 利用者 | 主な入口 | 境界・確認先 |
|---|---|---|
| 来訪者 | 地図・相談・近況・開催カレンダー | 地図は [公開ページ判定](../proxy.ts) に加えてページ本体でも公開状態を確認。公開データは原則 [匿名クライアント](../lib/supabase/anonClient.ts) と DB の RLS（行単位のアクセス制御）で読み取る。[来訪者向け実装](./map-spec.md) |
| 出店者 | マイ店舗、店舗情報、近況投稿、問い合わせ、メンバー管理 | ユーザーと店舗は別。店舗への所属と機能別権限を確認する。API での店舗文脈は [shopContext.server.ts](../lib/vendor/shopContext.server.ts)。ブラウザから直接読み書きする経路は DB 側の RLS・トリガーで守る。[出店者アカウント](./VENDOR_ACCOUNTS.md) |
| 運営・市役所 | 管理者、モデレーター、市役所の各画面 | [管理レイアウト](../app/(public)/admin/layout.tsx) は admin 専用。モデレーター・市役所は専用画面を使う。管理向けのページ判定と、各 API・DB のデータ認可は別の境界。[運営要件](./requirements/admin.md)・[市役所要件](./requirements/city.md) |

ログイン済みの管理者がページを開いても、来訪者に共通の地図キャッシュへ管理者向けデータを混ぜない。公開予定などサーバー特権で元データを読む例外では、公開条件を適用してから描画用データを作る。権限や公開条件の根拠は UI の表示ではなく、ガード・クエリ・[マイグレーション](../supabase/migrations/) を確認する。

## 主なデータの流れ

| 流れ | どこが決めるか |
|---|---|
| 出店位置 → 来訪者のピン | 店舗の固定公開 ID、公開区画、日付別の出店予定、現場で観測した位置は別。地図は公開済みの市・掲載許可・開催日／休市・出店予定の公開切替を考慮する。[出店予定と公開の設計](./requirements/market-schedule.md) と [公開データ取得](../app/(public)/map/services/shopCache.ts) |
| 投稿 → マップ・近況・本人履歴 | 投稿を市と開催日に結び、マップ掲載期限・近況の一般公開・本人履歴の3つを分離する。画像も新旧で配信経路が異なる。[投稿データと公開](./VENDOR_ACCOUNTS.md#近況の投稿データと公開) |
| 質問 → AI相談 | [質問API](../app/api/grandma/ask/route.ts) は検索したナレッジと会話設定を使う。店舗の相談は [店舗相談API](../app/api/grandma/shop-chat/route.ts) が担当。[相談ページの実装](./map-spec.md) |
| ブラウザ計測 → 管理画面 | 匿名の計測は対象者を抽出して保存し、管理画面で集計。実測件数と推定件数、開発時のラボ計測を区別する。[性能設計](./PERFORMANCE_OPTIMIZATION.md)・[計測イベント](./ANALYTICS_EVENTS.md) |

## 運用・変更時の確認

- Next.js App Router 上でページ、Route Handler、プロキシを実行し、Supabase に認証・DB・画像を保存する。依存関係と開発コマンドは [package.json](../package.json)、環境変数名は [.env.example](../.env.example) が正。
- 定期処理は [vercel.json](../vercel.json) に登録した埋め込み更新と店舗翻訳。入口で定期ジョブ用の認証を確認し、DBに実行状態を記録する。状態確認は [運用監視](./OBSERVABILITY.md)。
- [通常のCI](../.github/workflows/ci.yml) と [DB変更のCI](../.github/workflows/migrations-check.yml) は別。DB変更では、ローカルDBへの全適用と対象SQLテストの実行を確かめる。GitHubで通ったことは、本番への適用や実データでの動作確認とは別。[リリース手順](./RELEASE.md)
- 設計書を更新するときは、ページ・API・DB・対応テストを照合し、将来案と実装済みを分ける。型や定数の一覧を複製せず、変更元のファイルをリンクする。
