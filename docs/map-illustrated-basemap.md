# 周辺街区のイラスト地図

OpenFreeMap のベクター背景で、建物の輪郭と短い影、拡大時の斜線、
緑地の樹冠風パターン、水面の色を調整する。樹冠風の模様は樹木の実際の位置を示さない。
新しいライブラリや地理データは不要。市場の道・屋台・目印・操作は変えない。

- 管理画面の「背景地図」が `vector-openfreemap` なら既定で適用する。既存の背景地図の選択自体は変更しないため、ラスター設定の環境は従来どおり。
- 比較: `/map?mapFlags=basemap:vector-openfreemap,illustratedBasemap:on` と `/map?mapFlags=basemap:vector-openfreemap,illustratedBasemap:off`。
- 切り戻し: 管理画面で「イラスト調のベクター背景」を無効にする。ベクター背景の種類は変えずに元の描画に戻る。

描画色は `lib/theme/illustrated-basemap-colors.json` を共通トークンとして使い、
MapLibre・Canvas と Tailwind の `market-map.illustrated` で同じ値を参照する。
