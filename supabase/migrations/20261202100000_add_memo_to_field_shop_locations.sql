-- 現場登録の自由記述メモ。現地で聞いたことを書き留める欄で、地図には反映しない。
-- 読み書きは既存の field_shop_locations と同じく service_role のみ（API から）。
alter table public.field_shop_locations
  add column if not exists memo text
  check (memo is null or char_length(memo) <= 2000);

comment on column public.field_shop_locations.memo is
  '現場登録の自由記述メモ（地図には反映しない。service_role のみ）';
