# 出店位置データの列の調査（develop 読み取りのみ）

対象: `KochiDXClub/nicchyo` の `develop`（HEAD = 34db407、PR #1199 マージ時点）
範囲: マップ編集（map-edit/v3）・出店予定管理（/admin/market-schedule）・現場登録（/admin/field）と、それに関わる DB スキーマ・マイグレーション・API
方法: コードとマイグレーションを読んだだけ。コードの変更、データの読み込みはしていない（本番データは使っていない）。

凡例: **[直接]** = ファイルを読んで確認した事実 / **[推定]** = コードの流れから推測したもの（動かして確かめてはいない）

---

## 1. 結論（先に）

同じ「丁目」「住所」「座標」が、機能ごとに別の列・別の形式で持たれています。特に危ないのは次の3点です。

1. **現場登録で聞いた丁目は、地図・出店予定・マップ編集に出ない。** 丁目は `field_shop_locations.chome_id`（数値 1〜7）に入るが、地図が読むのは `market_locations.district`（「一丁目」形式の文字列）。両者は同期されない。 **[直接]**
2. **丁目の表記が2系統で、変換関数が5つある。** 地図側は「一丁目」の完全一致しか受けず、他は「3」「3丁目」なども受ける。区画名を「丁目」以外の文字に変えると（`market_areas` は自由入力）、地図編集の保存が丁目を弾く可能性がある。 **[直接]／保存が弾かれる動きは [推定]**
3. **座標も3系統。** 公開マップと出店予定は `market_locations.latitude/longitude`、現場登録は `field_shop_locations.latitude/longitude`（GPS またはピン、null 可）。現場の座標は地図に反映されない（設計どおり）。 **[直接]** その後（2026-12-26）、区画の実際の位置を追記で残す `stall_positions` を加えた。`market_locations` の座標は 2D で見やすく広げた位置、`stall_positions` は屋台の中心の実際の位置で、記録が無い区画は未確認。書く入口は、管理画面の API と、3D スタジオ（nicchyo-3d-studio）が管理者のログインで呼ぶ `admin_record_stall_position` の2つ。 さらに（2027-01-02）、3D スタジオから出店場所を足す・消す・住所番号を変える入口（`admin_add_market_place`・`admin_delete_market_place`・`admin_set_market_place_address`）を加えた。足すときの `market_locations` の座標は、置いた位置を道の線に投影した距離と、同じ列の近くの場所の離れ方から決める。店番（`store_number`）は場所を区別する通し番号で、変えない。

---

## 2. 機能ごとの列の一覧

