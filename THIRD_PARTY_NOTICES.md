# 他者の素材とライセンス（Third-party notices）

nicchyo が使っている他者の地図・データ・フォント・アイコンと、そのライセンスです。
ここにあるものは nicchyo の [MIT ライセンス](LICENSE) や [CC BY 4.0](LICENSE-CONTENT.md) の対象ではなく、
それぞれの条件に従います。

## 地図データ

| 素材 | 使っている場所 | ライセンス・条件 | 表示 |
|---|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | 背景地図の元データ、歩行者ネットワーク（`lib/guide/data/kochi-walk-network.json`） | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。表示が必要。OSM から作ったデータを配るときは ODbL で配る | `© OpenStreetMap contributors` |

## 地図タイル

| 素材 | 使っている場所 | ライセンス・条件 | 表示 |
|---|---|---|---|
| [CARTO basemaps](https://carto.com/basemaps/)（Voyager） | ラスター背景（`raster-carto`、いまの既定） | [CARTO の利用条件](https://carto.com/legal/basemap-terms/) に従う。CARTO と OpenStreetMap の表示が必要 | `© OpenStreetMap contributors © CARTO`（地図右下に自動で出る） |
| [OpenFreeMap](https://openfreemap.org/)（Positron） | ベクター背景（`vector-openfreemap`）、文字のグリフ | OpenFreeMap 自体は MIT。OpenMapTiles と OpenStreetMap の表示が必要 | `OpenFreeMap © OpenMapTiles Data from OpenStreetMap`（地図右下に自動で出る） |

地図の表示は MapLibre の表示欄（`attributionControl`）が出しています。消したり隠したりしないでください。

## フォント

| 素材 | 使っている場所 | ライセンス | 著作権表示 |
|---|---|---|---|
| [Mochiy Pop One](https://fonts.google.com/specimen/Mochiy+Pop+One)（FONTDASU） | サイトの見出し（`next/font/google` で取り込み） | [SIL Open Font License 1.1](https://openfontlicense.org/) | Copyright 2020 The MochiyPop Project Authors |
| [Yusei Magic](https://fonts.google.com/specimen/Yusei+Magic)（Tanukizamurai） | トップページの手書き風のひとこと（`next/font/google` で取り込み） | [SIL Open Font License 1.1](https://openfontlicense.org/) | Copyright 2020 The Yusei Magic Project Authors |

## アイコン・ライブラリ

| 素材 | 使っている場所 | ライセンス |
|---|---|---|
| [Lucide](https://lucide.dev/)（`lucide-react`） | 画面のアイコン | ISC |
| [MapLibre GL JS](https://maplibre.org/)（`maplibre-gl`） | 地図の描画 | BSD-3-Clause |

ほかの npm パッケージは、それぞれのライセンスに従います（`package.json` と各パッケージの LICENSE を参照）。
