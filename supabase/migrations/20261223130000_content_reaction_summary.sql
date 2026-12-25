-- 出店者の「自分の投稿がもらったハート（合計・この 1 週間）」を、ID なしの日ごとの件数から出す view を追加する（#1069 判断 G）。
--
-- これまでは content_reactions の行数を数えていた（count: exact）。content_reaction_daily は日 × 投稿の行なので、
-- 行を読んでクライアントで足すと PostgREST の行数の上限で頭打ちになりうる。DB で足して 1 行で返す。
-- security_invoker なので、読む人には content_reaction_daily の RLS（お店の分析の権限がある店舗の投稿だけ）がそのまま効く。
-- 「この 1 週間」は日本時間の今日を含む 7 日。日ごとの増減の合計なので、外した数が多い週は負になりうる。0 に丸める。

create or replace view public.content_reaction_summary
with (security_invoker = true) as
select
  greatest(coalesce(sum(count), 0), 0)::int as total,
  greatest(
    coalesce(sum(count) filter (where day >= (now() at time zone 'Asia/Tokyo')::date - 6), 0),
    0
  )::int as this_week
from public.content_reaction_daily;

revoke all on table public.content_reaction_summary from public, anon, authenticated;
grant select on table public.content_reaction_summary to authenticated, service_role;
