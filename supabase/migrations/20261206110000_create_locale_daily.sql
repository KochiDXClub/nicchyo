-- 使われていた言語を「日 × 言語 × 切り替えたか → 件数」で数える locale_daily を追加する（#1069 PR-4）。
--
-- 数える単位は「1 回の訪問（タブ）につき 1 回」。端末が、開いてから 3 分たった時点の言語と、
-- 最初の 3 分の間に言語を切り替えたか（switched）だけを送る。3 分より前に離れた訪問は数えない。
-- 重複の判定は端末の sessionStorage だけで行い、端末を見分ける ID はサーバーへ送らない。ここには件数しか残らない。
-- 件数の絶対値ではなく、言語の割合の目安として使う。
-- 運営だけが見る数字なので、公開用の view は作らない（運営画面は service role で読む）。

create table if not exists public.locale_daily (
  day date not null,
  -- lib/i18n/config.ts の LOCALES と揃える。言語を増やすときは両方を直す
  locale text not null check (locale in ('ja', 'en')),
  switched boolean not null,
  count integer not null default 0,
  primary key (day, locale, switched)
);

-- 直接は誰も読み書きしない（service_role は RLS を通らず、下の関数経由で数える）
alter table public.locale_daily enable row level security;
revoke all on table public.locale_daily from public, anon, authenticated;

-- 1 件数える。日付は日本時間（日曜市の 1 日の区切り）。
-- 関数は既定で PUBLIC が実行できるので、revoke が要る。
create or replace function public.increment_locale_daily(p_locale text, p_switched boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.locale_daily as t (day, locale, switched, count)
  values ((now() at time zone 'Asia/Tokyo')::date, p_locale, p_switched, 1)
  on conflict (day, locale, switched)
  do update set count = t.count + 1;
$$;

revoke execute on function public.increment_locale_daily(text, boolean) from public, anon, authenticated;
grant execute on function public.increment_locale_daily(text, boolean) to service_role;
