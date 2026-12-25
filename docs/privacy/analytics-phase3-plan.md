# 旧アクセス解析テーブルの置き換え計画（#1069 Phase 3）

親 Issue: #1069（Phase 1・2 は完了）。この文書は、レビューで方針を決めるための提案です。承認後、下の「PR の分け方」に沿って実装します。

## 提案のまとめ（この内容で承認をお願いします）

各判断の推奨案は次のとおりです。異論のある項目だけ、その箇所にコメントをください。

| 判断 | 推奨 |
|---|---|
| 進め方 | 比較期間を待たず、公開前の今 Phase 3 を進める。正しさはテストで確かめる |
| A ページ単位のアクセス | 自前では持たず Google アナリティクスで見る（A1） |
| B 公開している日次の来訪者数 | 表は残し、ID なしの「タブごとに 1 日 1 回」に数え方を変え、説明文を直す（B1） |
| C 検索 | 「0 件だった検索」の日ごとの数だけを足す（語は持たない） |
| D おでかけサポート | 日ごとの集計表 `guide_daily` に置き換える（D1） |
| E 新表の管理画面 | 公開後に、必要になったものから作る（Phase 3 では作らない） |
| F 旧表の既存データ | テスト時のデータなら、移さずに捨てる（dev・本番の件数を確かめてから。下記） |
| G 近況のハート・閲覧数 | ID をやめ、端末側で「押した・見た」を覚え、サーバーは投稿ごと・日ごとの件数だけを持つ（決定済み・下記） |

B（公開している数の意味が変わる）・D（記録の形）・F（既存データを捨てる）はプロダクトの決定です。この文書のマージでは確定とせず、それぞれの PR（4・3・8）に取りかかる前に、サービスの持ち主（Yutodesuy さん）の確認を得ます。

## 前提が変わった点

当初は「本番リリース後、日曜市 2 回分の二重書き込みデータで旧表と新表の数を比べてから削除」の予定でした。しかし **nicchyo はまだ来訪者に使われていない**ため、本番に出しても比べるデータは貯まりません。

逆に、**公開前は旧表を消すいちばん安いタイミング**です。
- 守るべき実データがなく、移行もいらない
- 来訪者に使われ始める時点から、個人を特定しない集計だけの状態にできる

「まだ使われていない」は 2026-12-22 時点のチーム内の確認です。出店者への QR の配布・紐づけは 2027 年 3 月の予定です（[`docs/VENDOR_ACCOUNTS.md`](../VENDOR_ACCOUNTS.md)、[自己評価書](location-analytics-self-assessment.md) の見直し時期）。来訪者向けの正式な公開日は、この文書の時点では記録がありません。

そこで、比較期間を待たずに Phase 3 を今進め、正しさは比較ではなくテスト（合成データ）で確かめる方針を提案します。

## 旧テーブルの棚卸し（develop `f8e9c658` 時点）

| 旧テーブル | 個人に結び付く値 | 書き手 | 読み手 | 置き換え先 |
|---|---|---|---|---|
| `web_page_analytics`（行単位の閲覧記録、35 日で削除） | `visitor_key`（Cookie `nicchyo_visitor_id`、1 年） | `PageVisitTracker` → `/api/analytics/page-visit` | 管理 `/admin/analytics`、`TrafficOverview`、管理エクスポート、`/api/admin/danger` | **なし**（判断 A） |
| `web_page_daily_summaries`（日次ユニーク数） | なし（ただし `visitor_key` から作る） | page-visit・purge 関数 | `TrafficOverview` | **なし**（判断 A） |
| `web_visitor_daily_uniques`（訪問者 ID の台帳） | `visitor_key` | `track_home_visit` RPC | なし（重複除外のためだけ） | 廃止 |
| `web_visitor_stats`（日次の訪問者数） | なし | `track_home_visit`（page-visit・home-visit） | **公開** `/analysis`・`/about`・`/city` と `/api/city/export`（`web_visitors`）、出店者向け `lib/vendor/helpChatStats.server.ts`（`lib/analytics/visitorStats.server.ts` 経由） | 判断 B |
| `shop_page_views`（行単位の店閲覧、ID なし） | なし（行単位・時刻つき） | `/api/analytics/shop-view` | 管理 `/admin/analytics`、出店者 `analyticsService`、`lib/vendor/shopViewCounts.ts`、管理エクスポート | `shop_interest_hourly`（二重書き込み済み） |
| `product_search_logs`（検索語の行、90 日で削除） | なし（自由入力の語・時刻） | `/api/analytics/search-log` | 管理 `/admin/analytics`、`searchTrends.server.ts`（出店者向け）、管理エクスポート | `search_term_daily`（二重書き込み済み、判断 C） |
| `guide_events`（おでかけサポートの行） | `visitor_key`（任意） | `/api/analytics/guide-event` | 管理 `/admin/analytics`、管理エクスポート | **なし**（判断 D） |
| `location_permission_counts` | なし | **なし**（`0dd150ee` で GA4 に移った） | なし | 削除のみ |

