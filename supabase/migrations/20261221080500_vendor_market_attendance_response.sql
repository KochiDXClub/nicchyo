-- 明示的な「出店しない」も保存する。既存の確認行はすべて肯定回答として維持。
alter table public.vendor_market_attendance
  add column will_attend boolean not null default true;

-- 編集は同じ開催回の行を更新し、取り消しによる削除は行わない。
revoke delete on table public.vendor_market_attendance from service_role;
grant update on table public.vendor_market_attendance to service_role;
