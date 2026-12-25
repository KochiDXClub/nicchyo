-- 現場登録の紐づけ先（出店位置のマーカー）。店番の直接入力をやめ、マーカーの選択に置き換える（段階1: 書く側を増やす）。
-- market_locations の行を消したら紐づけだけ外す（現場の記録は残す）。
alter table public.field_shop_locations
  add column if not exists marker_id uuid
  references public.market_locations (id) on delete set null;

create index if not exists field_shop_locations_marker_id_idx
  on public.field_shop_locations (marker_id)
  where marker_id is not null;

comment on column public.field_shop_locations.marker_id is
  '現場登録の紐づけ先のマーカー（market_locations.id）。店番は、このマーカーの店番を写したもの';
