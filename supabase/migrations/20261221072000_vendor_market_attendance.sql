-- 出店者による開催回の申告。配置・営業中の観測・休み登録とは別に保持する。
create table public.vendor_market_attendance (
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  market_id uuid not null references public.markets(id) on delete cascade,
  market_date date not null,
  confirmed_at timestamptz not null default now(),
  primary key (vendor_id, market_id, market_date),
  constraint vendor_market_attendance_window check (
    (confirmed_at at time zone 'Asia/Tokyo')::date between market_date - 1 and market_date
  )
);

create index vendor_market_attendance_market_id_idx on public.vendor_market_attendance (market_id);

alter table public.vendor_market_attendance enable row level security;
revoke all on table public.vendor_market_attendance from public, anon, authenticated, service_role;
grant select, insert, delete on table public.vendor_market_attendance to service_role;
