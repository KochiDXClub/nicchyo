# デザインシステム

このファイルは「こうしたい」ではなく **「いま実際にそうなっている」** を書いたもの。
値は画面から測って取っている。件数などの数字は 2026-10-02 時点（`npm run code-health` で最新を測れる、[CODE_HEALTH.md](./CODE_HEALTH.md)）。画面を直してこことズレたら、**画面ではなくこのファイルを直す**。

実装は `tailwind.config.js`（トークン）と `components/ui/`（部品）にある。

---

## 1. 判断の順番

新しく画面を書くとき、**上から順に**見る。

1. `components/ui/` に部品があるか → あれば使う
2. 無いが、同じものを2回目以降書こうとしている → `components/ui/` に足してから使う
3. その画面にしか無いもの → ページの `components/` に置く
4. どれでもない → トークン（下の表）を組み合わせて書く。生の hex と素の数値は使わない

Tailwind のクラスが使えない場所（MapLibre の paint・SVG・canvas・OG 画像）でブランド色が要るときは、hex を書かず `@/lib/design/brandColors` の `brandColors.ink` などを使う。値の正は `lib/design/brandColors.json`（`tailwind.config.js` も同じファイルを読む）。

「似ているけど少し違うから別に書く」を繰り返した結果が、統合前の状態
（EmptyState が3実装、店舗カードが3実装、`cn()` が2つ）だった。
少し違うだけなら **部品側に variant を足す**。

---

## 2. 組み立ての基本

```
クリームの地（nicchyo-base）  ← body に入っている。ページ側で塗り直さない
  └ 白い面（Surface）         ← 情報はここに載せる
      └ 文字は ink の濃淡      ← 色を足さずに不透明度で階調を作る
```

主色は **amber**。ブランドの緑（`nicchyo-primary`）は面には使わず、
**しるし**に使う（引用の縦線、箇条書きの点、選択中の印）。
`app/(public)/privacy/page.tsx` の `border-l-[3px] border-nicchyo-primary` がその形。

---

## 3. トークン

### 文字

白やクリームの地に載せる小さい注記も通常の文字として、背景とのコントラスト比 4.5:1 以上を目安にする。透過の文字色は組み合わせによって不足するので、読んでほしい情報には確認済みの色を使う。`slate-*` / `gray-*` は新しく書かない。

| 用途 | クラス |
|---|---|
| 本文・見出し | `text-nicchyo-ink` |
| 副次（説明文） | `text-nicchyo-ink/70` |
| 補足（注記・脚注） | `text-nicchyo-ink/55` |
| 弱（単位・目盛り） | `text-nicchyo-ink/40` |
| 読み物の本文（長い文章。ink の不透明度では暗さが足りないとき） | `text-nicchyo-body` |
| 読み物の補足（長文ページの注記） | `text-nicchyo-muted` |
| 活動ページの茶（見出し・リンク・チップ） | `text-earth-900` / `text-earth-700` / `text-earth-500` / `bg-earth-100` |

### 面と罫

| 用途 | クラス |
|---|---|
| ページの地 | `bg-nicchyo-base`（`PageShell` が付ける） |
| 面 | `bg-white`（`Surface` が付ける） |
| 白い面の上の罫 | `ring-line` / `border-line` |
| クリーム地の上の罫 | `border-line-warm` |

罫を1本引くときは `border` より `ring` を選ぶ。`ring` は要素の大きさを変えないので、
面を並べたときに 1px ぶんズレない。

### 角丸

| トークン | 値 | 使うところ |
|---|---|---|
| `rounded-chip` | 9999px | チップ、主ボタン |
| `rounded-btn` | 16px | 入力欄・フォームの中など、丸くしすぎたくないボタン |
| `rounded-card` | 24px | カード |
| `rounded-tile` | 28px | 絵のタイル（カテゴリ・操作） |
| `rounded-panel` | 24px | 画面に固定されるパネル |
| `rounded-sheet` | 32px | 下から出るシートの上端 |

値は `tailwind.config.js` の `borderRadius` が正。表とずれたら表を直す。

`rounded-xl` / `rounded-2xl` / `rounded-3xl` / `rounded-[22px]` が混ざっていたのをここに寄せる。
直書きの残数は `npm run code-health` の「角丸の直書き」で確かめる。

- 置き換えるときは、要素の役割でトークンを選ぶ。既定の文字サイズ（16px）では `rounded-2xl` と `rounded-btn`、
  `rounded-3xl` と `rounded-card` / `rounded-panel` は同じ丸みなので、役割が合っていれば見た目は変わらない
