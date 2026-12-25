-- Migrations Check の空の隔離DB専用。実行権限と強制終了後の再開を確認。
begin;
do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if has_table_privilege(role_name, 'public.shop_translation_runs', 'select,insert,update,delete')
      or has_function_privilege(role_name, 'public.begin_shop_translation(text)', 'execute')
      or has_function_privilege(role_name, 'public.finish_shop_translation(uuid,text,integer,integer)', 'execute') then
      raise exception '% に翻訳履歴の権限がある', role_name;
    end if;
  end loop;
end $$;

set local role service_role;
do $$
declare
  first_id uuid;
  next_id uuid;
begin
  first_id := public.begin_shop_translation('scheduled');
  begin
    perform public.begin_shop_translation('manual');
    raise exception '定期実行中に手動実行が開始された';
  exception when unique_violation then null;
  end;
  perform public.finish_shop_translation(first_id, 'partial', 3, 1);
  if not exists (select from public.shop_translation_runs
      where id = first_id and status = 'partial' and translated = 3 and failed = 1) then
    raise exception '部分成功の記録が不一致';
  end if;

  first_id := public.begin_shop_translation('scheduled');
  perform public.finish_shop_translation(first_id, 'failed', 0, 0);
  first_id := public.begin_shop_translation('scheduled');
  update public.shop_translation_runs set started_at = now() - interval '11 minutes' where id = first_id;
  next_id := public.begin_shop_translation('scheduled');
  if not exists (select from public.shop_translation_runs where id = first_id and status = 'interrupted') then
    raise exception '強制終了した実行の回収に失敗';
  end if;
  begin
    perform public.finish_shop_translation(first_id, 'succeeded', 0, 0);
    raise exception '古い実行が完了できた';
  exception when raise_exception then
    if sqlerrm <> 'translation run is no longer active' then raise; end if;
  end;
  perform public.finish_shop_translation(next_id, 'succeeded', 2, 0);
  if public.begin_shop_translation('scheduled') is not null then
    raise exception '同日に成功した定期実行が重複した';
  end if;
  next_id := public.begin_shop_translation('manual');
  perform public.finish_shop_translation(next_id, 'succeeded', 1, 0);
end $$;
rollback;