| 機能 | 読む・書く | 場所（ファイル:行） | 使う列 | 中身・形式 |
|---|---|---|---|---|
| マップ編集（保存） | 書く | `app/api/admin/map-layout/route.ts:102-104`（検証）、`:532`（chome を渡す）→ DB 関数 | `market_locations.district` | 「一丁目」〜「七丁目」。CHOME_ORDER と完全一致のみ許可 **[直接]** |
| マップ編集（保存の DB 関数） | 書く | `supabase/migrations/20261118150352_market_map_roads.sql:194`（`district = coalesce(elem->>'chome', ml.district)`）、同 `:200`（`official_number`）、chome_locked も同時に書く | `market_locations.district`, `chome_locked`, `official_number`, `branch_number`, `road_*` | 上の保存 API がこの関数を呼ぶ **[直接]**（この行が最新の定義。以後の migration で再定義はなし） |
| マップ編集（読み込み） | 読む | `app/api/admin/map-layout/_shared.ts:130`（select）、`:212`（`chome: normalizeChome(row.district)`）、`:214`（officialNumber） | 同上 | `normalizeChome` は CHOME_VALUES に**完全一致**したものだけ残す（`_shared.ts:35-38`） **[直接]** |
| マップ編集（丁目の操作） | 書く（画面上） | `app/(public)/map-edit/v3/useMapEditOperations.ts:394-402`（`setSlotChome`）、`:398` で `chomeLocked: true` も立つ | state の `chome` `chomeLocked` → 保存で DB へ | 保存まで DB には入らない **[直接]** |
| マップ編集（丁目の候補） | 読む | `app/(public)/map-edit/v3/MapEditClientV3.tsx:500`（`chomeLabels` = `market_areas.label`） | `market_areas.label` | 候補は DB の自由入力ラベル。ただし保存の検証は固定の CHOME_ORDER **[直接]** |
| マップ編集（住所） | 書く（画面上） | `app/(public)/map-edit/v3/useMapEditOperations.ts:385-389`（`officialNumber` / `branchNumber`） | `market_locations.official_number`, `branch_number` | 保存 API で DB へ **[直接]** |
| 公開マップ（表示） | 読む | `app/(public)/map/services/shopDb.ts:478`（`chome: normalizeChome(location.district)`）、`:94-99` | `market_locations.district` | CHOME_VALUES（`:84`）に完全一致のみ **[直接]** |
| 公開マップ（座標） | 読む | `app/(public)/map/services/shopDb.ts:474-476` | `market_locations.latitude/longitude` | 0,0 や範囲外を弾く（stableIds 時） **[直接]** |
| 出店予定管理（区画の読み込み） | 読む | `lib/market-schedule/read.server.ts:45`（`market_locations` の `id,market_id,store_number,official_number,branch_number,district,place_name,latitude,longitude`） | 上記すべて | `district` は画面で使っている **[直接]**（ただし `read.server.ts` / `adminTypes.ts:1` は district を型で持つだけで、chome 表示には使っていない。`market-schedule/page.tsx:18` は official_number のみで住所を表示） |
| 出店予定管理（住所表示） | 読む | `app/(public)/admin/market-schedule/page.tsx:18`、`lib/market-schedule/address.ts:14` | `official_number`, `branch_number` | 「住所 12-3」形式 **[直接]** |
| 出店予定管理（予定の書き込み） | 書く | `app/api/admin/market-schedule/route.ts:25-51`（RPC: `add_market_place_membership`, `add_market_schedule_rule`, `set_market_place_override` など） | 予定・出店者の紐付けのテーブル（`market_place_*`） | **丁目・住所・座標は書かない** **[直接]** |
| 現場登録（座標・店番の保存） | 書く | `app/api/admin/shops/[id]/location/route.ts:91-99`（`field_shop_locations` へ upsert: `store_number`, `latitude`, `longitude`, `source`, `accuracy_m`） | `field_shop_locations.*` | **market_locations には書かない**（migration `20261011100000` の設計どおり） **[直接]** |
| 現場登録（現在の記録の読み込み） | 読む | `app/api/admin/shops/[id]/location/route.ts:30`（`field_shop_locations`）、`:31-67`（旧配置は `market_locations.district` を「旧公開マップの配置記録」として表示のみ） | `field_shop_locations`, `market_locations.district`（表示のみ） | 旧配置の丁目は参考表示のみ **[直接]** |
| 現場登録（丁目の保存） | 書く | `app/(public)/admin/field/components/FieldShopEditor.tsx:222`（`chome: Number(form.chome)`）→ `app/api/admin/shops/[id]/route.ts:137-143`（RPC `admin_edit_shop_with_chome`） | `field_shop_locations.chome_id` | 数値 1〜7（`lib/map/chomes.ts` の `ChomeId`）。**market_locations.district は更新しない** **[直接]** |
| 現場登録（丁目の読み込み） | 読む | `app/api/admin/shops/[id]/route.ts:50-53`（`field_shop_locations.chome_id`）、`:72`（`chome: fieldRecord?.chome_id`） | `field_shop_locations.chome_id` | **[直接]** |
| 現場登録（共通の出店場所との関係） | 制約 | migration `20261105130000_shared_market_places.sql:127-136`（`check_field_location_shared_place` トリガ） | `vendors.market_place_id` | 共通の出店場所が決まっている店舗は、現場の店番・座標・丁目を入れられない（`vendor_has_shared_market_place`） **[直接]** |
| 出店意向（丁目の保存） | 書く | `app/api/vendor/intention/route.ts:79-96`、`lib/vendor/intention.ts:16`（zod で 1〜7） | `vendor_intention_responses.chome`（smallint）, `place_id`（任意） | 場所を選んだときは `place.chome === chome` を必須にしている（`:83`） **[直接]** |
| 出店意向（場所の読み込み） | 読む | `lib/vendor/intention.ts:41-54`（`INTENTION_PLACE_COLUMNS` = `id, store_number, place_name, district, latitude, longitude`）、`:54` で `normalizeChomeId(row.district)` | `market_locations.district`, `place_name`, `lat/lng` | 数値・漢数字・「丁目」付きを許容（`lib/map/chomes.ts:43-50`） **[直接]** |
| 出店意向（集計） | 読む | `lib/vendor/intentionSummary.ts:75-95`（丁目と場所で件数を数える） | `vendor_intention_responses.chome`, `place_id` | **[直接]** |

---

## 3. 不一致の一覧

