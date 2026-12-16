begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('hasba-archive','hasba-archive',false,50331648,array['application/octet-stream']);
create policy "hasba owner reads backup" on storage.objects for select to authenticated
using (bucket_id='hasba-archive' and name=(select auth.uid())::text||'/bills.hsb');
create policy "hasba owner creates backup" on storage.objects for insert to authenticated
with check (bucket_id='hasba-archive' and name=(select auth.uid())::text||'/bills.hsb');
create policy "hasba owner replaces backup" on storage.objects for update to authenticated
using (bucket_id='hasba-archive' and name=(select auth.uid())::text||'/bills.hsb')
with check (bucket_id='hasba-archive' and name=(select auth.uid())::text||'/bills.hsb');
create policy "hasba owner removes backup" on storage.objects for delete to authenticated
using (bucket_id='hasba-archive' and name=(select auth.uid())::text||'/bills.hsb');
create function public.hasba_archive_ready() returns boolean language sql stable security invoker
set search_path='' as $$ select auth.uid() is not null $$;
revoke all on function public.hasba_archive_ready() from public;
grant execute on function public.hasba_archive_ready() to authenticated;
commit;
