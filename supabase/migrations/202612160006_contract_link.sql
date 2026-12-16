alter table public.project_records add column contractor text check(length(contractor)<=160);
alter table public.project_records add constraint record_project_key unique(event_id,id);
alter table public.expense_items add column contract_id uuid;
alter table public.expense_items add constraint expense_project_contract foreign key(event_id,contract_id) references public.project_records(event_id,id) on delete no action deferrable initially deferred;
create index expense_contract_index on public.expense_items(event_id,contract_id) where contract_id is not null;
create function public.validate_contract_link() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.contract_id is not null and not exists(select 1 from public.project_records where id=new.contract_id and event_id=new.event_id and kind='contract') then raise exception 'عقد غير صالح لهذا المشروع'; end if;
 return new;
end $$;
revoke all on function public.validate_contract_link() from public,anon,authenticated;
create trigger validate_contract_link before insert or update of contract_id,event_id on public.expense_items for each row when(new.contract_id is not null) execute function public.validate_contract_link();
