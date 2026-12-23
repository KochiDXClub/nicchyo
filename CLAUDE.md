# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
全 AI コーディングエージェント共通のガイドラインは `AGENTS.md` を参照してください。

## Project Overview

**nicchyo（ニッチョ）** は、高知・日曜市（毎週日曜開催の大規模路上市場）を初来訪者に案内するデジタルマッププラットフォームです。インタラクティブ地図・AI案内・店舗検索が中心機能です。

## Commands

```bash
npm run dev        # 開発サーバー起動（ポート3000、使用中なら自動選択）
npm run build      # 本番ビルド（型チェックも実行）
npm run lint       # ESLint
npm test           # Vitestテスト実行（--passWithNoTests付き）
npx vitest run lib/favoriteShops.test.ts  # 単一テストファイルの実行
```

PRを出す前は必ず `npm run build` でビルドが通ることを確認する。

**コードの健康診断でビフォーアフターを確認する**（詳細は `docs/CODE_HEALTH.md`）：
- 実装を始める前に `npm run code-health` を実行し、触る場所に既存の共通部品・重複・ルール違反がないかを `.code-health/report.html` で確かめる
- PR を出す前に `npm run code-health:diff` を実行する。⚠️（悪化）が出たら「悪化した箇所」を直す。出力された `.code-health/diff.md` は PR 本文の「共通基盤チェック」欄に貼る（悪化があると CI が失敗する。直さない場合は、その欄の「悪化を残す理由・今後の対応」に理由を書き、PR に `code-health-ok` ラベルを付ける）

**PRは小さく出す**：チーム開発のためレビューしやすさを優先する。1PRは1つの目的（機能追加・バグ修正・リファクタを混在させない）。目安は変更ファイル10件以内。大きな作業は事前にサブタスクに分割してからPRを作成する。

**本番リリース（`develop` → `main`）の方針は `docs/RELEASE.md`** を参照する。日常のPRは `develop` へ出す。`main` への直接マージはリリース作業と hotfix のみ。

来訪者から見て何かが変わるPRを出すときは、`docs/changelog-unreleased/<PR番号またはブランチ名>.md` を作成し、来訪者視点の一言を1行記述する（例: `- 日曜市カレンダーに出店予定と旬を表示するようにした (#444)`）。PRごとに個別ファイルを作成することでPR間のコンフリクトを完全に防ぐ。依存更新・テスト追加・リファクタ・ドキュメントのみの変更は作成しない。この記録がリリース時に集約され（`npm run changelog:pack`）、リリースノート（`app/about/versions.ts`）の元になる。

## 技術的負債解消時の必須確認事項

技術的負債（リファクタ・コード整理・分割・移動）を行った場合、**機能的な欠陥を生んでいないか必ず確認する**こと。ビルドやlintが通っても、UIや動作が壊れている場合がある。

### 確認チェックリスト

1. **抽出・移動したコンポーネント・関数は元の実装と完全に一致しているか**
   - JSXの構造・CSSクラス・条件分岐・イベントハンドラをすべて比較する
   - 「似ている」ではなく「完全に同じ」であることを確認する

2. **削除・移動したコードが参照していた変数・型・インポートはすべて新しい場所に持ち込まれているか**
   - 元ファイルで暗黙的に参照していたスコープ外の変数に注意する

3. **props・インターフェースの変更がないか**
   - 不要なpropを削除した場合、呼び出し側で渡していた値が無視されるだけで壊れないか確認する
   - 追加が必要なpropを見落としていないか確認する

4. **ビルド・lint通過後も目視確認を行う**
   - `npm run build` と `npm run lint` はあくまで型とスタイルの確認。UIの見た目や動作の正しさは保証しない
   - 変更したコンポーネントが実際に表示される画面を開発サーバーで確認する（可能な場合）

## Tech Stack

- **Frontend**: Next.js 16 (App Router), React 18, TypeScript 5.9
- **Styling**: Tailwind CSS（カスタムパレット: `nicchyo-base/primary/accent/ink/soft-green`）
- **DB**: Supabase
- **Map**: MapLibre GL JS（`maplibre-gl`）
- **AI**: OpenAI API（RAG構成、`app/api/grandma/`）
- **Auth**: Supabase Auth（`lib/auth/AuthContext.tsx`）