### 不一致 A: 現場登録の丁目が地図に届かない（重要度: 高）
- **書かれる先:** 現場登録 → `field_shop_locations.chome_id`（`admin_edit_shop_with_chome`、migration `20261105133000_atomic_admin_shop_edit.sql`） **[直接]**
- **読まれる先:** 地図・マップ編集・出店予定・出店意向の場所の丁目 → `market_locations.district` **[直接]**
- **つながり:** なし。アプリのコードに `field_shop_locations.chome_id` を `market_locations.district` へ写す処理は見つからなかった。 **[直接・検索で確認]**
- **影響 [推定]:** 現場で「3丁目」と聞いて保存しても、公開マップでは丁目が付かない。マップ編集で同じ区画を開き直して丁目を手で入れるまで、丁目は地図に出ない。現場の丁目がマップ編集と食い違う可能性がある。
- **備考:** migration `20261011100000` のコメントは「地図への反映は運営が地図編集で確かめてから行う」設計。ただし、丁目だけは現場で保存された時点で反映先が無い形になっている。設計の意図どおりかは要確認。

### 不一致 B: 丁目の表記が2系統で、同じ意味の変換が5か所にある（重要度: 中〜高）
| 場所 | 関数 | 受け付ける形 | 出力 |
|---|---|---|---|
| `app/api/admin/map-layout/_shared.ts:37` | `normalizeChome` | 「一丁目」のみ（完全一致） | 「一丁目」 |
| `app/(public)/map/services/shopDb.ts:94` | `normalizeChome` | 「一丁目」のみ（完全一致） | 「一丁目」 |
| `lib/map/chomes.ts:43` | `normalizeChomeId` | 「3」「３」「3丁目」「三丁目」「日曜市3丁目」など | 数値 3 |
| `supabase/migrations/20261005100000_create_chomes.sql:54`（`normalize_chome_number`） | SQL | 上と同じ規則 | smallint |

- **つまり:** 出店意向は `district` を緩く読み（`normalizeChomeId`）、地図は厳しく読む（完全一致）。`district` に「3」や「3丁目」が入っていると、出店意向では丁目 3 と判定されるが、地図では丁目なし扱いになる。 **[直接]**
- **いまそうなるか [推定]:** 保存経路（マップ編集・CSV）は「一丁目」形式に揃えるので、通常は起きにくい。ただし次の不一致 C で起きうる。

### 不一致 C: 丁目の名前が DB では自由入力、保存の検証は固定（重要度: 中）
- `market_areas.label` は自由入力（`lib/market/marketAreas.ts:18-26` は長さと制御文字だけ検査） **[直接]**
- 名前を変えると、同じ市の区画の `district` も同じ値に書き換わる（`supabase/migrations/20261125100000_create_market_areas.sql:46-66`、`rename_market_area`） **[直接]**
- しかし地図の検証は固定の `CHOME_ORDER`（`app/api/admin/map-layout/route.ts:102`、`_shared.ts:35`）。**[推定]** 例えば「東一丁目」に名前を変えると、マップ編集で候補には出るのに、保存すると「丁目が正しくありません」で弾かれる可能性がある。公開マップの `normalizeChome`（shopDb.ts:94）は未知の値を `undefined` にするため、丁目が消える。
- 木曜市など別の市を増やす想定（migration の注釈）とも矛盾する。

### 不一致 D: 丁目の「マスタ」が3か所（重要度: 低〜中）
- DB の `chomes` テーブル（seed: `supabase/migrations/20261010100000_create_chomes.sql:33-42`）
- TS の `CHOMES` 定数（`lib/map/chomes.ts:26-37`）。コメントは「DB と同じ内容」。**今回の比較では値は一致**（名前・区間・番号範囲・色）。 **[直接]**
- 「一丁目」形式の配列は 5 つのファイルに重複: `app/(public)/map/types/editableShop.ts:54`（CHOME_ORDER）、`:60`（西→東の順）、`app/(public)/map/utils/viewportSummary.ts:17`（ローカルコピー）、`app/(public)/map/services/shopDb.ts:84`（CHOME_VALUES）、`lib/grandma/consultUtils.ts:15`（CHOME_VALUES）、`app/api/admin/map-layout/_shared.ts:35`、`app/api/admin/map-layout/route.ts:86`。
- 市ごとの丁目は `market_areas` が持つのに、表示と検証は固定の 7 つ。二重の正本。

### 不一致 E: `market_locations.chome_id` は書かれるが読まれない（重要度: 低）
- `chome_id` は migration `20261005100000` のトリガで `district` から自動で埋まる（`sync_market_location_chome_id`）。 **[直接]**
- アプリのコードは `chome_id` を読まない・書かない（`app` と `lib` を検索して確認）。 **[直接]**
- つまり、実質は `district` だけが使われている。`chome_id` は将来の移行用の橋渡し（migration の注釈どおり）。

