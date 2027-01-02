-- ================================================================
-- 真・BASIC講座（構想中）：「解いた記録」と「改善案・質問」を保存する表
-- ----------------------------------------------------------------
-- Supabase ダッシュボード → SQL Editor に全部貼り付けて「Run」を1回押してください。
-- （何度実行しても大丈夫です。今ある資料や部員のデータは変わりません）
--
-- 解いた記録：本人だけが見られる。解くたびに1行ふえ、前の記録は消えない
-- 質問      ：部員全員に見える
-- 改善案    ：送った本人と、コアメンバー・先生だけに見える
-- 匿名      ：画面には名前を出さない（誰が送ったかの記録は、Supabaseの中には残る）
-- ================================================================

create table if not exists public.basic_answers (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id text not null check (question_id ~ '^[0-9]{1,2}-[0-9]{1,3}$'),
  choice      smallint not null check (choice between 0 and 3),
  correct     boolean not null,
  unsure      boolean not null default false,
  mode        text not null check (mode in ('quiz','test','review')),
  answered_at timestamptz not null default now()
);
create index if not exists basic_answers_user on public.basic_answers (user_id, answered_at);

create table if not exists public.basic_voice (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id      text not null check (card_id ~ '^[0-9]{1,2}-[0-9]{1,3}$'),
  kind         text not null check (kind in ('idea','ask')),
  body         text not null check (char_length(btrim(body)) between 1 and 500),
  is_anonymous boolean not null default false,
  place        text check (char_length(place) <= 200),
  done         boolean not null default false,
  created_at   timestamptz not null default now()
);

alter table public.basic_answers enable row level security;
alter table public.basic_voice   enable row level security;

drop policy if exists "basic_answers_select_own" on public.basic_answers;
create policy "basic_answers_select_own" on public.basic_answers for select to authenticated using (user_id = auth.uid());
drop policy if exists "basic_answers_insert_own" on public.basic_answers;
create policy "basic_answers_insert_own" on public.basic_answers for insert to authenticated with check (user_id = auth.uid());

-- 表を直接見られるのは自分の分だけ。ほかの人の分は、下の basic_voice_list() が名前をかくして返す
drop policy if exists "basic_voice_select_own" on public.basic_voice;
create policy "basic_voice_select_own" on public.basic_voice for select to authenticated using (user_id = auth.uid());
drop policy if exists "basic_voice_insert_own" on public.basic_voice;
create policy "basic_voice_insert_own" on public.basic_voice for insert to authenticated with check (user_id = auth.uid() and done = false);
drop policy if exists "basic_voice_delete_own" on public.basic_voice;
create policy "basic_voice_delete_own" on public.basic_voice for delete to authenticated using (user_id = auth.uid());

revoke all on public.basic_answers, public.basic_voice from anon, authenticated;
grant select, insert on public.basic_answers to authenticated;
grant select, insert, delete on public.basic_voice to authenticated;

create or replace function public.basic_is_staff()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and (p.is_core_member or p.is_teacher));
$$;

create or replace function public.basic_voice_list()
returns table (id uuid, card_id text, kind text, body text, place text, done boolean, created_at timestamptz, mine boolean, author text)
language sql stable security definer set search_path = public
as $$
  select v.id, v.card_id, v.kind, v.body,
         case when v.user_id = auth.uid() or public.basic_is_staff() then v.place end,
         v.done, v.created_at, v.user_id = auth.uid(),
         case when v.is_anonymous then null else coalesce(p.name, '部員') end
  from public.basic_voice v
  left join public.profiles p on p.id = v.user_id
  where auth.uid() is not null
    and (v.kind = 'ask' or v.user_id = auth.uid() or public.basic_is_staff())
  order by v.created_at;
$$;

create or replace function public.basic_voice_done(p_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.basic_is_staff() then raise exception 'コアメンバーと先生だけが変更できます'; end if;
  update public.basic_voice set done = p_done where id = p_id;
end;
$$;

revoke all on function public.basic_is_staff(), public.basic_voice_list(), public.basic_voice_done(uuid, boolean) from public, anon;
grant execute on function public.basic_is_staff(), public.basic_voice_list(), public.basic_voice_done(uuid, boolean) to authenticated;
