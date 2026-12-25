# 管理画面の作り方（ADMIN_UI）

管理画面（`/admin/*`）は、来訪者向けの画面とは目的が違う。**毎日使う道具**なので、
目立たせるより「迷わない・揃っている・読み取りやすい」を優先する。

この文書は `docs/DESIGN_SYSTEM.md`（全体のトークンと部品）の上に乗る、管理画面だけの決まり。
部品はすべて `@/components/admin` のバレルから読む。

---

## 1. 判断の順番

1. まず `AdminPage` を使う。外枠・見出し・横幅・余白はここで決まる
2. 中身は `AdminSection`（見出し付きのまとまり）と `AdminPanel`（白い面）で組む
3. ボタン・入力欄・お知らせ・一覧は下の部品を使う
4. 部品に無い見た目が要るときは、ページ内に書かずに `components/admin/` へ部品を足す

ページ内で `rounded-xl border bg-white` のようなカードを手で書いたら、それは部品の出番。

---

## 2. ページの外枠：`AdminPage`

```tsx
<AdminPage title="お問い合わせ" width="list" actions={<AdminButton variant="primary">…</AdminButton>}>
  <AdminSection title="未対応">…</AdminSection>
</AdminPage>
```

- **小さな見出し（eyebrow）と説明は、`lib/admin/adminNav.ts` から自動で引く。**
  ナビのグループ名（「データ管理」など）が見出しの上に、ナビ項目の説明が下に出る。
  ナビに無いページは「管理画面」。英語の eyebrow は使わない
- 説明を変えたいときは `description` を渡す（ナビの説明より優先）
- タブは `tabs` に渡す（見出しの下、本文の上に入る）。タブの幅は `width` に自動でそろう
- `AdminLayout` + `AdminPageHeader` を直接組むのは、`AdminPage` に収まらない特殊な画面だけ

### 横幅は4種類だけ

| `width` | 幅 | 使いどころ |
|---|---|---|
| `form` | `max-w-3xl` | 1件の編集・設定フォーム |
| `list` | `max-w-5xl` | 受付箱・一覧・ダッシュボード（既定） |
| `wide` | `max-w-7xl` | 表の列が多い一覧、地図の編集 |
| `full` | 制限なし | 地図・グラフを画面いっぱいに使うとき |

見出し・タブ・本文は同じ幅で揃う。ページごとに `max-w-*` を書かない。

---

## 3. 部品

| 部品 | 役割 |
|---|---|
| `AdminSection` | 見出し（h2）・説明・右上の操作が付いたまとまり。`section` に見出しで名前が付く。中の `AdminPanel` の見出しは自動で h3 になる |
| `AdminPanel` | 白い面。見出しの段・本文・下端の操作（footer）を持てる。`padding="none"` で一覧を端まで |
| `AdminToolbar` | 絞り込み・検索を並べる帯 |
| `AdminActions` | ボタンを横に並べる（折り返す） |
| `AdminButton` / `adminButtonClass()` | ボタン。リンクをボタンの見た目にするときは `adminButtonClass()` |
| `AdminField` | 入力欄の見出し・補足・エラー。中の入力欄に id と読み上げのつながりを自動で付ける |
| `AdminInput` / `AdminTextarea` / `AdminSelect` / `AdminCheckbox` / `AdminRadio` | 入力欄。`AdminRadio` は `AdminCheckbox` と同じ形のラジオボタン |
| `AdminFieldset` | チェックボックス・ラジオボタンの組を `<fieldset>` と `<legend>` で囲む（見出しは `AdminField` のラベルと同じ見た目） |
| `AdminNotice` | お知らせ枠。保存した・失敗した・注意など |
| `ReviewCard` / `ReviewStats` / `ReviewToolbar` | 写真付きの投稿を1件ずつ見て「非表示・削除」する一覧の行・上の件数・絞り込み帯。状態を順に進める受付（通報・問い合わせ）は `AdminPanel` の `footer` に操作を置く |
| `AdminList` / `AdminListItem` | 行の一覧。`href` を渡すと行全体がリンクになる（そのときの `trailing` は札・文字だけ。ボタンを入れない）。左に店番の札などを置くときは `leading` |
| `AdminDefinitionList` | 「項目名：値」の並び（詳細画面） |
| `AdminLoadingState` | 読み込み中 |
| `EmptyState` | 0件のとき |
| `StatusBadge` / `Badge` | 状態の札 |
| `StatCard` | 数字1つを大きく見せる |
| `AdminDataTable` | 並べ替え・選択のある表。`mobileCard` でスマホ幅はカードの一覧に切り替わる |
| `AdminListMobileBar` / `adminChipRowClass` | スマホ幅の一覧の上の1段（すべて選択・件数・「絞り込み・並び順」の開閉）と、絞り込みのピルを横スクロールの1行にするクラス |
| `FilterChip` / `adminChipClass()` | 絞り込み・選択のピル。ボタンは `FilterChip`、リンクで切り替えるピル（`?period=` など、サーバーコンポーネントの画面）は `adminChipClass()`。`adminChipClass` と `adminChipRowClass` は `"use client"` の無い `adminChipStyles.ts` にあるので、サーバーコンポーネントからも読める |
| `Modal` | 確認・編集のダイアログ |

