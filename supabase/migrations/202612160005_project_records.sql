create table public.project_records(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id) on delete cascade,
 kind text not null check(kind in ('contract','plan','proof')),
 title text not null check(length(trim(title)) between 1 and 180),
 body text not null default '' check(length(body)<=8000),
 amount numeric check(amount>=0 and amount<1e14),warranty date,phase text,
 attachment text check(attachment is null or split_part(attachment,'/',1)=event_id::text),
 updated_at timestamptz not null default now()
);
create index project_records_event on public.project_records(event_id,updated_at desc);
create table public.project_history(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id) on delete cascade,
 actor uuid,actor_name text,source text,action text,label text,created_at timestamptz not null default now()
);
create index project_history_event on public.project_history(event_id,created_at desc);
alter table public.project_records enable row level security;
alter table public.project_history enable row level security;
revoke all on public.project_records,public.project_history from public,anon,authenticated;
grant select,insert,update on public.project_records to authenticated;
grant select on public.project_history to authenticated;
create or replace function public.project_docs_allowed(e uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.project_can_lead(e) and exists(select 1 from public.events where id=e and type='project')
$$;
revoke all on function public.project_docs_allowed(uuid) from public,anon;
grant execute on function public.project_docs_allowed(uuid) to authenticated;
create policy lead_records on public.project_records for all to authenticated using(public.project_docs_allowed(event_id)) with check(public.project_docs_allowed(event_id));
create policy lead_history on public.project_history for select to authenticated using(public.project_docs_allowed(event_id));
create function public.record_version() returns trigger language plpgsql set search_path='' as $$
begin
 if new.event_id<>old.event_id or new.id<>old.id or new.kind<>old.kind then raise exception 'لا يمكن نقل السجل'; end if;
 new.updated_at=clock_timestamp();return new;
end $$;
create trigger record_version before update on public.project_records for each row execute function public.record_version();
create function public.project_activity_log() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; eid uuid;
begin
 if tg_op='UPDATE' and (to_jsonb(old)-'updated_at')=(to_jsonb(new)-'updated_at') then return null; end if;
 item:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 eid:=(item->>'event_id')::uuid;
 if exists(select 1 from public.events where id=eid and type='project') then
 insert into public.project_history(event_id,actor,actor_name,source,action,label)
 values(eid,auth.uid(),(select display_name from public.profiles where id=auth.uid()),coalesce(item->>'kind',tg_table_name),tg_op,left(item->>'title',180));
 end if;
 return null;
end $$;
revoke all on function public.project_activity_log() from public,anon,authenticated;
create trigger log_record after insert or update or delete on public.project_records for each row execute function public.project_activity_log();
create trigger log_task after insert or update or delete on public.project_tasks for each row execute function public.project_activity_log();
create trigger log_expense after insert or update or delete on public.expense_items for each row execute function public.project_activity_log();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('project-docs','project-docs',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create function public.project_path_allowed(path text) returns boolean language sql stable set search_path='' as $$
 select case when split_part(path,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then public.project_docs_allowed(split_part(path,'/',1)::uuid) else false end
$$;
create policy project_files_read on storage.objects for select to authenticated using(bucket_id='project-docs' and public.project_path_allowed(name));
create policy project_files_add on storage.objects for insert to authenticated with check(bucket_id='project-docs' and public.project_path_allowed(name));

