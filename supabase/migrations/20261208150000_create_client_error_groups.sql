-- 来訪者のブラウザで起きた JS エラーを、「日 × 同じエラー（fingerprint）→ 件数 + 見本1件」で残す。
--
-- 1件ごとの記録は残さない。同じエラーは1行にまとめ、件数と、最新の見本（メッセージ・スタック・
-- 直前の操作・ページ）だけ持つ。端末や人を見分ける ID・IP は持たない。
-- 見本の中身は、サーバー（lib/observability/clientError.ts）で URL のクエリ・メール・長い数字を伏せたもの。
-- 運営だけが見る（運営画面は service role で読む）。保存は 90 日で、新しい種類が増えたときに古い行を消す。
-- 入口は公開（ログイン不要）なので、行数に上限を付ける: 1 日に 500 種類まで。超えた日は新しい種類を
-- 挿入せず（既存の種類の件数の加算は続ける）、90 日で最大 4.5 万行に収まる。

create table if not exists public.client_error_groups (
  day date not null,
  fingerprint text not null,
  kind text not null check (kind in ('error', 'unhandledrejection')),
  message text not null,
  source text,
  line integer,
  column_no integer,
  path text,
  count integer not null default 0,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  -- 最新の見本: { stack, breadcrumbs, env }。サーバーで整形済みの小さな JSON
  sample jsonb not null default '{}'::jsonb,
  primary key (day, fingerprint)
);

create index if not exists client_error_groups_day_idx on public.client_error_groups (day desc);

alter table public.client_error_groups enable row level security;
revoke all on table public.client_error_groups from public, anon, authenticated;

-- 1件（または p_count 件ぶん）を数える。日付は日本時間。
-- 関数は既定で PUBLIC が実行できるので、revoke が要る。
create or replace function public.record_client_error(
  p_fingerprint text,
  p_kind text,
  p_message text,
  p_source text,
  p_line integer,
  p_column integer,
  p_path text,
  p_sample jsonb,
  p_count integer default 1
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Tokyo')::date;
  v_inserted boolean;
  v_max_groups_per_day constant integer := 500;
begin
  -- 新しい種類（その日まだ無い fingerprint）は、その日の種類数が上限未満のときだけ入れる
  if not exists (
    select 1 from public.client_error_groups where day = v_day and fingerprint = p_fingerprint
  ) and (
    select count(*) from public.client_error_groups where day = v_day
  ) >= v_max_groups_per_day then
    return;
  end if;

  insert into public.client_error_groups as t
    (day, fingerprint, kind, message, source, line, column_no, path, count, sample)
  values
    (v_day, p_fingerprint, p_kind, p_message, p_source, p_line, p_column, p_path, greatest(p_count, 1), p_sample)
  on conflict (day, fingerprint)
  do update set
    count = t.count + greatest(p_count, 1),
    last_seen = now(),
    sample = p_sample,
    path = coalesce(p_path, t.path)
  returning (xmax = 0) into v_inserted;

  -- 新しい種類が出たときだけ、90 日より古い行を消す（毎回は走らせない）
  if v_inserted then
    delete from public.client_error_groups where day < v_day - 90;
  end if;
end;
$$;

revoke execute on function public.record_client_error(text, text, text, text, integer, integer, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.record_client_error(text, text, text, text, integer, integer, text, jsonb, integer) to service_role;
