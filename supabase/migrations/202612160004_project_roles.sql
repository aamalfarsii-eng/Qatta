create or replace function public.project_role(e uuid) returns text language sql stable security definer set search_path=public as $$
 select case when auth.uid() is null then null
 when exists(select 1 from public.events where id=e and owner_id=auth.uid()) then 'owner'
 else (select case when p.access='view' then 'viewer' else coalesce(p.project_role,'viewer') end
 from public.event_participants p where p.event_id=e and
 (p.profile_id=auth.uid() or (p.profile_id is null and p.phone_normalized=public.current_phone()))
 order by (p.profile_id is not null) desc,p.created_at limit 1) end
$$;
create or replace function public.can_edit_event(e uuid) returns boolean language sql stable security definer set search_path=public as $$
 select auth.uid() is not null and case when exists(select 1 from public.events where id=e and type='project') then public.project_can_lead(e)
 else exists(select 1 from public.events where id=e and owner_id=auth.uid()) or exists(
 select 1 from public.event_participants p where p.event_id=e and p.access='edit' and coalesce(p.project_role,'manager')<>'viewer'
 and (p.profile_id=auth.uid() or (p.phone_normalized is not null and p.phone_normalized=public.current_phone()))) end
$$;
alter policy project_tasks_select on public.project_tasks using (
 public.is_event_member(event_id) and (public.project_role(event_id) in ('owner','manager','supervisor','viewer')
 or (assignee_participant_id is not null and public.participant_is_me(assignee_participant_id))));
create or replace function public.check_task_scope() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then return new; end if;
 if new.event_id is distinct from old.event_id then raise exception 'لا يمكن نقل المهمة بين المشاريع'; end if;
 if not public.project_can_manage(old.event_id) and (
 old.status='done' or new.assignee_participant_id is distinct from old.assignee_participant_id or new.title is distinct from old.title or new.phase_id is distinct from old.phase_id or new.section_id is distinct from old.section_id or new.due_date is distinct from old.due_date or new.start_date is distinct from old.start_date or new.approved_by is distinct from old.approved_by or new.done_at is distinct from old.done_at)
 then raise exception 'هذا التعديل يتطلب مشرف المشروع'; end if;
 return new;
end $$;
revoke all on function public.check_task_scope() from public,anon,authenticated;
create trigger check_task_scope before update on public.project_tasks for each row execute function public.check_task_scope();
