-- AI相談ログ（ai_consult_logs）に、出店者への外部キーと保存期間を付ける（#1503）。
--
-- 1. store_id を text から uuid にして、vendors(id) への外部キーを付ける。
--    これまで store_id は店舗の uuid を文字にしただけの text で、外部キーが無かった。
--    店舗を消しても、その店を指す store_id が残っていた（指す先の無い行）。
--    on delete set null にする（行ごと消さない）。管理画面の月の相談件数（intent_category の集計）は
--    店舗が消えても変わらないようにしたいため。店舗を消した後の行は store_id が null で
--    is_recommendation = true のまま残るので、「店舗を紹介しない一般の相談」（is_recommendation = false）とは区別できる。
--
--    手順（store_knowledge と同じ）: 列を使うポリシーを消す → 型を変える → ポリシーを作り直す → 外部キーを付ける。
--    型を変える前に、uuid として読めない値と、もう無い店舗を指す値を null にする（上の on delete set null と同じ扱い）。
--
-- 2. purge_expired_personal_data() に、ai_consult_logs の保存期間を足す。
--    visitor_key（ブラウザごとのランダムな識別子）を持つ行が、期限なく残っていた。
--    - visitor_key は 90 日で null にする。同じ人の相談を結びつける値で、どこからも読まれていない
--      （出店者の画面・管理画面の解析・CSV 出力のどれも使わない）。長く持つほど、1 人の 1 年分の相談の
--      ことば・種類・時刻がつながってしまうので、短く切る。#1518 から新しい行には書いていないので、
--      これはそれより前に書かれた行に残っている分を消すためのもの
--    - 行は 365 日で消す。意図分類・キーワード・場所の区分は、日曜市の季節ごとの比べ（去年の同じ時期）に使えるので、
--      識別子を外したうえで 1 年残す。管理画面の CSV 出力（最大 365 日）とも揃う
--    最新定義（20261117100000_purge_product_search_logs.sql）に 2 つ足しただけで、
--    既存の処理は 1 つも変えていない（lib/privacy/purgeMigration.test.ts で確かめている）。
--
-- 影響しないもの:
--   - アプリの書き込み（app/api/grandma/ask/handler.ts）は、店舗の uuid か null だけを入れている
--   - アプリの読み取り（analyticsService.ts / helpChatStats.server.ts）は .eq("store_id", 店舗の uuid)。uuid の列でもそのまま動く
--   - 列単位の SELECT 権限（20261117160000）は型を変えても残る。念のため store_id には付け直す
--
-- 破壊的な文・不可逆な処理（docs/RELEASE.md §4.2 に記載）:
--   - UPDATE: uuid として読めない store_id・もう無い店舗を指す store_id を null にする
--   - DROP POLICY: "vendors can read own store logs" を消して、同じ内容（uuid どうしの比較）で作り直す
--   - 適用後の最初の定期実行（pg_cron）で、90 日より前の相談ログの visitor_key が null になり、
--     365 日より前の相談ログが行ごと削除される
-- 2 回流しても同じ結果になる（型の変更と外部キーは、済んでいれば飛ばす）。

-- ── 1. store_id → vendors(id) の外部キー ─────────────────────────────────

do $$
begin
  if (
    select data_type from information_schema.columns
    where table_schema = 'public' and table_name = 'ai_consult_logs' and column_name = 'store_id'
  ) = 'text' then
    -- uuid として読めない値は、指す店舗が無いのと同じなので null にする
    update public.ai_consult_logs
       set store_id = null
     where store_id is not null
       and store_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

    -- 型を変える列をポリシーが使っていると alter table が止まるので、先に消す
    drop policy if exists "vendors can read own store logs" on public.ai_consult_logs;

    alter table public.ai_consult_logs
      alter column store_id type uuid using store_id::uuid;
  end if;
end;
$$;

-- 出店者は、analytics 権限を持つお店のログだけ読める（20261003100100 と同じ内容。比較を uuid どうしにした）
drop policy if exists "vendors can read own store logs" on public.ai_consult_logs;
create policy "vendors can read own store logs"
  on public.ai_consult_logs for select to authenticated
  using (
    exists (
      select 1 from public.vendors v
      where v.id = ai_consult_logs.store_id
        and public.has_shop_permission(v.id, 'analytics')
    )
  );

