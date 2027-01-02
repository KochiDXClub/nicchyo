-- 3D スタジオの編集画面で、出店予定が一度も設定されていない場所を目立たせるための読み取り。
--
-- 予定の表は service_role だけが読める。表を広く開ける代わりに、場所の id だけを、今も管理者の本人に返す。
-- 予定は、出店予定管理で設定した繰り返し（取り消し・終了したものも含む）と、日付ごとの指定（休み・解除したものも含む）。
-- 店を場所に登録しただけのとき、旧配置（location_assignments）だけのときは、予定を設定していないものとして返す。
create function public.admin_unscheduled_market_places(p_market uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_live_admin();
  -- 行で返すと、PostgREST の行数の上限で黙って切れるため、1 つの配列にする
  return (select coalesce(jsonb_agg(l.id order by l.id), '[]') from public.market_locations l
    where l.market_id = p_market
      and not exists (select 1 from public.market_place_memberships m
        join public.market_place_schedule_rules r on r.membership_id = m.id where m.location_id = l.id)
      and not exists (select 1 from public.market_place_schedule_overrides o where o.location_id = l.id));
end $$;
comment on function public.admin_unscheduled_market_places(uuid) is
  '出店予定が一度も設定されていない出店場所の id（3D スタジオ用）。管理者でなければ 42501。';
revoke all on function public.admin_unscheduled_market_places(uuid) from public, anon, service_role;
grant execute on function public.admin_unscheduled_market_places(uuid) to authenticated;
