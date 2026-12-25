-- vendors.must_change_password を削除する（DB設計の見直し・その2）。
--
-- 「初回ログイン時にパスワードを変えさせる」ための列だったが、アプリ（develop / main とも）はどこからも読まない。
-- 書いていたのは一括作成スクリプト（scripts/）だけで、本番では全行が true のまま意味を持っていない。
--
-- この列は、出店者が自分の行の値を書き換えられないよう prevent_vendor_privilege_escalation
-- （20260807120000）のトリガー関数で守っていた。列を消すと関数が存在しない列を参照して
-- vendors の INSERT / UPDATE がすべて失敗するので、先に関数から参照を外してから列を消す。
-- role の保護（変更の拒否・INSERT 時の 'vendor' への強制）はそのまま残す。
--
-- 後方互換: アプリは列を読み書きしないので、旧コード（main）でもそのまま動く。
-- 破壊的な文: DROP COLUMN。docs/RELEASE.md §4.2 に記載。

create or replace function public.prevent_vendor_privilege_escalation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- サーバー側 API（service_role）と DB 管理者は従来どおり変更できる
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- role は入力値を信用せず、既定値に強制する
    new.role := 'vendor';
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'vendors.role は変更できません'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

alter table public.vendors drop column if exists must_change_password;
