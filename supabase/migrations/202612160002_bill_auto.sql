begin;
create table public.bill_secrets (
 owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 secret text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
alter table public.bill_secrets enable row level security;
revoke all on public.bill_secrets from public,anon,authenticated;
grant select,insert(owner) on public.bill_secrets to authenticated;
create policy "read own archive secret" on public.bill_secrets for select to authenticated using (owner=(select auth.uid()));
create policy "initialize own archive secret" on public.bill_secrets for insert to authenticated with check(owner=(select auth.uid()));
create policy "read own bill versions" on storage.objects for select to authenticated
using (bucket_id='hasba-archive' and name like ((select auth.uid())::text||'/auto/%'));
create policy "append own bill versions" on storage.objects for insert to authenticated
with check(bucket_id='hasba-archive' and name like ((select auth.uid())::text||'/auto/%') and split_part(name,'/',3) ~ '^[0-9]{4}-[A-Z0-9]{7}-[0-9]{10,15}\.(hsb|del)$' and array_length(string_to_array(name,'/'),1)=3);
create policy "retire own bill versions" on storage.objects for delete to authenticated
using (bucket_id='hasba-archive' and name like ((select auth.uid())::text||'/auto/%'));
commit;
