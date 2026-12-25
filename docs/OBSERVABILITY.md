# オブザーバビリティ（見える化）

「止まっていないか」だけでなく、「壊れかけていないか」「何が起きたか」を、秘密を出さずに確かめられるようにする。

## 見る場所

| 見たいこと | 場所 | 誰が |
|---|---|---|
| 生きているか（ok / degraded） | `GET /api/health`（公開・2値だけ） | 外形監視・誰でも |
| 何が足りないか・依存先・データの新しさ・直近の警告 | 管理画面 `/admin/status`、または `GET /api/admin/health`（admin のみ、`Cache-Control: no-store`） | 管理者 |
| 起きた出来事の履歴 | Vercel のログを `event` 名で検索 | 開発・運用 |

`/api/admin/health` の中身: 環境変数の**有無だけ**（値・長さは出さない。critical / recommended）、Supabase への接続と所要時間、店舗データ（`vendors.updated_at`）の最終更新と経過時間、このインスタンスで最近あった警告・エラー。`status` は ok / warn / fail の最悪値。

## 構造化ログ（`lib/observability/log.ts`）

`logEvent(level, "領域.出来事", { ...fields })` は JSON 1行で出す。Error は `name: message` だけ、`key/token/secret/password/authorization/cookie` を含む名前のフィールドは `[redacted]`。例外は投げない。

現在の event:

| event | 意味 |
|---|---|
| `map.shop_data_cache_bypass` / `map.shop_delta_failed` | 店舗データのキャッシュを使えず取り直した／差分が取れなかった |
| `map.shops_fetch_failed` / `map.landmarks_fetch_failed` / `map.route_fetch_failed` / `map.data_fetch_failed` | /map のデータ取得失敗（既定値で表示を続けた） |
| `audit.write_failed` | 管理操作の監査ログ記録に失敗 |
| `client.error` | 来訪者のブラウザの JS エラー。ログには kind・message・source・line・path だけ。詳細（スタック・直前の操作・環境）は `client_error_groups` に保存 |
| `security.admin_api_unauthenticated` / `security.admin_api_forbidden` | 管理 API が拒否した（未ログイン／ログイン済みだが管理者でない）。メール・IP は残さず user id とロールだけ。回数のみ数え、直近一覧には入れない。監査ログ画面の上に回数を出す（`/api/admin/security-signals`） |

直近50件の warn/error（1つの領域は15件まで。`client.*` を大量に送られても他のエラーが押し出されない）（`security.*` は回数のみ。ボットのアクセスで本物のエラーが押し出されないよう、直近一覧には入れない） と event ごとの回数は、インスタンスのメモリに持つ（サーバーレスではインスタンスごと・再起動で消える）。正本は Vercel のログ。

## 今後の候補

- ~~管理画面に status ページ~~（`/admin/status`。API と同じ `collectHealthReport()` を表示する）
- 外部のエラー収集（Sentry 等）。導入するなら `logEvent` の1箇所から送る
- 道・建物のフォールバック（`landmarksDb.ts`、`shopDb.ts`）と、管理API書き込みの失敗を `logEvent` に移す

## ブラウザのエラーの保存（`client_error_groups`）

- 「日 × 同じエラー（fingerprint）→ 件数 + 最新の見本」。1件ごとの記録は残さない。90日で、新しい種類が出たときに古い行を消す
- 見本: メッセージ（500字）・スタック先頭8行・直前の操作（最大10件。押した部品の `tag role aria-label id` とページのパスだけ。入力欄の中身・本文テキストは持たない）・ブラウザの種類／画面幅の区分／言語
- サーバーで URL のクエリ・ハッシュ、メール、9桁以上の数字を伏せる。`/claim` `/join` のパスは載せない。IP・端末IDは持たない
- 同じエラーは1インスタンスで30秒に1回だけ書き、その間の件数は貯めて次にまとめて足す（Active CPU を抑えるため。件数は目安）
- 行数の上限: 1 日 500 種類まで（超えた日は新しい種類を入れず、既存の種類の件数だけ加算）。90 日で最大 4.5 万行
- **直前の操作に入るのは画面の固定の文言（`aria-label`・`id`）。来訪者の入力（検索語など）を `aria-label` や `id` に入れる部品を作るときは、ここに残ることに注意する**（店名など公開情報は可）
- 見る場所: `/admin/status` の「ブラウザのエラー」。運営だけ（RLS は閉じ、service role だけが読み書き）