grant select (store_id) on public.ai_consult_logs to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ai_consult_logs'::regclass
      and conname = 'ai_consult_logs_store_id_fkey'
  ) then
    -- もう無い店舗を指す値は null にする（外部キーの on delete set null と同じ扱い）
    update public.ai_consult_logs l
       set store_id = null
     where l.store_id is not null
       and not exists (select 1 from public.vendors v where v.id = l.store_id);

    alter table public.ai_consult_logs
      add constraint ai_consult_logs_store_id_fkey
      foreign key (store_id) references public.vendors(id) on delete set null;
  end if;
end;
$$;

-- ── 2. 保存期間（識別子は 90 日・行は 365 日） ─────────────────────────────

create or replace function public.purge_expired_personal_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin

  -- 不正利用ブロック: 解除済みのものは90日で識別子をNULL化（履歴行は残す）
  update public.ai_abuse_blocks
     set ip_address = null,
         visitor_key = null
   where is_active = false
     and (ip_address is not null or visitor_key is not null)
     and created_at < now() - interval '90 days';

  -- 不正利用イベントログ: 90日で行ごと削除
  delete from public.ai_abuse_events
   where created_at < now() - interval '90 days';

  -- 管理者監査ログ: 監査証跡は残しつつIPのみ365日でNULL化
  update public.admin_audit_logs
     set ip_address = null
   where ip_address is not null
     and created_at < now() - interval '365 days';

  -- 問い合わせ: 対応完了から90日で氏名・メールをNULL化
  update public.inquiries
     set email = null,
         name = null
   where status in ('resolved', 'closed')
     and (email is not null or name is not null)
     and updated_at < now() - interval '90 days';

  -- 問い合わせ: 未対応のまま放置された行も、作成から365日で氏名・メールをNULL化
  update public.inquiries
     set email = null,
         name = null
   where (email is not null or name is not null)
     and created_at < now() - interval '365 days';

  -- 通報: 対応完了から90日で通報者メールをNULL化
  update public.reports
     set reporter_email = null
   where status in ('resolved', 'dismissed')
     and reporter_email is not null
     and updated_at < now() - interval '90 days';

  -- 通報: 未対応のまま放置された行も、作成から365日で通報者メールと自由記述をNULL化
  update public.reports
     set reporter_email = null,
         details = null
   where (reporter_email is not null or details is not null)
     and created_at < now() - interval '365 days';

  -- AI相談への評価: 質問文・回答文・コメントは180日でNULL化（👍👎の評価と日時は残す）
  update public.ai_consult_feedback
     set question_text = null,
         turn_text = null,
         comment = null
   where (question_text is not null or turn_text is not null or comment is not null)
     and created_at < now() - interval '180 days';

  -- 来訪者ユニーク判定台帳: 重複判定に使うのは当日分だけなので過去分を削除
  -- （日別の来訪者数の履歴は web_visitor_stats に確定値として残る）
  delete from public.web_visitor_daily_uniques
   where visit_date < (now() at time zone 'Asia/Tokyo')::date;

  -- 出店者の相談（にちよさん）: 案内の改善に使うのは直近の分だけなので、180日で行ごと削除
  delete from public.vendor_help_logs
   where created_at < now() - interval '180 days';

  -- 検索ログ: 生の検索語に名前や電話番号が入りうるので、90日で行ごと削除（#923）
  delete from public.product_search_logs
   where searched_at < now() - interval '90 days';

  -- AI相談ログ: 同じ人の相談を結びつける visitor_key は90日でNULL化（どこからも読まれていない）（#1503）
  update public.ai_consult_logs
     set visitor_key = null
   where visitor_key is not null
     and consulted_at < now() - interval '90 days';

  -- AI相談ログ: 識別子を外した行は、季節ごとの比べに使うので365日で行ごと削除（#1503）
  delete from public.ai_consult_logs
   where consulted_at < now() - interval '365 days';

  -- ページ解析: 日次サマリーへ集計してから、生ログを35日で削除
  perform public.aggregate_web_page_daily_summaries();
  delete from public.web_page_analytics
   where visit_date < (now() at time zone 'Asia/Tokyo')::date - 35;
end;
$$;

-- create or replace は既存の権限を引き継ぐが、念のため直接実行できないことを明示する
revoke execute on function public.purge_expired_personal_data() from public;
revoke execute on function public.purge_expired_personal_data() from anon;
revoke execute on function public.purge_expired_personal_data() from authenticated;
