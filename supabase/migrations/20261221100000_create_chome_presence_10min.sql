-- 丁目ごとの混み具合を「10 分枠 × 丁目 → 件数」で数える chome_presence_10min を追加する（#1069 PR-8）。
-- 前提と守るルールは docs/privacy/location-analytics-self-assessment.md。
--
-- 数える単位は「端末 1 台につき 10 分に多くて 1 回」。端末が、位置情報の許可を得ているときだけ、
-- 端末の中で求めた丁目の区分（1〜7 / outside / unknown）だけを送る。緯度・経度・端末の ID は受け取らない。
-- 重複の判定は端末の sessionStorage だけで行い、ここには件数しか残らない。
-- 数字は「位置の許可をした方の端末が送った件数」で、来場者数ではない。

create table if not exists public.chome_presence_10min (
  slot timestamptz not null,
  area public.analytics_area not null,
  count integer not null default 0,
  constraint chome_presence_10min_pkey primary key (slot, area)
);

-- 来訪者・一般ユーザーは読み書きできない。service_role も書き込みは下の関数だけを使う。
-- SELECT は、呼んだ人の権限で動く view（security_invoker）を service_role が読むために要る。
alter table public.chome_presence_10min enable row level security;
revoke all on table public.chome_presence_10min from public, anon, authenticated;
grant select on table public.chome_presence_10min to service_role;

-- 1 件数える。時刻は 10 分の始まりに切り捨てる。
-- p_at は枠の境目を確かめるため（supabase/checks/chome_presence_10min.sql）。API は渡さず now() を使う。
-- 関数は既定で PUBLIC が実行できるので、revoke が要る。
create or replace function public.increment_chome_presence_10min(
  p_area text,
  p_at timestamptz default now()
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.chome_presence_10min as t (slot, area, count)
  values (date_bin('10 minutes', p_at, '2000-01-01 00:00:00+00'::timestamptz), p_area, 1)
  on conflict on constraint chome_presence_10min_pkey
  do update set count = t.count + 1;
$$;

revoke execute on function public.increment_chome_presence_10min(text, timestamptz) from public, anon, authenticated;
grant execute on function public.increment_chome_presence_10min(text, timestamptz) to service_role;

-- 公開してよい行だけの view（件数が基準に届かない行は出さない）。今は読み手がいない。
-- 位置の件数なので、共通の基準を下げても 10 より下の行は出さない（自己評価の 7 章）。
create or replace view public.chome_presence_10min_public
with (security_invoker = true) as
select slot, area, count
from public.chome_presence_10min
where count >= greatest(public.analytics_publish_min_count(), 10);

revoke all on table public.chome_presence_10min_public from public, anon, authenticated;
grant select on table public.chome_presence_10min_public to service_role;

-- 公開の基準に届かない行を、保存期間（90 日）を過ぎたら消す。消した件数を返す。
-- 件数の少ない行は、ほかの記録と突き合わせると 1 人の居場所になりうるので、長く持たない。
create or replace function public.purge_chome_presence_10min(p_keep_days integer default 90)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count bigint;
begin
  delete from public.chome_presence_10min
  where slot < now() - make_interval(days => greatest(p_keep_days, 1))
    and count < greatest(public.analytics_publish_min_count(), 10);
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke execute on function public.purge_chome_presence_10min(integer) from public, anon, authenticated;
grant execute on function public.purge_chome_presence_10min(integer) to service_role;

-- 毎日 1 回動かす（pg_cron が使えるとき）。個人データの削除（purge_expired_personal_data）とは別ジョブにする。
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'chome-presence-purge',
      '25 18 * * *',
      'select public.purge_chome_presence_10min(90)'
    );
  else
    raise notice 'pg_cron is not available; run public.purge_chome_presence_10min(90) manually or via an external scheduler';
  end if;
end $$;