### ボタン

| `variant` | 使いどころ |
|---|---|
| `primary` | その画面でいちばん大事な操作。**1画面に1つまで**（濃いインクの塗り）。ただし、別々に保存するまとまり（`AdminSection`・見出し付きの `AdminPanel`）が並ぶ画面では、まとまりごとの保存・送信に1つずつ使ってよい。試す・絞り込むなど何も保存しない操作には使わない |
| `secondary` | ふつうの操作（既定。白地＋細い枠） |
| `ghost` | 「すべて見る」など、控えめな操作 |
| `danger` | 削除・停止など取り消せない操作の確定ボタン |
| `dangerSecondary` | 削除の入口など、赤く見せたいが確定ではない操作 |

- 高さは `sm` も `md` も 44px 以上（指で押せる大きさ）。`h-8` などで小さくしない
- 送信中は `loading`（押しても動かない。`disabled` にはせず、キーボードのフォーカスはボタンに残る）
- 既定は `type="button"`。フォームの送信ボタンだけ `type="submit"` を書く
- 来訪者向けの `Button`（ステッカー風）は管理画面の新しいコードでは使わない

### 入力欄

```tsx
<AdminField label="店名" hint="看板の表記どおりに" error={errors.name} required>
  <AdminInput value={name} onChange={…} />
</AdminField>
```

`label` と入力欄を手でつながない（`htmlFor` / `aria-describedby` / `aria-invalid` は `AdminField` が付ける）。
`AdminCheckbox` と `AdminRadio` は自分でラベルを持つので `AdminField` の中に入れない（組にするときは `AdminFieldset`）。

### 市の選択

市ごとの出店予定を扱う画面は `MarketScope`（`@/components/admin/MarketScope`）で包む。選択欄・URL への保存・市を替えたときの作り直しを受け持つ。

### お知らせ

`tone` は `neutral` / `info` / `success` / `warning` / `critical`。
読み上げで知らせるのは、操作の結果として出す帯だけ。そのときは `announce="polite"`（失敗は `"assertive"`）を渡す。
画面を開いたときからある補足には付けない（開くたびに読み上げられる）。
赤や緑の枠をページ内で手書きしない。

---

## 4. 見た目の決まり

### 色

- 管理画面の主色は **インク**（`nicchyo-ink`）。来訪者向けの黄色（amber）は件数の札など拾ってほしいものだけ
- 状態の良否は `status-good` / `status-warning` / `status-critical` の3段だけ。`green-700` や `red-600` を直接書かない
- 中立の文字は ink の不透明度（本文 `text-nicchyo-ink`、補足は `text-nicchyo-ink/70`）、罫は `line`
  - 補足を `/55` や `/60` にしない。14px の文字で白地とのコントラストが 4.5:1 に届かない
- フォーカスの輪は `ring-nicchyo-ink`（黄色の輪は白地で見えにくい）。入力欄の枠は `ring-nicchyo-ink/55`（欄の境目が 3:1 で見える）
- `slate-*` / `gray-*` は使わない

### 文字

| 用途 | クラス |
|---|---|
| ページの見出し | `AdminPage` が決める（text-xl〜2xl） |
| まとまりの見出し | `AdminSection` が決める（h2・text-lg 太字）。パネルの中は h3・text-base |
| 本文・入力欄 | `text-sm`（16px） |
| 補足・日時・表の小さな文字 | `text-xs`（14px） |

`text-[13px]` `text-[12px]` などの直書きはしない。11px は札（Badge）の中だけ。

