-- 近況（vendor_contents）のハートと閲覧数を、来訪者の ID を使わず「日 × 投稿 → 件数」で持つ表を追加する（#1069 判断 G）。
--
-- 背景:
-- content_reactions / content_views は、AI 相談と同じ localStorage の ID（visitor_key）を 1 投稿 1 行で保存している。
-- そのため、相談とハート・閲覧が同じ ID で結び付く。決定（docs/privacy/analytics-phase3-plan.md 判断 G）:
--   - 「押した」「見た」は端末の localStorage に覚え、サーバーには ID を送らない
--   - サーバーは日ごと・投稿ごとの件数だけを持つ。ハートは押すと +1、外すと −1
-- 二重のハートを防ぐのは端末側と API のレート制限だけになる（引き換えとして決定済み）。
--
-- この PR は追加だけ。API・画面の切り替えと、get_reaction_counts / get_view_counts の読み先の変更は後続の PR。
-- 旧表の削除は Phase 3 の旧テーブル削除（計画の 8）にまとめる。
-- 日は日本時間（日曜市の 1 日の区切り）。

-- ── ハート ──────────────────────────────────────────────────────────────
-- count はその日の増減の合計。外したのが押した日より後なら、その日は負になる。
-- 投稿の合計（全日の和）は adjust_content_reaction が 0 未満にしない。
create table if not exists public.content_reaction_daily (
  day date not null,
  vendor_content_id uuid not null references public.vendor_contents (id) on delete cascade,
  count integer not null default 0,
  constraint content_reaction_daily_pkey primary key (day, vendor_content_id)
);

-- 投稿ごとの合計と、vendor_contents の削除時の cascade のため
create index if not exists content_reaction_daily_content_day_idx
  on public.content_reaction_daily (vendor_content_id, day);

-- 出店者は、お店の分析の権限（代表者は常に）がある店舗の投稿の行だけを読む（content_reactions と同じ判定）。
-- 書き込みはどのクライアントのロールにも許さない（下の関数を service_role から呼ぶだけ）。
alter table public.content_reaction_daily enable row level security;
revoke all on table public.content_reaction_daily from public, anon, authenticated;
grant select on table public.content_reaction_daily to authenticated, service_role;

drop policy if exists "vendors can read reactions on own contents" on public.content_reaction_daily;
create policy "vendors can read reactions on own contents"
  on public.content_reaction_daily for select to authenticated
  using (
    exists (
      select 1 from public.vendor_contents vc
      where vc.id = content_reaction_daily.vendor_content_id
        and public.has_shop_permission(vc.vendor_id, 'analytics')
    )
  );

-- ハートを 1 つ足す（p_delta = 1）か外す（p_delta = -1）。戻り値は、その投稿の新しい合計。
-- 合計が 0 のときに外しても何もしない（端末の覚えと食い違っても負にしない）。
-- ID が無いので、誰かが他人の投稿のハートを外し続けて減らすこともできる（引き換えとして決定済み。
-- API 側で外す操作の回数制限を厳しくする）。
-- 同じ投稿への同時の付け外しで合計を読み違えないよう、投稿ごとに順番に処理する。
-- p_at は日付の境目を確かめるため（supabase/checks/content_counts_daily.sql）。API は渡さず now() を使う。
-- 好きな投稿の数を動かせるので、anon / authenticated には決して実行を許さない。
create or replace function public.adjust_content_reaction(
  p_content_id uuid,
  p_delta integer,
  p_at timestamptz default now()
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
begin
  if p_content_id is null then
    raise exception 'p_content_id is required' using errcode = '22023';
  end if;
  if p_delta is null or p_delta not in (1, -1) then
    raise exception 'p_delta must be 1 or -1' using errcode = '22023';
  end if;
  -- 足すのは公開中（status = 'active'）の投稿だけ。外すのは、端末の覚えと揃えるため非表示の投稿でも許す
  if p_delta = 1 and not exists (
    select 1 from public.vendor_contents where id = p_content_id and status = 'active'
  ) then
    raise exception 'content not found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('content_reaction_daily:' || p_content_id::text, 0));

  select coalesce(sum(count), 0)::integer into v_total
  from public.content_reaction_daily
  where vendor_content_id = p_content_id;

  if p_delta = -1 and v_total <= 0 then
    return 0;
  end if;

  insert into public.content_reaction_daily as t (day, vendor_content_id, count)
  values ((p_at at time zone 'Asia/Tokyo')::date, p_content_id, p_delta)
  on conflict on constraint content_reaction_daily_pkey
  do update set count = t.count + p_delta;

  return v_total + p_delta;
end;
$$;

revoke execute on function public.adjust_content_reaction(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.adjust_content_reaction(uuid, integer, timestamptz) to service_role;

-- ── 閲覧数 ──────────────────────────────────────────────────────────────
-- 出店者は投稿の分析（/api/vendor/posts/stats）を service_role 経由で読むので、authenticated には読ませない。
create table if not exists public.content_view_daily (
  day date not null,
  vendor_content_id uuid not null references public.vendor_contents (id) on delete cascade,
  count integer not null default 0,
  constraint content_view_daily_count_check check (count >= 0),
  constraint content_view_daily_pkey primary key (day, vendor_content_id)
);

create index if not exists content_view_daily_content_day_idx
  on public.content_view_daily (vendor_content_id, day);

alter table public.content_view_daily enable row level security;
revoke all on table public.content_view_daily from public, anon, authenticated;
grant select on table public.content_view_daily to service_role;

-- 1 件数える。日は日本時間。p_at の扱いと実行権限は adjust_content_reaction と同じ。
create or replace function public.increment_content_view(
  p_content_id uuid,
  p_at timestamptz default now()
)
returns void
language sql
security definer
set search_path = ''
as $$
  -- 公開中かどうかと、店舗のメンバー自身の閲覧を除くのは API（/api/stories/[id]/views）で判定する。
  -- p_content_id が null なら主キーの not null で断られる
  insert into public.content_view_daily as t (day, vendor_content_id, count)
  values ((p_at at time zone 'Asia/Tokyo')::date, p_content_id, 1)
  on conflict on constraint content_view_daily_pkey
  do update set count = t.count + 1;
$$;

revoke execute on function public.increment_content_view(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.increment_content_view(uuid, timestamptz) to service_role;

-- service_role にも直接の書き込みを許さない（Supabase の既定の権限で付いている）。
-- 書き込みは上の 2 つの関数（所有者の権限で動く）だけにして、ハートの合計を負にしない決まりを外から崩せないようにする。
revoke insert, update, delete, truncate on table public.content_reaction_daily from service_role;
revoke insert, update, delete, truncate on table public.content_view_daily from service_role;