### 不一致 F: 「店番」が3つの意味で使われている（重要度: 中）
| 呼び名 | 列 | 持つ場所 | 意味 |
|---|---|---|---|
| 店番（区画番号） | `market_locations.store_number` | 地図・出店予定・マップ編集 | 地図上の区画の番号（1〜） |
| 店番（現場） | `field_shop_locations.store_number`（1〜999 の check） | 現場登録 | 現場で聞いた店番。地図の区画とは未接続 |
| 住所番号 | `market_locations.official_number` / `branch_number` | 地図・出店予定の住所表示 | 市の住所録の番号（枝番つき） |
| 店舗番号 | `market_place_memberships.vendor_number` | 出店予定 | 出店場所の中での店舗番号 |

- 現場の店番と地図の区画番号は同じ数字でも、DB では連動しない。 **[直接]**
- 住所番号は、マップ編集の保存でしか書かれない。現場登録・出店予定は読むだけ。 **[直接・`official_number` を書く箇所は map-layout の保存と復元の関数のみ]**

### 不一致 G: 座標が3系統（重要度: 中）
| 機能 | 座標の列 | 必須か |
|---|---|---|
| 公開マップ・マップ編集・出店予定・出店意向の場所 | `market_locations.latitude/longitude` | 必須（not null） |
| 現場登録（GPS またはピン） | `field_shop_locations.latitude/longitude` + `accuracy_m`, `source` | 任意（緯度経度は両方そろうか両方 null） |
| 旧配置の表示 | `market_locations`（現場登録の表示のみ） | — |
- 現場の座標は地図の区画の座標にならない。二つを比べる画面はない。 **[直接]**

### 不一致 H: 出店意向の丁目と場所の丁目（重要度: 低、対策済み）
- 出店者が丁目を選び、場所は任意。場所を選んだときは、場所の丁目と選んだ丁目が一致しないと保存されない（`app/api/vendor/intention/route.ts:83`）。 **[直接]**
- 既存データは migration `20261127130000` で、場所の丁目から `chome` を埋めている。 **[直接]**
- 「場所の丁目（district）が後で変わる」と、過去の回答の丁目と場所の丁目がずれる。回答側の丁目は保存されたままになる。 **[推定]**

---

## 4. 「読むのに、その機能では書かれていない列」

| 列 | 読む機能 | 書く機能 | 状態 |
|---|---|---|---|
| `market_locations.district` | 地図・マップ編集・出店予定・出店意向 | マップ編集の保存（map-layout RPC）、区画名変更（rename_market_area）、CSV 取り込み（保存経由） | 書かれる経路は1本 |
| `field_shop_locations.chome_id` | 現場登録の編集画面 | 現場登録の丁目保存 | **地図・出店予定は読まない**（不一致 A） |
| `market_locations.official_number` | 地図・出店予定・現場の表示 | マップ編集の保存 | 書く経路は1本 |
| `market_locations.chome_locked` | 地図・マップ編集 | マップ編集の保存 | 書く経路は1本 |
| `market_locations.chome_id` | なし | トリガのみ（district から自動） | **読まれない**（不一致 E） |
| `field_shop_locations.latitude/longitude` | 現場登録 | 現場登録 | **地図は読まない**（不一致 G） |

---

## 5. 確認が必要な点（この調査では決められなかったこと）

1. 現場で聞いた丁目を、地図に反映させる流れが今ないのは意図どおりか（不一致 A）。反映させるなら、マップ編集で確かめてから `district` を書き換える操作が必要。
2. 丁目名の変更（`market_areas`）を、固定の 7 つ以外に広げる予定があるか（不一致 C）。あるなら、検証と表示の固定配列を `market_areas` 読みに置き換える必要がある。
3. 丁目の変換関数を 1 つに統一するか（不一致 B）。少なくとも地図側（完全一致）と出店意向側（緩い）は揃えたい。
4. `official_number` を現場登録からも書くかどうか（不一致 F）。

## 6. 調べた範囲と限界
- 読んだのは `develop` の HEAD（34db407）のコードと migration。本番 DB の実データは見ていない（Yuto の許可なし）。
- 「推定」と書いたもの（不一致 C の保存失敗、不一致 B の表示差、不一致 H の過去回答のずれ）は、コードの流れから推測した。ローカル DB での再現はしていない。
- 手元で確かめたもの: マイグレーションの列定義、各 API の読み書きの先、丁目の変換関数の受け付ける形、`chomes` の seed と `CHOMES` 定数の値の一致。