### 角丸・影

- 面は `AdminPanel`（`rounded-card`、影なし）。管理画面の面に影は付けない
- ボタン・入力欄・お知らせは `rounded-btn`
- `rounded-lg` / `rounded-xl` / `rounded-2xl` を直書きしない

### スマホの一覧

一覧の画面は、スマホでは**一覧そのものが主役**。上の操作の段が画面を埋めて一覧が見えなくならないようにする。

- 画面の高さで決め打ちした箱（`h-[100dvh]`・`h-screen`・`max-h-[40dvh]` など）は `sm:` を付けて PC 幅だけに効かせる。スマホでは画面全体を1つのスクロールにし、一覧を小さな箱の中でスクロールさせない（`tests/admin/mobileListLayout.test.ts` が見張る）
- 状態の絞り込みのピルは `adminChipRowClass` で横スクロールの1行にする（何段にも積まない）
- 副フィルター（カテゴリーなど）と並び順は `AdminListMobileBar` の「絞り込み・並び順」に畳む。絞り込み中は件数をボタンに出す
- 行の操作は `AdminButton` の `size="sm"`（高さ 44px は保ったまま、横幅を詰める）

### 絵文字

状態や見出しに絵文字を使わない。アイコンは `lucide-react`。

---

## 5. 数えて確かめる

```bash
npm run admin-ui:audit            # 管理画面だけの集計
npm run admin-ui:audit -- --files # ファイルごとの内訳
npm run admin-ui:audit -- --json  # 前後比較用
```

「その場で書いた見た目の合計」（slate/gray・色の直書き・角丸の直書き・文字サイズの直書き・素の
`<button>` など）が減り、「共通ボタン」「共通の面」「共通の入力欄」が増えるのが正しい方向。
部品そのもののファイル（`AdminButton.tsx` など）は数えない。

PR ではこの数字の前後を本文に書く。リポジトリ全体の健康診断（`npm run code-health:diff`）も従来どおり通す。

---

## 6. 移行の状況

一度に全画面は変えない。テーマごとに PR を分けて寄せる。

| テーマ | 画面 | 状態 |
|---|---|---|
| 土台 | 部品・ダッシュボード | 済み |
| 受付箱 | 通報・お問い合わせ・出店者の問い合わせ・通知・出店意向・投稿の確認 | 済み |
| データ管理 | カテゴリ・スポット・市場・開催日程・サイト文言 | 済み |
| データ管理（カレンダー） | カレンダー | 済み |
| 一覧（スマホ対応） | 店舗一覧・ユーザー | 済み（スマホで一覧が主役になるように。外枠は従来の全画面の形のまま） |
| 運用 | 稼働状況・監査ログ・埋め込み・Web Vitals・送信箱 | 済み（横に長い表は、スマホ幅では縦の一覧に切り替える） |
| 設定（AI） | AI設定 | 済み（モデルの対話テストの表は、スマホ幅では質問ごとの縦の一覧に切り替える） |
| 設定 | 設定 | これから |
| 現地確認 | 現場登録（店舗の一覧・1店舗の登録） | 済み（スマホ幅が主役。保存は画面の下に固定。写真・位置・メモは見出しごとに保存） |
| 店舗 | 店舗詳細 | 済み（閲覧のまとまりは見出し付きの面に「項目名：値」で並べる。出店者アカウントは代表者のQR・招待リンクの面ごとに主ボタン1つ。掲載許可の札は共通の `Badge`） |
| 分析（アクセス） | アクセス解析 | 済み（グラフの色はインクと葉の緑のトークン。集計の単位はピル。URL別の表は、スマホ幅では URL ごとの縦の一覧に切り替える。CSV の書き出しは本文の最後の面にまとめ、見出しの右から飛べる） |
| 分析（地図） | マップの性能計測・マップの表示範囲 | 済み（外枠は `AdminPage` の `wide`。地図の編集は左に地図、右に設定の面。計測結果の横に長い表は、表の中だけ横に流す。グラフの目盛りとブランチ不明の棒はインクを薄くした色。ブランチの色分けは見分けるための別の色のまま） |
| 分析 | コードの健康診断 | これから |

`LoadingButton` は廃止済み。処理中の表示は `AdminButton` の `loading` / `loadingText` を使う。出店者向けの `Button` も同じ表示を使うが、管理側は処理中もフォーカスを保つ。
