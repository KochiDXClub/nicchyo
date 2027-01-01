-- 3D スタジオ（nicchyo-3d-studio）から、管理者が区画の実際の位置を記録する入口。
--
-- スタジオは別のサイトで、nicchyo の API（同一オリジンと Cookie が前提）を通れない。
-- そこで、Supabase にログインした本人のトークンでこの関数を呼び、管理者かどうかを DB で確かめる。
-- 位置の検査と追記は record_stall_position に任せ、ここでは認可と操作の記録だけを足す。
-- nicchyo の API（/api/admin/stall-positions）は、これまでどおり record_stall_position を service_role で呼ぶ。
create function public.admin_record_stall_position(p_market uuid, p_location uuid, p_expected bigint,
  p_latitude double precision, p_longitude double precision, p_facing integer, p_method text, p_accuracy double precision)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_email text;
  v_result jsonb;
begin
  -- トークンは、管理者を外しても、ログアウトしても、最大 1 時間使える。位置を書き換える操作なので、
  -- 今のロールと、ログインが続いていることを確かめる。user_metadata は本人が書き換えられるため、見ない
  select u.email into v_email from auth.users u
    join auth.sessions s on s.user_id = u.id and s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
    where u.id = v_actor and u.raw_app_meta_data ->> 'role' = 'admin'
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and (s.not_after is null or s.not_after > now());
  if not found then raise exception '管理者だけが記録できます' using errcode = '42501'; end if;

  v_result := public.record_stall_position(v_actor, p_market, p_location, p_expected, p_latitude, p_longitude, p_facing, p_method, p_accuracy);
  if v_result ->> 'status' = 'ok' then
    -- IP は、ここに届くヘッダーを呼び出し側が偽れるので残さない
    insert into public.admin_audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, target_name, details)
    select v_actor, v_email, 'admin', 'stall_position_record', 'market_location', p_location::text, l.store_number::text,
      format('%s位置（3D スタジオ、誤差約%sm: %s, %s）', case p_method when 'pin' then '3D の街並みの上で指した' else '現地で測った' end,
        p_accuracy, round(p_latitude::numeric, 6), round(p_longitude::numeric, 6))
    from public.market_locations l where l.id = p_location;
  end if;
  return v_result;
end $$;
comment on function public.admin_record_stall_position(uuid, uuid, bigint, double precision, double precision, integer, text, double precision) is
  '管理者が自分のログインで、区画の実際の位置を追記する（3D スタジオ用）。管理者でなければ 42501。';
revoke all on function public.admin_record_stall_position(uuid, uuid, bigint, double precision, double precision, integer, text, double precision)
  from public, anon, service_role;
grant execute on function public.admin_record_stall_position(uuid, uuid, bigint, double precision, double precision, integer, text, double precision)
  to authenticated;