新表（`usage_daily`・`locale_daily`・`shop_pair_weekly`・`chome_presence_10min`）には、まだ読み手がいません。Phase 3 で管理画面に出すかどうかも決める必要があります（判断 E）。

## 失われる指標と、決めてほしいこと

### 判断 A：ページ単位のアクセス（URL 別・滞在時間・ユニーク訪問者・出店者ロール別）
旧表を消すと、`TrafficOverview` の「訪問者推移」「出店者ロールの訪問者推移」「日別の平均滞在時間」「URL 別の来訪者数と滞在時間」が出せなくなります。
- **案 A1（推奨）**：自前では持たず、Google アナリティクス（既に導入済み・ポリシーに記載済み）で見る。`PageVisitTracker` と page-visit の書き込みをやめる。管理画面は GA4 への案内にする。同じ数を 2 か所で取っている重複が消える。
- 案 A2：新しい集計表（例 `page_daily(day, path_group, count)`）を作る。滞在時間とユニーク数は出せない。

### 判断 B：公開している日次の「Web 来訪者数」（`/analysis`・`/about`・`/city`）
今は Cookie の ID で「1 日に来たブラウザの数」を数えています。ID を使わずに同じ数は出せません。
- **案 B1（推奨）**：`web_visitor_stats` は残し、書き方だけ「タブごとに 1 日 1 回」（sessionStorage で重複除外、ID なし）に変える。台帳 `web_visitor_daily_uniques` は消す。数の意味が「ブラウザ数」から「来訪（タブ）数」に変わるので、`/analysis`・`/about`・`/city` の説明文を直す。公開前なので、過去の数との連続性は問題にならない。
  - B1 の数は「タブを開いた回数（同じタブの再読み込みは 1 日 1 回）」です。同じ人がタブを開き直す・別のブラウザで開くと、その分だけ多く数えます。人数としては読めません。
  - 数の意味が変わる場所（develop `13376a2f` 時点）。どれも今は「人」や「端末の数」と書いているので、PR 4 で同時に直します。

    | 場所 | 今の書き方 | 直す内容 |
    |---|---|---|
    | `/analysis` 指標の定義（`app/analysis/components/AboutData.tsx`） | 「その日に nicchyo を開いた端末の数（重複を除く）」 | 開かれた回数であること、重複を除けないことを書く |
    | `/analysis`「Web 来訪者数」の枠（`app/analysis/page.tsx`） | 直近の日曜・4 週間の合計・1 日平均の単位が「人」、注記に「nicchyo の利用者数」 | 単位を「回」にし、名前と注記を回数の意味に合わせる |
    | `/about` 10 枚目「今週の訪問者 ○人 が利用」（`content/site-copy/texts.json` の `about.achievements.3.*`、`app/about/AboutStory.tsx` が「人」を付ける） | 人数として表示 | 単位と文言を直す。サイト文言の公開版は Supabase の `site_copy_state` にあるので、`texts.json` に加えて管理画面（`/admin/site-copy`）でも直す |
    | `/city`「Webの来訪者数（直近28日）」（`app/(public)/city/CitySummary.tsx`） | 合計・平均の単位が「人」 | 単位を「回」にする |
    | `/city` の CSV（`/api/city/export` の `visitors`、`lib/city/datasets.server.ts`） | ファイル名 `web_visitors_<日付>.csv`、列 `visit_date`・`visitor_count` | 列名を `visit_count`、ファイル名を `web_visits` に変える（推奨）。受け取る高知市の担当へ、列の意味が変わることを知らせる |
    | 出店者向け AI 相談の前提（`lib/grandma/prompts/vendorHelpPrompt.ts`、`lib/vendor/helpChatStats.server.ts` 経由） | 「nicchyo の来訪者数 … 人」 | 回数として渡す |
