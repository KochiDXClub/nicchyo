# コントリビューションガイド

nicchyo-platform への参加ありがとうございます。このガイドに沿って開発を進めてください。

---

## 環境構築

### 1. リポジトリのクローン

```bash
git clone https://github.com/Yutodesuy/nicchyo-platform.git
cd nicchyo-platform
```

### 2. Node.js のバージョン確認

`.nvmrc` に記載のバージョンを使用してください。

```bash
nvm use  # または node -v で 24.x であることを確認
```

### 3. 依存パッケージのインストール

```bash
npm install
```

Husky（コミット前チェック）も自動でセットアップされます。

### 4. 環境変数の設定

```bash
cp .env.example .env.local
```

`.env.local` を開き、各変数を設定してください（管理者に値を確認）。

### 5. Supabase のローカル起動

```bash
npx supabase start
```

起動後に表示される `API URL` と `anon key` を `.env.local` に設定してください。

### 6. デモデータをローカルに入れる

既定では、リポジトリに含まれる架空のデモデータ（`supabase/seed.sql`）を使います。マイグレーションとデモデータは次で入ります。

```bash
npx supabase db reset
```

本番データを手元に取り込む `npm run db:seed` は個人情報を含むため、Yuto の承認を得てから使ってください。手順は [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) を参照してください。

### 7. 開発サーバーの起動

```bash
npm run dev
```

---

## ブランチ運用ルール

| ブランチ | 用途 |
|----------|------|
| `main` | 本番リリース済みコード |
| `develop` | 開発の集約ブランチ（PRのマージ先） |
| `feature/*` | 新機能開発 |
| `fix/*` | バグ修正 |
| `chore/*` | ライブラリ更新・設定変更など |

### ブランチ命名規則

```
feature/機能名         # 例: feature/nearby-filter
fix/バグの内容         # 例: fix/map-marker-overlap
chore/作業内容         # 例: chore/update-dependencies
```

---

## 開発フロー

```
1. develop から作業ブランチを切る
   git switch develop && git pull origin develop
   git switch -c feature/your-feature

2. 実装する

3. 下の「変更別の検証」で該当する検査を選び、結果を記録する

4. コミットする（pre-commit でlint + 型チェックが自動実行）
   git add <files>
   git commit -m "機能名を追加"

5. develop に向けて PR を出す
```

---

## コミットメッセージ規則

- **日本語**で書く
- 何をしたか（動詞＋目的語）を明確に

```
# 良い例
近況の一覧ページを追加
マップのズーム時のマーカー重なりを修正
依存パッケージを最新版に更新

# 避ける例
fix bug
update
WIP
```

---

## PR のルール

