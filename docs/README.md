# docs の索引

`docs/` のドキュメントが、それぞれ何の正典か（どれを正とするか）と、読む順番をまとめる。

## 書き方の約束

- **同じことを2つのドキュメントに書かない。** 正典に書き、ほかのドキュメントからはリンクする
- **記述が食い違ったら、下の表の「正典」を正とする。** 気づいたら、正典でない方を直すかリンクに置き換える
- 実装の細部（型の中身・関数の引数・定数の値）は書き写さず、実ファイルへの参照にする。ファイルパスは CI（`npm run docs:check-paths`、#511）で実在を確かめる
- 新しいドキュメントを足したら、この表に1行足す

## はじめて読む人へ

1. [CONCEPT.md](./CONCEPT.md) — なぜ作るか
2. [FEATURES.md](./FEATURES.md) — 何を作るか
3. [requirements/](./requirements/README.md) — 誰に何を提供するか、何を外してはいけないか
4. [LOCAL_SETUP.md](./LOCAL_SETUP.md) — 手元で動かす
5. [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — 画面を書く前に

開発の進め方（コマンド・PR の出し方・ブランチ）は、リポジトリ直下の `CLAUDE.md` と `AGENTS.md` を見る。

## 正典の一覧

### 企画・要件

| ドキュメント | これの正典 | 扱わないこと |
|---|---|---|
| [CONCEPT.md](./CONCEPT.md) | 提供価値・コンセプト（なぜ作るか） | 機能の一覧・実装 |
| [FEATURES.md](./FEATURES.md) | 機能の位置づけ（主機能・副機能、何を・なぜ） | どう実装されているか（→ map-spec.md） |
| [requirements/](./requirements/README.md) | ロール別の機能要件と重要度（S/A/B/C） | 機能の思想（→ FEATURES.md） |
| [ROADMAP.md](./ROADMAP.md) | 今後の展望 | いまの実装 |
| [PROJECT_INFO.md](./PROJECT_INFO.md) | 体制・歩み・貢献 | |

### 実装（いまのコードがどうなっているか）

現行仕様・データ経路はコードを根拠にする。リリース済みかは別に確認し、本番の設定値や投入データをソースから推定しない。

| ドキュメント | これの正典 |
|---|---|
| [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) | ロール、実行環境、データの流れ、権限境界、検証・リリースを横断する入口 |
| [map-spec.md](./map-spec.md) | 来訪者向けの画面（マップ・相談・近況・おでかけサポート・カレンダー）の実装の要約。FEATURES.md と食い違ったらこちらが正 |
| [LAYER_ARCHITECTURE.md](./LAYER_ARCHITECTURE.md) | マップの重なり順（レイヤー）と座標の基準 |
| [MAP_MARKER_DESIGN.md](./MAP_MARKER_DESIGN.md) | 店舗マーカーを拡大倍率ごとにどう見せるか（見せ方の方針） |
| [PERFORMANCE_OPTIMIZATION.md](./PERFORMANCE_OPTIMIZATION.md) | マップの性能の方針 |
| [MOBILE_VIEWPORT_OPTIMIZATION.md](./MOBILE_VIEWPORT_OPTIMIZATION.md) | スマホの表示領域（アドレスバー・切り欠き）への対応 |
| [IMAGE_OPTIMIZATION_GUIDE.md](./IMAGE_OPTIMIZATION_GUIDE.md) | 画像の種類ごとの軽くし方 |
| [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | 色・角丸・影・余白・共通部品（いま実際にそうなっているもの） |
| [CATEGORIES.md](./CATEGORIES.md) | 店舗カテゴリ |
| [VENDOR_ACCOUNTS.md](./VENDOR_ACCOUNTS.md) | 出店者アカウント（店舗とメンバー）の仕組み |
| [ANALYTICS_EVENTS.md](./ANALYTICS_EVENTS.md) | アクセス解析のイベントと守る約束 |
| [I18N.md](./I18N.md) | 多言語対応のいまの動き |
| [SITE_COPY.md](./SITE_COPY.md) | サイト文言の管理（管理画面での編集・公開） |
| [security/](./security/) | セキュリティのレビュー記録と、書き込みの守り方 |
| [privacy/](./privacy/) | 個人に関わるデータの扱いの自己評価（位置情報を使う集計など）と、旧アクセス解析テーブルの置き換え計画 |

CLAUDE.md の「マップページ構造」は要約で、詳しくは LAYER_ARCHITECTURE.md を正とする。

### 運用・開発の進め方

| ドキュメント | これの正典 |
|---|---|
| [RELEASE.md](./RELEASE.md) | 本番リリース（`develop` → `main`）とマイグレーションの適用 |
| [CODE_HEALTH.md](./CODE_HEALTH.md) | コードの健康診断（共通化・コピペ・デザインのルールの計測） |
| [ISSUE_TRIAGE.md](./ISSUE_TRIAGE.md) | Issue の整理ルール |
| [AI_TEAM.md](./AI_TEAM.md) | 役割別エージェントの使い方 |
| [LOCAL_SETUP.md](./LOCAL_SETUP.md) | ローカル開発環境 |
| [CHANGELOG-unreleased.md](./CHANGELOG-unreleased.md)・[changelog-unreleased/](./changelog-unreleased/) | 未リリースの変更の記録 |

### 過去の記録（いまの実装とは違う）

調べものの手がかりとして残しているもの。**いまの実装の根拠にしない。**

| ドキュメント | 中身 | いまの正典 |
|---|---|---|
| [ARCHITECTURE_SHOP_MARKERS.md](./ARCHITECTURE_SHOP_MARKERS.md) | Leaflet 版の店舗マーカーの構成。Leaflet 版は撤去済み | LAYER_ARCHITECTURE.md・MAP_MARKER_DESIGN.md |
| [LEAFLET_TO_MAPLIBRE_MIGRATION.md](./LEAFLET_TO_MAPLIBRE_MIGRATION.md) | MapLibre への移行計画（2026-10 時点の調査） | LAYER_ARCHITECTURE.md |
| [MODEL_COMPARISON_2026-07.md](./MODEL_COMPARISON_2026-07.md) | AI 相談のモデル比較の検証記録 | |
| [location-model-audit.md](./location-model-audit.md) | 出店位置データの列の調査 | |
| [discussion-*.md](./) | 機能の提案と議論（冒頭にステータスあり） | 実装済みのものは map-spec.md・requirements/ |
| [event-spec.md](./event-spec.md) | イベント機能の方針メモ | |