- `rounded-xl`（12px）に当たるトークンはない。`rounded-btn` に寄せると 4px 丸くなるので、表示を確かめてから置き換える
- カードに `rounded-2xl`（16px）が付いているものを `rounded-card` にすると 24px になる。これも表示を確かめてから置き換える

### 影

影は「どれだけ浮いているか」で選ぶ。大きい影を並べると、どれも浮いて見えなくなる。

| トークン | 使うところ |
|---|---|
| `shadow-chip` | 触れる小物 |
| `shadow-card` | 地の上のカード（既定） |
| `shadow-lift` | **その画面の主役をひとつだけ**持ち上げる |
| `shadow-float` | 地から浮いている固定物（パネル・ポップオーバー） |
| `shadow-pop` | 押せることを主張するボタン |

### 状態（良否）

指標を「良い/もう少し/要改善」のように見せる場面用。`bg`/`fg`/`line` の組で使う
（`favorite` / `ai` / `info` と同じ形）。

| 用途 | クラス |
|---|---|
| 目標達成・問題なし | `bg-status-good-bg text-status-good-fg ring-status-good-line` |
| もう少し | `bg-status-warning-bg text-status-warning-fg ring-status-warning-line` |
| 要改善 | `bg-status-critical-bg text-status-critical-fg ring-status-critical-line` |

### 動き

開閉には `ease-out-soft` を使う。線形だと安っぽく見える。
`active:scale-95` は `motion-reduce:active:scale-100` とセットで書く（`Button` は対応済み）。

---

## 4. 部品

すべて `@/components/ui` から読む。管理画面（`/admin/*`）は、この上に乗る管理画面用の部品と決まりがある（`docs/ADMIN_UI.md`）。

### ページの外枠

```tsx
import { PageShell, PageContainer, PageHeader } from "@/components/ui";

<PageShell>
  <PageHeader label="プライバシーポリシー" />
  <PageContainer as="main">
    {/* 中身 */}
  </PageContainer>
</PageShell>
```

`PageShell` が地の色・最低の高さ・**下の余白**を持つ。
下の余白は `--nav-bar-height + --safe-bottom` から計算する。
`pb-24` のような決め打ちにすると、ホームインジケータのある端末で最後の行がナビに隠れる。
`NavigationBar` を出さない画面では `bottomNav={false}`。

`PageContainer` の幅は3段階しかない。画面から測って出てきた値なので、増やす前に本当に必要か考える。

| `width` | 値 | 使うところ |
|---|---|---|
| `narrow` | 32rem | モバイル前提の一覧（カレンダー・FAQ） |
| `reading`（既定） | 38rem | 読み物、入力の多いフォーム |
| `wide` | 64rem | 図や表が主役の画面（支援・分析） |

### ページの見出し

```tsx
<PageShell bottomNav={false}>
  <PageTitle title="店舗情報の編集" action={<Badge variant="amber">未保存</Badge>} />
  <PageContainer>{/* 中身 */}</PageContainer>
</PageShell>
```

`PageTitle` は、地から中身に移る手前に主色を薄く敷いた見出し帯（FAQ・カレンダーと同じ形）。
貼りつかずスクロールで流れる。貼りつく帯が要るときだけ `PageHeader` を使う。

**左上に戻るボタンを置かない。** どの画面にも下にナビゲーションバーがあり、そこから戻れる。
戻る操作を足すと出口が二つになる。`action` には「新規投稿」「未保存」のような、そのページ固有の
操作や札だけを置く（リンクをボタンに見せるなら `buttonClass()`、札なら `Badge`）。
出店者ページ（`app/vendor/`・`app/(public)/my-shop/`）も同じ。
出店者ページは右上に画面の説明を開く「?」（`VendorTourHost`）が固定で乗る。そのぶん見出しの右端を空けるため、
両レイアウトが CSS 変数 `--page-title-end-gap` を設定している（`PageTitle` が読む。ほかの画面では 0）。

### ボタン

```tsx
<Button>地図へ戻る</Button>                        {/* primary */}
<Button variant="secondary" size="sm">あとで</Button>
<Link href="/consult" className={buttonClass({ variant: "secondary" })}>相談する</Link>
```

