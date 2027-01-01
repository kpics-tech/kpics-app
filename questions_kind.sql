-- ================================================================
-- チャットに「アイデア」を追加するための準備
-- ----------------------------------------------------------------
-- Supabase ダッシュボード → SQL Editor に貼り付けて「Run」を1回押してください。
-- （何度実行しても大丈夫です。今ある投稿は消えず、すべて「質問」として残ります）
--
-- 投稿の表（questions）に「種類」の欄を1つ足します。
--   question … 質問    idea … アイデア
-- 見られる人・削除できる人のルールは、今までの質問とまったく同じです。
-- ================================================================

alter table public.questions
  add column if not exists kind text not null default 'question';

alter table public.questions drop constraint if exists questions_kind_check;
alter table public.questions
  add constraint questions_kind_check check (kind in ('question', 'idea'));

create index if not exists questions_kind_created_at_idx
  on public.questions (kind, created_at desc);

notify pgrst, 'reload schema';
