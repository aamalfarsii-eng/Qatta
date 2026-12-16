create table public.trip_notebooks (
 owner uuid not null references auth.users(id) on delete cascade,
 trip text not null, id uuid not null, payload jsonb not null, revision uuid not null,
 primary key(owner,trip,id));
alter table public.trip_notebooks enable row level security;
revoke all on public.trip_notebooks from public,anon,authenticated;
grant select,insert,update(payload,revision) on public.trip_notebooks to authenticated;
create policy own_trip_notebooks on public.trip_notebooks for all to authenticated using(owner=(select auth.uid())) with check(owner=(select auth.uid()));
