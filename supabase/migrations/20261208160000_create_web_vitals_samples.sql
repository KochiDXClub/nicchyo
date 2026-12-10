-- 表示速度（Web Vitals）の自前計測（#1353 の Vercel Speed Insights の代わり）
--
-- 1 行 = 1 回のページ表示（ブラウザが pagehide / 非表示になった時点でまとめて送る）。
-- 値が取れなかった指標は null。個人を識別する ID は持たない（IP・端末 ID なし）。
--
-- 権限: RLS を有効にし、ポリシーは置かない。書き込み・読み取りは service role
-- （app/api/analytics/web-vitals、管理画面）だけが行う。anon / authenticated からは見えない。
--
-- 集計は service role だけが実行できる関数で行う（p75 は percentile_cont）。
-- 計測は来訪者単位の抽出（サンプリング）で行うので、1 行には使った割合（sample_rate）を入れる。
-- 集計の estimated は「件数 ÷ 割合」の推定値（行ごとに 1 / sample_rate を足す）。
-- 保存期間は web_vitals_purge で消す。定期実行（cron）は pg_cron があるときだけ設定する。

create table if not exists web_vitals_samples (
  id bigserial primary key,
  measured_on date not null,
  path text not null check (char_length(path) between 1 and 512),
  lcp_ms double precision check (lcp_ms is null or (lcp_ms >= 0 and lcp_ms <= 60000)),
  inp_ms double precision check (inp_ms is null or (inp_ms >= 0 and inp_ms <= 60000)),
  fcp_ms double precision check (fcp_ms is null or (fcp_ms >= 0 and fcp_ms <= 60000)),
  ttfb_ms double precision check (ttfb_ms is null or (ttfb_ms >= 0 and ttfb_ms <= 60000)),
  cls double precision check (cls is null or (cls >= 0 and cls <= 10)),
  sample_rate double precision not null check (sample_rate > 0 and sample_rate <= 1),
  created_at timestamptz not null default now(),
  check (
    lcp_ms is not null or inp_ms is not null or fcp_ms is not null
    or ttfb_ms is not null or cls is not null
  )
);

create index if not exists web_vitals_samples_measured_on_idx
on web_vitals_samples (measured_on desc);

create index if not exists web_vitals_samples_path_idx
on web_vitals_samples (measured_on, path);

alter table web_vitals_samples enable row level security;

revoke all on web_vitals_samples from anon, authenticated;

-- 指標ごとの件数・推定件数・p75（Google の評価は p75 で行うため）
drop function if exists public.web_vitals_summary(date, date);
create or replace function public.web_vitals_summary(p_from date, p_to date)
returns table (metric text, samples bigint, estimated double precision, p75 double precision)
language sql
stable
set search_path = public
as $$
  select
    v.metric,
    count(v.value),
    sum(1.0 / s.sample_rate),
    percentile_cont(0.75) within group (order by v.value)
  from web_vitals_samples s
  cross join lateral (values
    ('LCP', s.lcp_ms),
    ('INP', s.inp_ms),
    ('FCP', s.fcp_ms),
    ('TTFB', s.ttfb_ms),
    ('CLS', s.cls)
  ) as v(metric, value)
  where s.measured_on between p_from and p_to
    and v.value is not null
  group by v.metric;
$$;

-- 表示回数の多いパスごとの p75（上位 p_limit 件）
drop function if exists public.web_vitals_by_path(date, date, int);
create or replace function public.web_vitals_by_path(p_from date, p_to date, p_limit int default 20)
returns table (path text, metric text, samples bigint, estimated double precision, p75 double precision)
language sql
stable
set search_path = public
as $$
  with top_paths as (
    select s.path
    from web_vitals_samples s
    where s.measured_on between p_from and p_to
    group by s.path
    order by count(*) desc, s.path
    limit greatest(p_limit, 1)
  )
  select
    s.path,
    v.metric,
    count(v.value),
    sum(1.0 / s.sample_rate),
    percentile_cont(0.75) within group (order by v.value)
  from web_vitals_samples s
  join top_paths t on t.path = s.path
  cross join lateral (values
    ('LCP', s.lcp_ms),
    ('INP', s.inp_ms),
    ('FCP', s.fcp_ms),
    ('TTFB', s.ttfb_ms),
    ('CLS', s.cls)
  ) as v(metric, value)
  where s.measured_on between p_from and p_to
    and v.value is not null
  group by s.path, v.metric;
$$;

-- 保存期間を過ぎた行を消す。消した件数を返す（180 日より古い表示記録を削除）
create or replace function public.web_vitals_purge(p_keep_days int default 180)
returns bigint
language plpgsql
set search_path = public
as $$
declare
  deleted_count bigint;
begin
  delete from web_vitals_samples
  where measured_on < (current_date - greatest(p_keep_days, 1));
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.web_vitals_summary(date, date) from public, anon, authenticated;
revoke all on function public.web_vitals_by_path(date, date, int) from public, anon, authenticated;
revoke all on function public.web_vitals_purge(int) from public, anon, authenticated;
grant execute on function public.web_vitals_summary(date, date) to service_role;
grant execute on function public.web_vitals_by_path(date, date, int) to service_role;
grant execute on function public.web_vitals_purge(int) to service_role;

-- 保存期間の削除を毎日 1 回動かす（pg_cron が使えるとき）。
-- 個人データの削除（purge_expired_personal_data）とは別ジョブにして、そちらの定義を変えない。
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'web-vitals-purge',
      '20 18 * * *',
      'select public.web_vitals_purge(180)'
    );
  else
    raise notice 'pg_cron is not available; run public.web_vitals_purge(180) manually or via an external scheduler';
  end if;
end $$;
