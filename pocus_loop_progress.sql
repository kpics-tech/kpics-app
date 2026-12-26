-- ================================================================
-- POCUS-LOOP：「解いた記録」と「？（分かりにくい）」を保存する表
-- ----------------------------------------------------------------
-- Supabase ダッシュボード → SQL Editor に全部貼り付けて「Run」を1回押してください。
-- （何度実行しても大丈夫です。今ある資料や部員のデータは変わりません）
--
-- 解いた記録：本人だけが見られる
-- 「？」    ：押した「人数」は部員全員に見える。誰が押したかは本人以外には見えない
-- ================================================================

create table if not exists public.loop_answers (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id text not null check (question_id ~ '^[0-9]{2}-[0-9]{2,3}$'),
  choice      smallint not null check (choice between 0 and 3),
  correct     boolean not null,
  answered_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create table if not exists public.loop_unclear (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_id  text not null check (char_length(target_id) between 3 and 40),
  created_at timestamptz not null default now(),
  primary key (user_id, target_id)
);

alter table public.loop_answers enable row level security;
alter table public.loop_unclear enable row level security;

drop policy if exists "loop_answers_own" on public.loop_answers;
create policy "loop_answers_own" on public.loop_answers for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "loop_unclear_own" on public.loop_unclear;
create policy "loop_unclear_own" on public.loop_unclear for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.loop_answers, public.loop_unclear from anon;
grant select, insert, update, delete on public.loop_answers, public.loop_unclear to authenticated;

-- 「？」の人数だけを返す（名前は返さない）
create or replace function public.loop_unclear_counts()
returns table (target_id text, n bigint)
language sql stable security definer set search_path = public
as $$
  select u.target_id, count(*) from public.loop_unclear u
  where auth.uid() is not null
  group by u.target_id;
$$;
revoke all on function public.loop_unclear_counts() from public, anon;
grant execute on function public.loop_unclear_counts() to authenticated;
