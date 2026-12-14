-- 通常開催には market_days が無い。市と開催日の組を保存し、既存の投稿は両方 NULL のまま。
-- 管理画面では市を物理削除せず非公開にする。削除で過去の投稿や開催回との関係が失われないよう FK は NO ACTION。
alter table public.vendor_contents
  add column market_id uuid references public.markets(id),
  add column market_date date,
  add constraint vendor_contents_market_pair_check
    check ((market_id is null) = (market_date is null));

create index vendor_contents_market_date_feed_idx
  on public.vendor_contents (market_id, market_date, created_at desc, id desc)
  where status = 'active' and image_url is not null;

-- 公開カレンダーと同じデータから開催を解決する。日付の例外があれば曜日に優先する。
-- 一覧と投稿の検証はこの関数を共有する。週次の開催行を作る必要はない。
-- 日付の差の上限 62 は件数 RPC および lib/story/occurrences.ts と揃える。
create function public.story_market_occurrences(p_from date, p_to date)
returns table (market_id uuid, market_slug text, market_name text, market_date date, status text, note text)
language sql stable
set search_path = ''
as $$
  select m.id, m.slug, m.name, p_from + d.n, coalesce(md.status, 'open'), md.note
  from public.markets m
  cross join pg_catalog.generate_series(0, case when p_to - p_from between 0 and 62 then p_to - p_from else -1 end) d(n)
  left join public.market_days md on md.market_id = m.id and md.market_date = p_from + d.n
  where m.is_public
    and (md.market_date is not null or extract(dow from p_from + d.n)::int = m.weekday)
  order by p_from + d.n, m.id;
$$;

revoke all on function public.story_market_occurrences(date, date) from public, anon, authenticated;
grant execute on function public.story_market_occurrences(date, date) to service_role;

create function public.check_content_market_occurrence()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  today_jst date := (now() at time zone 'Asia/Tokyo')::date;
begin
  -- 過去になった開催の投稿を運営が非公開にする操作は妨げない。
  if tg_op = 'UPDATE' then
    if (new.market_id, new.market_date) is not distinct from (old.market_id, old.market_date) then
      return new;
    end if;
  end if;
  if new.market_id is null and new.market_date is null then return new; end if;
  if new.market_date is null or new.market_date not between today_jst and today_jst + 27
    or not exists (
      select 1 from public.story_market_occurrences(new.market_date, new.market_date) r
      where r.market_id = new.market_id and r.status in ('open', 'special')
    )
  then
    raise exception '公開されている今後の開催回を選び直してください' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.check_content_market_occurrence() from public, anon, authenticated;
create trigger check_content_market_occurrence
  before insert or update of market_id, market_date on public.vendor_contents
  for each row execute function public.check_content_market_occurrence();

-- 店舗メンバーの読み書きポリシーおよび地図の expires_at 判定は維持する。
alter policy "public can read active contents" on public.vendor_contents
  using (
    created_at > now() - interval '31 days'
    and status = 'active'
    and vendor_id in (select id from public.vendors where listing_status = 'allowed')
    and (market_id is null or market_id in (select id from public.markets where is_public))
  );

-- 画面のために本文を全件転送せず、公開条件を明示した件数のみを返す。
create function public.count_story_occurrence_posts(p_from date, p_to date)
returns table (market_id uuid, market_date date, post_count bigint)
language sql stable
set search_path = ''
as $$
  select c.market_id, c.market_date, count(*)
  from public.vendor_contents c
  join public.vendors v on v.id = c.vendor_id and v.listing_status = 'allowed'
  join public.markets m on m.id = c.market_id and m.is_public
  where c.market_date between p_from and p_to
    and p_to - p_from between 0 and 62
    and c.status = 'active' and c.image_url is not null
    and c.created_at > now() - interval '31 days'
  group by c.market_id, c.market_date;
$$;
revoke all on function public.count_story_occurrence_posts(date, date) from public, anon, authenticated;
grant execute on function public.count_story_occurrence_posts(date, date) to service_role;