- 案 B2：`usage_daily` の `map` の件数で代える。
- 案 B3：公開をやめる。

### 判断 C：検索
`search_term_daily` は「カタログにある語」だけを数え、それ以外は 1 行（`term` が NULL）にまとめます。消えるのは次の 3 つです。
- カタログにない自由入力の語（これは意図した仕様。自由入力は個人情報が混ざりうるため）
- **見つかった件数（`result_count`）**。「探されたのに見つからなかった」がわからなくなる
- 時刻

提案：0 件だった検索の数だけを日ごとに数える列か表を足す（語は持たない）。不要なら足さない。

### 判断 D：おでかけサポート（`guide_events`）
置き換え先がまだありません。`docs/discussion-analytics-open-data.md` は徒歩の実測を価値のあるデータとしていますが、行単位の記録は #1069 の共通ルールに反します。
- **案 D1（推奨）**：`guide_daily(day, event_type, spot_key, origin_type, count)` を作り、行と `visitor_key` は持たない。徒歩の分数は帯に丸めて持つかを決める。
- 案 D2：`visitor_key` の列だけを消し、行は残す（変更は最小。ただし共通ルールの例外になる）。

### 判断 E：新表を管理画面に出すか
`usage_daily`（機能別）と `locale_daily`（言語）の読み手を管理画面に作るか、公開後まで作らないか。
- **推奨**：Phase 3 では作らない。公開前は件数が貯まらず、画面を作っても何を見たいかが決められないため。公開後、必要になったものから作る。

### 判断 G：近況のハート（`content_reactions`）と閲覧数（`content_views`）【決定済み】
どちらも、AI 相談と**同じ** localStorage の ID（`getOrCreateConsultVisitorKey`）を 1 投稿 1 行で保存しており、相談とハート・閲覧が同じ ID で結び付きます。また、この ID の保存はポリシーに書かれていません。
- **決定**：ID を使うのをやめる。
  - 「押した」「見た」は端末の localStorage に投稿 ID の一覧として覚え、サーバーには ID を送らない
  - サーバーは `content_reaction_daily(day, vendor_content_id, count)` と `content_view_daily(day, vendor_content_id, count)` だけを持つ。ハートは押すと +1、外すと −1
  - 出店者向けの「合計」「この 1 週間」は日ごとの件数の合計で出す。出店者は自分の投稿の分だけを RPC で読む（今の RLS ポリシーに代わる）
- **引き換えになること**：
  - 同じ人の二重のハートを防ぐのは端末側とレート制限だけになる（水増ししても、近況のハートの数が増えるだけ）
  - 逆に、他人の投稿のハートを外し続けて減らすこともできる（合計は 0 より下がらない）。外す操作は回数制限を厳しくする
  - 端末のデータを消すと、もう一度押せる・もう一度数えられる
- **進め方**：G1 新表と RPC（`/migration`）→ G2 API・画面・出店者の読み手の切り替え → 旧表の削除は 8 にまとめる

### 判断 F：旧表の既存データ
dev・本番とも、旧表の中身（テスト時のデータ）は捨ててよいか。
- **推奨**：新表へは移さずに捨てる。来訪者に使われる前のデータで、残す価値がないため。
- **ただし、この前提は件数で確かめてから決めます。** 次の SQL（読み取りだけ）を dev と本番の SQL Editor で 1 回ずつ実行し、結果を PR 8 の本文に貼ります。本番の実行は、本番の DB に入れる人にお願いします。行数が想定より多い、または来訪者が使っていそうな日付が入っているときは、F を見直します。日付は UTC です。

