-- Existing posts keep the 31-day public window. Only a newly submitted,
-- explicitly opted-in post with a verified occurrence gets the archive window.
alter table public.vendor_contents
  add column archive_opted_in boolean not null default false,
  add constraint vendor_contents_archive_asset_check
    check (
      not archive_opted_in
      or (
        market_id is not null and market_date is not null
        and image_url is not distinct from ('/api/stories/media/' || id::text)
      )
    );

-- Keep the consent and the archive's source and expiry bound to the original
-- occurrence. Moderation and the map's unrelated display expiry can still change.
create function public.keep_story_archive_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.archive_opted_in is distinct from new.archive_opted_in
    or (old.archive_opted_in and
        (new.id, new.vendor_id, new.market_id, new.market_date, new.image_url)
        is distinct from (old.id, old.vendor_id, old.market_id, old.market_date, old.image_url))
  then
    raise exception '投稿後はアーカイブの同意と対象を変更できません' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.keep_story_archive_identity() from public, anon, authenticated;
create trigger keep_story_archive_identity
  before update on public.vendor_contents
  for each row execute function public.keep_story_archive_identity();

create or replace function public.guard_vendor_contents_moderation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;
  -- 運営 API は service_role で書くが、キー未設定時は運営本人のセッションで書く（createAdminClient() ?? supabase）
  if current_user = 'authenticated' and (select public.is_operator()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'active';
    new.created_at := now();
    return new;
  end if;

  -- Let a posting member withdraw only their own opted-in post. Keep
  -- reactivation and all other moderation changes reserved for operators.
  if current_user = 'authenticated'
    and old.archive_opted_in and old.status = 'active' and new.status = 'hidden'
    and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status')
    and public.has_shop_permission(old.vendor_id, 'post')
  then
    return new;
  end if;

  if new.status is distinct from old.status
     or new.created_at is distinct from old.created_at then
    raise exception '近況の公開状態と投稿日時は運営だけが変更できます'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function public.guard_vendor_contents_moderation() is
  '同意済み投稿の本人による取り下げのみ許可し、再公開と投稿日時の変更は運営に限定する。';

-- The anniversary starts at midnight JST. PostgreSQL clamps a leap-day
-- anniversary to February 28 in a non-leap year. Reuse for feed RLS and counts.
create function public.story_post_in_public_window(
  p_archive_opted_in boolean, p_market_date date, p_created_at timestamptz, p_now timestamptz
)
returns boolean
language sql stable
set search_path = ''
as $$
  select case when p_archive_opted_in
    then (p_now at time zone 'Asia/Tokyo')::date < (p_market_date + interval '1 year')::date
    else p_created_at > p_now - interval '31 days'
  end;
$$;
revoke all on function public.story_post_in_public_window(boolean, date, timestamptz, timestamptz) from public;
grant execute on function public.story_post_in_public_window(boolean, date, timestamptz, timestamptz)
  to anon, authenticated, service_role;

alter policy "public can read active contents" on public.vendor_contents
  using (
    status = 'active'
    and vendor_id in (select v.id from public.vendors v where v.listing_status = 'allowed')
    and (market_id is null or market_id in (select m.id from public.markets m where m.is_public))
    and public.story_post_in_public_window(archive_opted_in, market_date, created_at, now())
  );

create or replace function public.count_story_occurrence_posts(p_from date, p_to date)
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
    and public.story_post_in_public_window(c.archive_opted_in, c.market_date, c.created_at, now())
  group by c.market_id, c.market_date;
$$;
revoke all on function public.count_story_occurrence_posts(date, date) from public, anon, authenticated;
grant execute on function public.count_story_occurrence_posts(date, date) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-archive-images', 'story-archive-images', false, 2097152, array['image/webp', 'image/jpeg', 'image/png']);

-- Use the same post permission as vendor_contents. The object name must be an
-- exact pair of UUIDs. Only unsaved uploads are eligible for member cleanup.
create function public.can_manage_story_archive_object(p_name text, p_orphan_only boolean)
returns boolean
language plpgsql stable
set search_path = ''
as $$
declare
  v_vendor uuid;
  v_content uuid;
begin
  if p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_vendor := split_part(p_name, '/', 1)::uuid;
  v_content := split_part(p_name, '/', 2)::uuid;
  if not coalesce(public.has_shop_permission(v_vendor, 'post'), false) then
    return false;
  end if;
  return not p_orphan_only or not exists (
    select 1 from public.vendor_contents c
    where c.id = v_content and c.vendor_id = v_vendor and c.archive_opted_in
  );
end;
$$;
revoke all on function public.can_manage_story_archive_object(text, boolean) from public, anon;
grant execute on function public.can_manage_story_archive_object(text, boolean) to authenticated;

create policy "archive photo upload by post members"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'story-archive-images' and public.can_manage_story_archive_object(name, false));

-- The Storage API needs SELECT while deleting. Do not grant ordinary reads,
-- signed downloads or listings to anon or authenticated users.
create policy "archive photo orphan selection for cleanup"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'story-archive-images'
    and storage.allow_any_operation(array['storage.object.delete', 'storage.object.delete_many'])
    and public.can_manage_story_archive_object(name, true)
  );

create policy "archive photo orphan deletion by post members"
  on storage.objects for delete to authenticated
  using (bucket_id = 'story-archive-images' and public.can_manage_story_archive_object(name, true));

-- Keep these restrictions even if a generic Storage policy is added later.
create policy "archive photos are not anonymously selectable"
  on storage.objects as restrictive for select to anon
  using (bucket_id <> 'story-archive-images');

create policy "archive photo direct reads are limited to cleanup"
  on storage.objects as restrictive for select to authenticated
  using (
    bucket_id <> 'story-archive-images'
    or (
      storage.allow_any_operation(array['storage.object.delete', 'storage.object.delete_many'])
      and public.can_manage_story_archive_object(name, true)
    )
  );

create policy "archive photos cannot be overwritten by clients"
  on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'story-archive-images')
  with check (bucket_id <> 'story-archive-images');
