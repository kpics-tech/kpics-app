-- =====================================================================
-- 資料PDF（content_files ＋ Storage の content-pdfs）の削除ルール
--   削除できるのは「コアメンバー・先生・アップロードした本人」だけ
--
-- 使い方：Supabase → SQL Editor にこのファイルを丸ごと貼り付けて「Run」。
-- 何回実行しても同じ結果になります（前のルールを消してから作り直します）。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 一覧テーブル content_files
-- ---------------------------------------------------------------------
alter table public.content_files enable row level security;

-- 今ある「削除」「書き換え」のルールをいったん全部はずす
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'content_files'
      and cmd in ('DELETE', 'UPDATE')
  loop
    execute format('drop policy %I on public.content_files', p.policyname);
  end loop;
end $$;

-- 削除：本人・コアメンバー・先生だけ
create policy "content_files_delete_owner_or_core"
  on public.content_files for delete to authenticated
  using (
    uploaded_by = auth.uid()
    or exists (select 1 from public.profiles p
               where p.id = auth.uid() and (p.is_core_member or p.is_teacher))
  );

-- 書き換え：コアメンバー・先生だけ
-- （「投稿者」欄を自分に書き換えてから消す、という抜け道をふさぐ）
create policy "content_files_update_core"
  on public.content_files for update to authenticated
  using (exists (select 1 from public.profiles p
                 where p.id = auth.uid() and (p.is_core_member or p.is_teacher)))
  with check (exists (select 1 from public.profiles p
                      where p.id = auth.uid() and (p.is_core_member or p.is_teacher)));

-- 追加するとき、「投稿者」欄は必ずログイン中の本人にする
-- （他人の名前で追加して、その人に消せなくさせる…を防ぐ）
create or replace function public.content_files_force_uploader()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.uploaded_by := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists aa_content_files_force_uploader on public.content_files;
create trigger aa_content_files_force_uploader
  before insert on public.content_files
  for each row execute function public.content_files_force_uploader();

-- ---------------------------------------------------------------------
-- 2) ファイル本体（Storage の content-pdfs バケット）
-- ---------------------------------------------------------------------
-- content-pdfs に関する「削除」「書き換え」のルールをいったん全部はずす
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('DELETE', 'UPDATE')
      and (coalesce(qual, '') ilike '%content-pdfs%' or coalesce(with_check, '') ilike '%content-pdfs%')
  loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

-- 削除：アップロードした本人・コアメンバー・先生だけ
create policy "content_pdfs_delete_owner_or_core"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'content-pdfs'
    and (
      owner_id = auth.uid()::text
      or exists (select 1 from public.profiles p
                 where p.id = auth.uid() and (p.is_core_member or p.is_teacher))
    )
  );

-- 上書き：コアメンバー・先生だけ（アプリ自体は上書きを使っていない）
create policy "content_pdfs_update_core"
  on storage.objects for update to authenticated
  using (bucket_id = 'content-pdfs'
         and exists (select 1 from public.profiles p
                     where p.id = auth.uid() and (p.is_core_member or p.is_teacher)))
  with check (bucket_id = 'content-pdfs'
              and exists (select 1 from public.profiles p
                          where p.id = auth.uid() and (p.is_core_member or p.is_teacher)));

-- ---------------------------------------------------------------------
-- 3) 確認：いま残っているルールの一覧
--    ・cmd が ALL のルールが出てきたら要注意（削除も許してしまうので知らせてください）
-- ---------------------------------------------------------------------
select schemaname, tablename, policyname, cmd
from pg_policies
where (schemaname = 'public' and tablename = 'content_files')
   or (schemaname = 'storage' and tablename = 'objects'
       and (coalesce(qual, '') ilike '%content-pdfs%' or coalesce(with_check, '') ilike '%content-pdfs%'))
order by tablename, cmd, policyname;