```sql
select 'web_page_analytics' as table_name, count(*) as row_count, min(visit_date)::text as first_day, max(visit_date)::text as last_day from public.web_page_analytics
union all select 'web_page_daily_summaries', count(*), min(visit_date)::text, max(visit_date)::text from public.web_page_daily_summaries
union all select 'web_visitor_daily_uniques', count(*), min(visit_date)::text, max(visit_date)::text from public.web_visitor_daily_uniques
union all select 'web_visitor_stats', count(*), min(visit_date)::text, max(visit_date)::text from public.web_visitor_stats
union all select 'shop_page_views', count(*), min(viewed_at)::date::text, max(viewed_at)::date::text from public.shop_page_views
union all select 'product_search_logs', count(*), min(searched_at)::date::text, max(searched_at)::date::text from public.product_search_logs
union all select 'guide_events', count(*), min(created_at)::date::text, max(created_at)::date::text from public.guide_events
union all select 'location_permission_counts（件数の合計）', coalesce(sum(count), 0)::bigint, null, null from public.location_permission_counts
union all select 'content_reactions', count(*), min(created_at)::date::text, max(created_at)::date::text from public.content_reactions
union all select 'content_views', count(*), min(viewed_at)::date::text, max(viewed_at)::date::text from public.content_views
union all select 'ai_consult_logs（visitor_key あり）', count(*), min(consulted_at)::date::text, max(consulted_at)::date::text from public.ai_consult_logs where visitor_key is not null;
```

## PR の分け方と順番（案）

各 PR は 1 つの目的に絞り、変更は 10 ファイル以内を目安にします。

1. **店の閲覧の読み手を移す**：`shop_page_views` → `shop_interest_hourly`（管理・出店者・`shopViewCounts`・エクスポート）。`shop_page_views` への書き込みをやめる。マイグレーションなし。
2. **検索の読み手を移す**：`product_search_logs` → `search_term_daily`（判断 C の結果を含む）。旧表への書き込みをやめる。
3. **おでかけサポート**（判断 D）：新表と RPC（`/migration`）、書き手と読み手の切り替え。
4. **来訪者数**（判断 B）：`web_visitor_stats` の書き方を変え、台帳と `track_home_visit` の ID の部分をやめる。`/analysis`・`/about`・`/city`・CSV・出店者向け AI 相談の書き方を直す（判断 B の一覧）。
5. **ページ単位のアクセス**（判断 A）：`PageVisitTracker`・page-visit・`TrafficOverview` を整理する。
6. **Cookie `nicchyo_visitor_id` をやめる**：web-vitals のサンプリング（`lib/observability/webVitalsSampling.ts`）と `lib/analytics/sendEvent.ts` も使っているので、代わりの方法と合わせて対応する。
7. **ポリシー・FAQ・`docs/ANALYTICS_EVENTS.md` の更新**：1〜6 で変わった分をまとめて反映する。取得をやめる方向の変更なので、ポリシーの更新が後になっても「書いていない取得」は生まれない。リリース前に必ず入れる。
8. **旧テーブルの削除**（`/migration`、破壊的）：7 つの旧表と `content_reactions`・`content_views`（判断 G）、`ai_consult_logs.visitor_key` の列と、関係する RPC・`purge_expired_personal_data` の該当処理・管理画面の取得設定（`pageVisits` などで不要になったもの）を消す。`supabase/checks/` に「旧表がないこと」の確認を足す。本文に、判断 F の件数確認（dev・本番）の結果を貼る。

### 順番の制約
- **8 は 1〜6 がすべて develop に入ってから**出す。develop にマージすると dev DB にマイグレーションが自動適用されるため、まだ旧表を読むコードが残っていると dev が壊れる。
- 本番では、8 のマイグレーションと 1〜6 のコードが同じリリースに入るようにする（コードが先、または同時）。
- 8 は `docs/RELEASE.md` §4.2 の「破壊的な文」に書き、本番の適用承認（Yutodesuy さん・RK200781 さん）を 30 日以内に受ける。

## 関連する変更・対象外
- `ai_consult_logs.visitor_key`：書き込みは #1518 でやめる（列の削除は 8 にまとめる）。
- `usage_daily.area`、`shop_distance_weekly`：自己評価書 7 章のとおり見送り。
