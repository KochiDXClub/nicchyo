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
  inquiries/{vendorId}/{uuid}.webp
  stories/{vendorId}/{postId}
  pending/{uuid}            ← 1日で自動削除
```

- 公開側は **同じキーへ上書きしない**。中身が変わったら新しい版のキーで保存し、DB の URL を更新してから古いキーを消す。キーが変わらない限り中身も変わらないので、`Cache-Control: public, max-age=31536000, immutable` で配信する（`?v=` は付けない）。
- 非公開側にはドメインを付けない。読み出しはサーバー経由（例: `/api/stories/media/[id]`）で、レスポンスは `private, no-store`。問い合わせ画像は、閲覧を認めた API が5分間の署名 URL（`R2Storage.presignGet`、R2 のエンドポイントを指す）を返す（Supabase の署名 URL と同じ使い方）。

## 読み書き

- サーバーからだけ書く（`lib/objectStorage/r2.server.ts` の `getR2()`）。R2 には RLS がないので、API ルートで権限を確かめてから保存する。
- 環境変数（`.env.example` の `R2_*`）がそろっていないと `getR2()` は `null` を返す。そのときは Supabase Storage のまま動かす。

## 移行の状況

`getR2()` が使えるとき（`R2_*` がすべてそろったとき）、次の保存先が R2 になる。まだのものは Supabase Storage のまま。

| 画像 | 保存の入口 | R2 |
|---|---|---|
| 店舗写真（運営の代理アップロード・全周写真のサムネイル差し替え） | `app/api/admin/shops/[id]/image` | 対応済み |
| 商品写真（運営の代理登録・削除、主な商品から外したときの掃除） | `app/api/admin/shops/[id]/product-image`・`app/api/admin/shops/[id]` | 対応済み |
| 開催イベント・日曜市カレンダーの画像（運営） | `app/api/admin/events/image` | 対応済み |
| 店舗写真（出店者本人の保存・全周写真の切り直し・削除） | `app/api/vendor/store-image`（運営と同じ `lib/objectStorage/shopImageWrite.server.ts`） | 対応済み |
| 商品写真（出店者本人の保存・外した商品の片付け） | `app/api/vendor/product-image`（運営と同じ `lib/objectStorage/productImageWrite.server.ts`） | 対応済み |
| アイコン（ログインした人のプロフィール写真） | `app/api/account/avatar` | 対応済み（※） |
| 問い合わせ画像（出店者の連絡の添付） | `app/api/vendor/inquiry-image` | 対応済み（※2） |
| 近況写真（アーカイブ） | `app/api/vendor/story-image`（配信は `app/api/stories/media/[id]`） | 対応済み（※3） |

※ アイコンの残り:
- 上げたままプロフィールに保存されなかった R2 のアイコン（`avatars/{本人}/`）は、週1の掃除（`user_metadata.avatarUrl` と突き合わせて消す）で片付ける。掃除はまだ無い（既存ファイルのコピーと一緒に作る）
- Supabase の `user-avatars` には、本人のフォルダへ直接置ける INSERT のポリシーが残っている（ブラウザから直接上げていた名残）。R2 に切り替えたあとに外す

※2 問い合わせ画像:
- DB（`vendor_inquiries.image_url`）には URL ではなく参照を保存する。Supabase は `inquiry-image:{店舗}/inquiries/{uuid}.webp`、R2 は `private-media:inquiries/{店舗}/{uuid}.webp`（`lib/vendorInquiries/imageStorage.ts`）。表示のときに、閲覧を認めた API（出店者・運営の連絡詳細）が5分間の署名 URL に変える。画面は、`R2_ACCOUNT_ID` から作った `NEXT_PUBLIC_R2_ENDPOINT_HOST`（`next.config.js`）と完全一致するホストの署名 URL だけを表示する
- R2 が使えないあいだの Supabase への保存は、これまでどおり本人の権限（RLS）で行う。`vendor-inquiry-images` の本人用 INSERT・DELETE のポリシーは、R2 に切り替えて既存ファイルを移したあとに外す
- 上げたまま送信しなかった画像（画面を閉じた場合）は残る。既存ファイルのコピーと一緒に作る掃除で片付ける

※3 近況写真:
- DB（`vendor_contents.image_url`）は、これまでどおり `/api/stories/media/{投稿}`。置き場所は投稿 ID から決まる（R2 は `stories/{店舗}/{投稿}`、Supabase は `story-archive-images` の `{店舗}/{投稿}`）
- 配信は R2 を先に見て、無ければ Supabase を見る（R2 へ移す前の写真）。R2 が読めないときは 503
- 写真を置けるのは、まだ行の無い投稿だけ（API で行を確かめ、R2 へは `If-None-Match: *` で、まだ無いときだけ置く）。消せるのも、行を作れなかった投稿の写真だけ
- 行を作らずに置いただけの写真（`stories/` の下）は残る。既存ファイルのコピーと一緒に作る掃除で片付ける
- `story-archive-images` の本人用 INSERT・DELETE のポリシーは、R2 に切り替えて既存ファイルを移したあとに外す

公開の写真（店舗写真・商品写真・イベント画像）の保存は、運営・出店者のどちらからも R2 に対応した。**`R2_PUBLIC_BASE_URL` は、カスタムドメイン（`media.nicchyo.jp` など）を R2 につないでから設定する**（設定した時点から、新しく保存する写真とアイコンが R2 に置かれる）。ブラウザでの判定（アイコンの URL の許可など）は、ビルド時に `R2_PUBLIC_BASE_URL` から写した `NEXT_PUBLIC_MEDIA_BASE_URL`（`next.config.js`）を使うので、設定したあとは作り直し（再デプロイ）が要る。

出店者の商品写真は、看板商品の名前を変えたときに前の写真の URL を新しい商品の行が引き継ぐことがある。ほかの行が使っている写真は、差し替え・片付けで消さない（どの行からも指されなくなってから片付く）。ただし Supabase に置いているあいだは、ファイル名が `product-<商品ID>.webp` で固定の上書きなので、前の商品に写真を登録し直すと、引き継いだ看板商品の写真まで変わる（R2 では版入りのキーなので起きない）。

差し替えたあとの掃除は、置いてから15分経っていない版を残す（同じ店舗・商品へ同時に上げている別の人のファイルを消さないため。`lib/objectStorage/prune.ts`）。削除のときは猶予なしで消す。

読み出し側は、店舗写真の URL として Supabase と R2 の両方を受け付ける（`lib/admin/shopEdit.ts` の `isVendorImageUrl`、`lib/shopImages.ts` のサムネイルの導出、`next.config.js` の `remotePatterns`）。運営の店舗編集で出す商品写真は、その店舗の `shops/{店舗}/products/` の下だけ、カレンダーの画像は `events/` の下だけを受け付ける。管理画面の店舗プレビュー（`components/admin/ShopPreview.tsx`）はブラウザで判定するため、R2 の店舗写真はまだ出さない（カテゴリの画像になる）。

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
