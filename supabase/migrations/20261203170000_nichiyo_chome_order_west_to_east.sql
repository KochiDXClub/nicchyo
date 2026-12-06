-- 日曜市の丁目の並び順（sort_order）を、西から東（六→七→五→四→三→二→一）にそろえる。
-- 地図編集の区画の並びは、固定の丁目の一覧をやめて、市の丁目の sort_order から読むようにしたため（PR-4）。
-- 丁目の名前（label）は変えない。並びだけを変える。管理画面からは丁目ごとに並べ替えられる。
update public.market_areas as a
set sort_order = v.sort_order
from (
  values
    ('六丁目', 1),
    ('七丁目', 2),
    ('五丁目', 3),
    ('四丁目', 4),
    ('三丁目', 5),
    ('二丁目', 6),
    ('一丁目', 7)
) as v(label, sort_order)
where a.label = v.label
  and a.market_id = (select id from public.markets where slug = 'nichiyo');
