-- 同じ訪問（タブ）で続けて開かれた 2 つのお店を「週 × 出店者の組 → 件数」で数える shop_pair_weekly を追加する（#1069 PR-5）。
-- 後で「この店を見た人はこの店も見ています」に使う。
--
-- 方針:
--   - 訪問の中で開いた順番の全体は残さない。続けて開いた 2 店の組だけを、件数として足す。
--   - キーは店番号ではなく出店者（vendor_id）。書き込む API（POST /api/analytics/shop-view）が
--     閲覧と同じ判定で出店者を決めてから呼ぶ。
--   - 順番は区別しない組にする（vendor_a < vendor_b）。同じ出店者どうしは数えない。
--   - 週は日本時間の月曜始まり。日曜市はその週の最後の日になる。
--   - 件数が少ない組は、特定の 1 人の見て回り方が見えてしまうので、公開用の view では
--     analytics_publish_min_count() に届いた組だけを出す。

create table if not exists public.shop_pair_weekly (
  week date not null,
  vendor_a uuid not null references public.vendors (id) on delete cascade,
  vendor_b uuid not null references public.vendors (id) on delete cascade,
  count integer not null default 0,
  constraint shop_pair_weekly_order_check check (vendor_a < vendor_b),
  constraint shop_pair_weekly_pkey primary key (week, vendor_a, vendor_b)
);

-- vendors の削除時の cascade のため（主キーの先頭は week なので、どちらの列にも効かない）
create index if not exists shop_pair_weekly_vendor_a_idx on public.shop_pair_weekly (vendor_a);
create index if not exists shop_pair_weekly_vendor_b_idx on public.shop_pair_weekly (vendor_b);

-- 直接は誰も読み書きしない（service_role は RLS を通らず、下の関数と view 経由で使う）
alter table public.shop_pair_weekly enable row level security;
revoke all on table public.shop_pair_weekly from public, anon, authenticated;

-- 1 組数える。2 つの出店者は順番を問わず、小さい方を vendor_a にする。同じなら何もしない。
-- p_at は週の境目を確かめるため（supabase/checks/shop_pair_weekly.sql）。API は渡さず now() を使う。
-- 関数は既定で PUBLIC が実行できるので、revoke が要る。
create or replace function public.increment_shop_pair_weekly(
  p_vendor_x uuid,
  p_vendor_y uuid,
  p_at timestamptz default now()
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.shop_pair_weekly as t (week, vendor_a, vendor_b, count)
  select
    date_trunc('week', p_at at time zone 'Asia/Tokyo')::date,
    least(p_vendor_x, p_vendor_y),
    greatest(p_vendor_x, p_vendor_y),
    1
  where p_vendor_x is distinct from p_vendor_y
  on conflict on constraint shop_pair_weekly_pkey
  do update set count = t.count + 1;
$$;

revoke execute on function public.increment_shop_pair_weekly(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.increment_shop_pair_weekly(uuid, uuid, timestamptz) to service_role;

-- 公開してよい組だけの view（件数が基準に届かない組は出さない）。
-- 今は読み手がいない。「この店も見ています」の PR で使う。
create or replace view public.shop_pair_weekly_public
with (security_invoker = true) as
select week, vendor_a, vendor_b, count
from public.shop_pair_weekly
where count >= public.analytics_publish_min_count();

revoke all on table public.shop_pair_weekly_public from public, anon, authenticated;
grant select on table public.shop_pair_weekly_public to service_role;
