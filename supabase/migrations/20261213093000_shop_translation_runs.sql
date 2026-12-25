-- 定期・手動を通じて翻訳バッチは同時に1件。店舗情報や翻訳本文は記録しない。
create table public.shop_translation_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('manual', 'scheduled')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'partial', 'failed', 'interrupted')),
  translated integer check (translated >= 0),
  failed integer check (failed >= 0),
  check ((status = 'running') = (finished_at is null))
);
create unique index shop_translation_one_running
  on public.shop_translation_runs (status) where status = 'running';
-- 成功済みの日の再配信で次の30店舗を意図せず処理しない。
create unique index shop_translation_scheduled_day
  on public.shop_translation_runs (((started_at at time zone 'Asia/Tokyo')::date))
  where source = 'scheduled' and status in ('running', 'succeeded');

alter table public.shop_translation_runs enable row level security;
revoke all on public.shop_translation_runs from public, anon, authenticated, service_role;
grant select, insert, update on public.shop_translation_runs to service_role;

create function public.begin_shop_translation(p_source text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  run_id uuid;
begin
  -- Vercel の実行上限は5分。強制終了で残った行だけを次の開始時に回収する。
  update public.shop_translation_runs set status = 'interrupted', finished_at = now()
    where status = 'running' and started_at < now() - interval '10 minutes';

  -- 同じ日の定期実行でも、実行中なら手動と同じく 409。成功後の再配信だけ null。
  insert into public.shop_translation_runs (source) values (p_source)
    returning id into run_id;
  return run_id;
exception when unique_violation then
  if p_source = 'scheduled' and exists (
    select 1 from public.shop_translation_runs
    where source = 'scheduled' and status = 'succeeded'
      and (started_at at time zone 'Asia/Tokyo')::date = (now() at time zone 'Asia/Tokyo')::date
  ) then
    return null;
  end if;
  raise;
end $$;

create function public.finish_shop_translation(
  p_run_id uuid, p_status text, p_translated integer, p_failed integer
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.shop_translation_runs
    set status = p_status, translated = p_translated, failed = p_failed, finished_at = now()
    where id = p_run_id and status = 'running';
  if not found then
    raise exception 'translation run is no longer active';
  end if;
end $$;

revoke execute on function public.begin_shop_translation(text),
  public.finish_shop_translation(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.begin_shop_translation(text),
  public.finish_shop_translation(uuid, text, integer, integer) to service_role;