## Required Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY=
# 互換用: NEXT_PUBLIC_SUPABASE_ANON_KEY=
OPENAI_API_KEY=
SUPABASE_SERVICE_ROLE_KEY=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
CRON_SECRET=
```

任意の変数を含む全体は `.env.example` を参照する。本番で必須の一覧（管理画面・cron・レート制限）は `docs/RELEASE.md` §4.3 を参照する。

## Architecture

### ルーティング構造

```
app/
├── (public)/          # 一般ユーザー向けページ
│   ├── map/           # メイン地図ページ（主機能）
│   ├── search/        # 店舗検索
│   ├── consult/       # AI「にちよさん」チャット
│   ├── shops/[code]/  # 店舗詳細（店舗ID 1000以上。旧番号 001〜999 は固定URLへ転送）
│   ├── my-shop/       # 出店者向けページ
│   └── ...
├── private/           # 要認証ページ
├── admin/             # 管理者ページ
└── api/               # API Routes
    ├── shops/         # 店舗データ取得・編集
    ├── grandma/       # AI「にちよさん」バックエンド
    ├── analytics/     # アクセス解析
    └── vendor/        # 出店者向けAPI
```

### グローバルContext（`app/layout.tsx` で提供）

| Context | ファイル | 役割 |
|---------|---------|------|
| `AuthProvider` | `lib/auth/AuthContext.tsx` | Supabase認証状態管理 |
| `MenuProvider` | `lib/ui/MenuContext.tsx` | ナビゲーションメニュー開閉 |
| `MapLoadingProvider` | `app/components/MapLoadingProvider` | マップ初期ローディング状態 |

### マップページ構造 (`app/(public)/map/`)

マップは最も複雑なページ。レイヤー構造：

```
Layer 4: UI（ボタン・バナー・ズームコントロール）
Layer 3: 店舗層（maplibre/shopFeatures.ts のシンボルレイヤー + markerHtmlGenerator）
Layer 2: 道層（nicchyo-road-* レイヤー）
Layer 1: 背景層（色かぶせ nicchyo-tint）
Layer 0: MapLibreベースマップ
```

- **座標の基準**: `config/roadConfig.ts` がすべての基準（高知城前〜追手筋東端）
- **店舗表示の段階**: ズームに応じて屋台の見せ方（`dot` / `stall` / `photo` / `nameplate`）を切り替える（`docs/LAYER_ARCHITECTURE.md`・`docs/MAP_MARKER_DESIGN.md`）。店舗を間引く処理は無い
- **データ取得**: `page.tsx` + `services/shopCache.ts` でサーバーサイド取得 → `MapPageClient.tsx` に渡す
- **店舗DBアクセス**: `services/shopDb.ts`, `services/shopDataService.ts`

### 店舗コード体系

場所の番号は1〜999（`MAX_SHOP_ID`）で、旧番号として扱う。共有リンク・QR・案内には店舗ID（1000以上の整数）だけを使い、`lib/shops/route.ts` の `formatShopIdToCode` で文字列にする（旧番号は `null`）。旧 URL（`/shops/001`）の受け付けは `normalizeShopCodeToId` と、店舗ページでの固定URLへの転送で行う。

`next.config.js` に `/shops001` → `/shops/001` のリライトルールあり。

### テスト

Vitest + jsdom + React Testing Library。テストファイルは対象ファイルと同階層か `__tests__/` に置く（例: `lib/favoriteShops.test.ts`）。カバレッジ対象は `lib/**` と `components/**`。

### Tailwindカラーパレット

```
nicchyo-base:       #FFFAF0  （背景・クリーム色）
nicchyo-primary:    #7ED957  （メイン緑）
nicchyo-accent:     #FFDE59  （アクセント黄）
nicchyo-ink:        #3A3A3A  （テキスト）
nicchyo-soft-green: #A0D7A7  （淡い緑）
```

## Coding Conventions

- **共通化できるところは共通化する**：同じロジック・同じUIパターンが複数箇所に現れたら、都度その場で個別実装せず、既存の共通化スポット（`lib/` 配下のユーティリティ・`components/ui/` 等）へ寄せられないか検討する。片方を直すときにもう片方の直し忘れが起きる「意味のある重複」（認可チェック・監査ログ・日付処理・APIレスポンス整形など）を優先的に共通化すること。逆に、見た目や行数がたまたま似ているだけで将来別々に変化しうるもの（3行程度の小さな処理、意図的に似せているだけのUIなど）まで無理に共通化しない
- ルート名: kebab-case、コンポーネント: PascalCase、変数/関数: camelCase
- クライアントコンポーネントには `"use client"` を明示
- ページ固有のコンポーネントはそのページディレクトリ内の `components/` に置く
- **UIを書く前に `docs/DESIGN_SYSTEM.md` を読む**：色・角丸・影・余白・ボタン・ページの外枠はすべてトークンと共通部品にある。生の hex、`slate-*`/`gray-*` の新規追加、`rounded-2xl` などの直書きはしない
- 共通UIコンポーネントは `components/ui/`（`@/components/ui` のバレルから読む）。同じものを2回目に書こうとしたら、ページ内に作らずここへ足す
- 管理画面コンポーネントは `components/admin/`。**管理画面のUIを書く前に `docs/ADMIN_UI.md` を読む**（外枠は `AdminPage`、ボタン・入力欄・お知らせ・一覧は Admin 部品。横幅は4種類だけ）
- ユーティリティ関数は `lib/utils/cn.ts`（`clsx` + `tailwind-merge` のラッパー）
- **サイト文言**（`content/site-copy/*.json`）はコードの初期値。公開版は管理画面（`/admin/site-copy`）で編集し Supabase の `site_copy_state` に保存する（公開版の読み込みは `getPublishedSiteCopy()`、画面では `siteText(key)` / `useSiteText`）。運用は `docs/SITE_COPY.md`

## 重要な制約

- `reactStrictMode: false` は意図的（旧 Leaflet 地図の名残。Leaflet 版は撤去済み。変更するなら地図の動作を確認する）
- Supabase Storageの画像URLは `*.supabase.co` ドメイン（`next.config.js` の `remotePatterns` に設定済み）
- **入力データファイルをリポジトリに載せない**：CSV などの投入・インポート用データ（店舗リスト、出店者・アカウントの一覧、パスワードを含むファイル、個人情報を含むデータ）はコミットしない。代わりに、一時的なマイグレーションまたは one-off スクリプトでデータベースへ直接投入し、投入後にそのファイルを削除する。リポジトリに残してよいのは、コードが必要とする小さく個人情報を含まない参照データだけ。コミットしたものは git 履歴に残り消せないため、個人情報がないことを確認してからコミットする
  - 例外: ローカル専用の架空デモ seed（`supabase/seed.sql`、開発用 DB から書き出した架空の出店者・店舗データ）は、`supabase db reset` でローカルにだけ読み込まれる前提で、個人情報がないことを確認したうえでコミットしてよい。実在の人物・連絡先は含めない。

## AI チーム（役割別エージェント）の積極活用

`.claude/agents/` に、専門家としての役割エージェントがある（エンジニア・コードレビュー・セキュリティ・パフォーマンス・UI/UX・QA・PM・法務・リスク・マーケ・ファイナンスなど）。**運用の詳細は `docs/AI_TEAM.md`**。

- 中規模以上の作業（複数ファイル・新機能・DB/権限/公開仕様の変更など）では、メインの Claude が**統括（オーケストラ）**として振る舞い、`docs/AI_TEAM.md` の規模判定に従って役割を呼ぶ。実装後は関係するレビュー役を**並列**で呼ぶ。
- 小さな変更（数行・軽微な文言や見た目）では、役割を呼ばない。呼びすぎない（各役割は別の文脈で動くため、時間とトークンを使う）。
- レビュー・助言系の役割は読み取り専用。変更は実装担当（または統括）が行う。専門家には、目的・制約・決定済みの事項を**ブリーフ**として渡す。
- 専門外の論点は、専門家の「相談したい相手」を統括が拾い、`description` を `相談(依頼元→相談先): 一言` にして相談先を呼ぶ（サブエージェントどうしは直接呼べない）。
- 人の承認なしに、本番のデータベース・環境変数・デプロイを変えない。法務・財務の助言は一般的な情報で、最終判断は専門家に確認する。
- 既存のスキルとの関係: PR前は `/ship`、DB変更は `/migration`、新API・テーブルは `security-reviewer`、は従来どおり。役割エージェントはそれを置き換えず、補う。

## スキルの積極活用（重要）

`.claude/commands/` にプロジェクト固有のスキルが定義されている。
**ユーザーが明示的に `/スキル名` と書かなくても**、タスクの意図がスキルの目的に合致する場合は自動的に起動すること。

### 起動トリガー一覧

| ユーザーの意図・キーワード | 起動するスキル |
|---|---|
| 「PRを出す」「PRを作る」「PRを提出」「マージしたい」 | `/ship` |
| 「デプロイ確認」「デプロイ状況」「本番に反映された？」 | `/deploy-check` |
| テーブル追加・カラム追加・DB変更・マイグレーション | `/migration <説明>` |
| 「ビルド確認」「型チェック」「lint確認」「エラー確認」 | `/check` |
| 「テストして」「テストを実行」 | `/test` |
| セキュリティ確認・RLSチェック・API認可レビュー | `security-reviewer` エージェント |
| 「マップを確認」「マップ周辺のコード」 | `/map` |

### 判断手順

1. ユーザーのメッセージから「やろうとしていること」を特定する
2. 上の表と照合してスキルが使えるか判断する
3. 合致するスキルがあれば、他のことをする前にそのスキルを起動する
4. スキルの中に含まれる確認ステップはスキップしない

### 特に重要な自動起動

- コードを書き終えてPRを作ろうとしているなら、必ず `/ship` を先に通す
- `supabase/migrations/` にSQLを書くときは `/migration` を使う
- 新しいAPIルートやSupabaseテーブルを追加したら `security-reviewer` エージェントを呼ぶ
