-- ================================================================
-- カレンダーの出席者一覧を「学年ごとに色分け」するための関数
-- ----------------------------------------------------------------
-- Supabase ダッシュボード → SQL Editor に貼り付けて「Run」を1回押してください。
-- （何度実行しても大丈夫です）
--
-- 内容：ログイン中の部員が、出席者の「学年」だけを読めるようにする。
--       名前・メールなど、学年以外の情報は返しません。
--       get_regional_flags（地域枠・県民枠の印）と同じ考え方です。
-- ================================================================

create or replace function public.get_member_years(ids uuid[])
returns table (id uuid, year text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.year::text
  from public.profiles p
  where p.id = any(ids)
    and auth.uid() is not null;   -- ログインしている人だけ
$$;

-- ログインしていない人（anon）には使わせない
revoke all on function public.get_member_years(uuid[]) from public, anon;
grant execute on function public.get_member_years(uuid[]) to authenticated;
