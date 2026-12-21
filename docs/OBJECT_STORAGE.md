# 画像・ファイルの保存先（Cloudflare R2）

画像は Supabase Storage から Cloudflare R2 へ段階的に移している。この文書は R2 側の構成と、コードの決まりをまとめる。

## バケット

「誰が見られるか」と「いつ消すか」でバケットを分ける。店舗・利用者・用途の区別はキーの先頭で行う。店舗ごとのバケットは作らない。

| 本番 | 開発（Preview・Development・ローカル） | 公開 | 入れるもの |
|---|---|---|---|
| `public-media` | `public-media-dev` | 公開（カスタムドメインのみ） | 店舗写真・商品写真・アイコン・イベント画像 |
| `private-media` | `private-media-dev` | 非公開 | 問い合わせ画像・近況アーカイブ写真 |
| `imports` | `imports-dev` | 非公開 | CSV など投入用データ（7日で自動削除） |

バケットを増やすのは、公開範囲・自動削除のルール・書き込む人・配信ドメインのどれかが違うものが出てきたときだけにする。それ以外はキーの先頭を足す。

## キー

キーは `lib/objectStorage/keys.ts` だけで組み立てる（ID・版・拡張子をここで検査する）。

```
public-media
  shops/{vendorId}/store/{main|thumb}-{版}.{ext}
  shops/{vendorId}/products/{productId}-{版}.{ext}
  avatars/{userId}/{版}.{ext}
  events/{年}/{uuid}.{ext}
private-media
  inquiries/{vendorId}/{uuid}.{ext}
  stories/{vendorId}/{postId}
  pending/{uuid}            ← 1日で自動削除
```

- 公開側は **同じキーへ上書きしない**。中身が変わったら新しい版のキーで保存し、DB の URL を更新してから古いキーを消す。キーが変わらない限り中身も変わらないので、`Cache-Control: public, max-age=31536000, immutable` で配信する（`?v=` は付けない）。
- 非公開側にはドメインを付けない。読み出しはサーバー経由（例: `/api/stories/media/[id]`）で、レスポンスは `private, no-store`。

## 読み書き

- サーバーからだけ書く（`lib/objectStorage/r2.server.ts` の `getR2()`）。R2 には RLS がないので、API ルートで権限を確かめてから保存する。
- 環境変数（`.env.example` の `R2_*`）がそろっていないと `getR2()` は `null` を返す。そのときは Supabase Storage のまま動かす。

## 移行の状況

`getR2()` が使えるとき（`R2_*` がすべてそろったとき）、次の保存先が R2 になる。まだのものは Supabase Storage のまま。

| 画像 | 保存の入口 | R2 |
|---|---|---|
| 店舗写真（運営の代理アップロード・全周写真のサムネイル差し替え） | `app/api/admin/shops/[id]/image` | 対応済み |
| 商品写真・イベント画像（運営） | `app/api/admin/...` | 未 |
| 店舗・商品写真（出店者）・アイコン | ブラウザから Supabase へ直接 | 未（API 経由に変える） |
| 問い合わせ画像・近況写真 | ブラウザから Supabase へ直接 | 未 |

**`R2_PUBLIC_BASE_URL` は、出店者の店舗写真の操作（差し替え・削除・サムネイルの切り直し）が R2 に対応するまで設定しない。** それまでは、運営が R2 に置いた写真を出店者が削除しても R2 のファイルが残り、切り直しもできない（切り直しのボタンは Supabase の写真のときだけ出す）。

読み出し側は、店舗写真の URL として Supabase と R2 の両方を受け付ける（`lib/admin/shopEdit.ts` の `isVendorImageUrl`、`lib/shopImages.ts` のサムネイルの導出、`next.config.js` の `remotePatterns`）。

## バケットの設定（2026-12-21 時点）

| バケット | r2.dev | カスタムドメイン | CORS | ライフサイクル |
|---|---|---|---|---|
| public-media(-dev) | 無効 | 未設定（nicchyo.jp の DNS を Cloudflare に移したあと `media.nicchyo.jp` / `media-dev.nicchyo.jp`） | GET・HEAD を全オリジンに許可（再投稿で写真を fetch するため） | 未完了マルチパートを1日で破棄 |
| private-media(-dev) | 無効 | 付けない | なし | 同上 + `pending/` を1日で削除 |
| imports(-dev) | 無効 | 付けない | なし | 同上 + 全体を7日で削除 |

## API トークン

| 用途 | 権限 | 対象 | 置き場所 |
|---|---|---|---|
| アプリ（本番） | Object Read & Write | public-media, private-media | Vercel Production |
| アプリ（開発） | Object Read & Write | public-media-dev, private-media-dev | Vercel Preview / Development、`.env.local` |
| 投入スクリプト | Object Read & Write | imports, imports-dev | 管理者の手元のみ |

アプリにはバケットの作成・設定変更ができるトークンを渡さない。

## ローカルでの確認

R2 と同じ S3 互換 API のテスト用サーバー（例: `pip install "moto[server]"` → `moto_server -p 9000`）を立て、`R2_ENDPOINT=http://127.0.0.1:9000` と任意のキーで動かせる。