- **必ず `develop` ブランチに向ける**（`main` に直接出さない）
- PR テンプレートの項目をすべて記入する
- [変更別の検証](#変更別の検証)に沿って、PR の「動作確認」に結果を記入する
- レビュアーを最低1名アサインする
- スクリーンショットがあると助かります（UI変更の場合）

### 変更別の検証

コード変更では [PR 作成前の共通手順](AGENTS.md) に従い、`npm run lint`、`npm test`、`npm run build`、`npm run code-health:diff` を実行します。先に `git fetch origin develop` で比較先を更新してください。健康診断の `.code-health/diff.md` は PR の「共通基盤チェック」にそのまま貼ります。

追加の確認は影響する行だけを選びます。複数にまたがる場合は各行を確認し、全件テストや CI で確認済みの検査はその結果を使えます。

| 変更した箇所 | 確認すること | 既存の検査・実行例 |
|---|---|---|
| 設計・共有コード | 共有処理を使う側のテストと、`lib/` から `app/` への新しい静的な実行時依存 | `node scripts/architecture/check.mjs origin/develop`。公開地図の店舗取得なら `npx vitest run shopDb.queryBudget.test.ts` で問い合わせ回数も確認 |
| DB・マイグレーション | 空の隔離 DB への全適用と、変更した制約の正常系・拒否時のデータ保持 | [Migrations Check](.github/workflows/migrations-check.yml) の適用結果と対象 SQL を確認。例は [店舗翻訳の一意性](supabase/tests/shop_translation_unique.sql)。SQL は明示されたものだけが実行されます |
| 主要な利用者操作 | 変更した操作を入口から利用者に見える結果まで確認 | 公開地図の検索から店舗詳細までなら `npx playwright test --config playwright.shop.config.ts`（Chromium が必要。既存ブラウザの実行パスは `CHROMIUM_PATH` で指定可）。他の操作は対応するテストか手動の手順と結果を記録 |
| バックグラウンド処理 | 対象処理の成功時と失敗時をモックで確認。再実行がある場合は重複更新も確認 | 翻訳同期の例は `npx vitest run lib/i18n/shopTranslation.server.test.ts`。定期処理の認証を変える場合は `npx vitest run lib/security/cronAuth.test.ts` |
| 文書・テンプレートのみ | リンク先、コマンドの定義、記入例を確認 | `npm run docs:check-paths` は `docs/` 内の一部のパスが対象。ルート文書や PR テンプレートのリンクは別途たどります |

[通常の CI](.github/workflows/ci.yml) は公開地図の E2E も実行します。DB 検査は `supabase/migrations/`、`supabase/checks/`、`supabase/tests/` 配下または検査ワークフロー自体の変更で起動します。対象外の DB 構築や E2E を毎回ローカルで実行する必要はありません。

[PR テンプレート](.github/pull_request_template.md) の「動作確認」に、該当する変更と検査名・結果を書きます。未実施なら理由と残る確認を記入し、CI 待ちは結果が出たら更新します。例は「主要な利用者操作 — Public map shop search (Chromium) 成功。検索から店舗詳細まで確認」です。

---

## コーディング規約

- **ルート（URL）**: `kebab-case`
- **Reactコンポーネント**: `PascalCase`
- **変数・関数**: `camelCase`
- クライアントコンポーネントは先頭に `"use client"` を明示する
- ページ固有のコンポーネントはそのページの `components/` 内に置く
- 共通UIは `components/ui/`。`@/components/ui` のバレルから読む
- **UIを書く前に `docs/DESIGN_SYSTEM.md` を読む**（トークンと共通部品の使い分け）

### Tailwind カラーパレット

独自パレットを使用してください（ハードコードのカラーコードは使わない）。

| トークン | 色 | 用途 |
|----------|----|------|
| `nicchyo-base` | `#FFFAF0` | 背景・クリーム |
| `nicchyo-primary` | `#7ED957` | メイン緑 |
| `nicchyo-accent` | `#FFDE59` | アクセント黄 |
| `nicchyo-ink` | `#3A3A3A` | テキスト |
| `nicchyo-soft-green` | `#A0D7A7` | 淡い緑 |

---

## コマンド一覧

```bash
npm run dev          # 開発サーバー起動
npm run build        # 本番ビルド（型チェック込み）
npm run lint         # ESLint
npm test             # Vitest テスト実行
npx tsc --noEmit     # 型チェックのみ
npx supabase start   # Supabase ローカル起動
npm run db:seed      # 本番データをローカルDBに流し込む
```

---

## テスト

- テストファイルは対象ファイルと同じディレクトリ、または `__tests__/` に置く
- ファイル名は `*.test.ts` / `*.test.tsx`
- テストフレームワーク: Vitest + React Testing Library

```bash
npm test                                    # Vitest 全件（SQL・Playwright は別途実行）
npx vitest run lib/favoriteShops.test.ts   # 単一ファイル実行
```

---

## 困ったときは

- GitHub Issues でバグ報告・機能要望を受け付けています
- テンプレートを使って報告してください
- ラベル・優先度・担当者の付け方は [docs/ISSUE_TRIAGE.md](docs/ISSUE_TRIAGE.md) を参照してください
