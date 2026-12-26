-- ================================================================
-- 「指導医監修」を記録する表
-- ----------------------------------------------------------------
-- Supabase ダッシュボード → SQL Editor に貼り付けて「Run」を1回押してください。
-- （何度実行しても大丈夫です。今ある資料や部員のデータは変わりません）
--
-- 見られる人    ：ログインしている部員全員
-- 記録・取消できる人：コアメンバー、先生、その資料を投稿した人
-- ================================================================

create table if not exists public.content_supervisions (
  target_key     text primary key,                         -- どの資料か
  doctor_name    text not null check (char_length(btrim(doctor_name)) between 1 and 40),
  supervised_on  date not null,                            -- 監修した日
  marked_by      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  marked_by_name text,                                     -- 記録した人
  created_at     timestamptz not null default now()
);

-- この人は、この資料の監修を記録してよいか
create or replace function public.can_mark_supervision(key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and (p.is_core_member or p.is_teacher)
  ) or exists (
    select 1 from public.content_files f
    where key = 'file:' || f.storage_path
      and f.uploaded_by::text = auth.uid()::text
  );
$$;
revoke all on function public.can_mark_supervision(text) from public, anon;
grant execute on function public.can_mark_supervision(text) to authenticated;

alter table public.content_supervisions enable row level security;

drop policy if exists "supervisions_select" on public.content_supervisions;
create policy "supervisions_select" on public.content_supervisions
  for select to authenticated using (true);

drop policy if exists "supervisions_insert" on public.content_supervisions;
create policy "supervisions_insert" on public.content_supervisions
  for insert to authenticated
  with check (marked_by = auth.uid() and public.can_mark_supervision(target_key));

drop policy if exists "supervisions_delete" on public.content_supervisions;
create policy "supervisions_delete" on public.content_supervisions
  for delete to authenticated using (public.can_mark_supervision(target_key));

revoke all on public.content_supervisions from anon;
grant select, insert, delete on public.content_supervisions to authenticated;