| `variant` | 使うところ |
|---|---|
| `primary`（既定） | その画面でいちばんしてほしいこと。**1画面に1つ** |
| `ink` | 読み物のページの主ボタン。amber だと本文より目立ちすぎる場面 |
| `secondary` | primary と並べる二番手。淡い黄色と枠線、シールの影なし |
| `quiet` | 主張させたくない操作（閉じる・切り替え）。白い面と枠線、影なし |
| `ghost` | 面を持たない。アイコンだけ、密に並ぶもの |

大きさは `sm`（44px） / `md`（48px、既定） / `lg`（56px） / `icon`（44×44px）。
**`sm`、`md`、`lg` と `icon` は既定で指で押せる大きさ（44px以上）を確保する**ので、画面の主な操作は `sm` にしない。

主ボタンの影は共通スタイルで浅くし、画面側で濃い影を重ねない。装飾用のカードやイラストの影とは分ける。リンクをボタンに見せたいときは `buttonClass()` を使う。フォーカスは影と独立した輪郭で見せ、枠や文字と別に確認する。見出しや情報カードに主ボタンと同じ強さを持たせない。

### 面

```tsx
<Surface>…</Surface>                          {/* 一覧に並ぶカード */}
<Surface elevation="lifted" padding="lg">…</Surface>  {/* その画面の主役 */}
<Surface as="li" padding="none">…</Surface>   {/* 画像を端まで出すカード */}
```

`elevation` は `flat` / `raised`(既定) / `lifted` / `float`。
`padding` は `none` / `sm` / `md`(既定) / `lg`。

### その他

| 部品 | 使うところ |
|---|---|
| `Badge` | 状態や分類の札。**押せるものには使わない**（押せるなら `Button` の `sm`） |
| `EmptyState` | 図と見出しのある空状態 |
| `EmptyMessage` | 一行だけの空状態 |
| `LoadingSpinner` / `CenteredLoading` | 読み込み中 |

---

## 5. やらないこと

- **生の hex を書かない。** 現状 157 種類ある（最新値は `npm run code-health`）。増やさない
  - 例外：データ可視化の配色（`scripts/code-health/rules.mjs` の `ROLES`、
    `lib/code-health/treemap.ts` の `SEQUENTIAL_PALETTE`）。ツリーマップ・凡例の色は
    データに応じて動的に選ぶ inline style で、Tailwind のクラス名では表現できないため対象外
- **`slate-*` / `gray-*` を新しく書かない。** 文字は ink の不透明度、罫は `line`
- **グラデーションを増やさない。** 現状 53 種類ある。面は単色で足りる
- **`components/ui/` に `"use client"` が要るものを置かない。** バレル経由で
  サーバーコンポーネントから読まれたときに壊れる（`components/admin/index.ts` の
  `TrafficOverview` と同じ問題）
- **ダークモードは対象外。** `dark:` は現在 0 箇所。やるなら全画面まとめて決める

---

## 6. まだ揃っていないところ

正直に書いておく。ここは順次寄せる。

| 箇所 | 状態 |
|---|---|
| 店舗カードの見た目 | `ConsultShopCard`（写真が主役）と `ShopResultCard`（情報＋サムネイル）で角丸・枠・文字色が違う。お気に入りと地図の検索シートはさらに別の一覧行。**どの写真を出すかは `getShopPreviewImage()` に寄せ済み**（下記） |
| モーダル・シート | `fixed inset-0` が25箇所に個別実装。共通部品が無い |
| 中立色 | `slate-*` / `gray-*` が既存コードに約1,700箇所。新規で増やさず、触った画面から ink に寄せる |

新しい画面をこの表の状態に合わせない。**このファイルの 1〜4 に合わせる。**

### 一覧・カードに出す店の写真

**`lib/shopImages.ts` の `getShopPreviewImage(shop)` を使う。** 自分で
`shop.images?.main ?? getShopBannerImage(...)` と書かない。

以前は相談・検索・お気に入り・地図の各所がそれぞれ別に書いていて、拾う順番
（`thumbnail` や `additional` を見るか）と、カテゴリ既定画像に渡す種（`id` か
`position` か）が食い違っていた。`id` は 1〜300、`position` は 0〜149 の別物なので、
**同じ店なのに画面ごとに違う写真が出ていた。**

> 補足: `SpotCard` は店舗のカードではない。電停・お手洗いなどの
> `MapSpot` を扱うボトムシートで、ドメインが違うので寄せない。

### ランディングの色

`landing.css` も Tailwind の `theme("colors.…")` を使う。アクセント・ink・白・amber・orangeは共通パレットを参照する。地図見本の地面・道・破線は `market-map.ground`・`market-map.road`・`market-map.dash` を使用する。
