-- ============================================================
-- المرحلة الثالثة: المشاريع — المهام وأدوار الفريق
-- إضافة فقط: جدول جديد وعمود جديد ودوال مساعدة. لا حذف ولا تعديل لبيانات موجودة.
-- المراحل والأقسام تبقى داخل events.project_phases (jsonb) كما هي.
-- ============================================================

-- دور العضو في المشروع. فارغ = مدير (السلوك القديم قبل الأدوار)
alter table public.event_participants add column if not exists project_role text
  check (project_role is null or project_role in ('manager', 'supervisor', 'contractor', 'worker', 'viewer'));

create table if not exists public.project_tasks (
  id                      uuid primary key default gen_random_uuid(),
  event_id                uuid not null references public.events (id) on delete cascade,
  phase_id                text,
  section_id              text,
  title                   text not null check (length(title) between 1 and 200),
  status                  text not null default 'pending' check (status in ('pending', 'active', 'review', 'done', 'paused')),
  pause_reason            text,
  assignee_participant_id uuid references public.event_participants (id) on delete set null,
  start_date              date,
  due_date                date,
  done_at                 timestamptz,
  approved_by             text,
  checklist               jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  notes                   text,
  sort                    integer not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists project_tasks_event_idx on public.project_tasks (event_id);
create index if not exists project_tasks_assignee_idx on public.project_tasks (assignee_participant_id);
create trigger project_tasks_touch before update on public.project_tasks for each row execute function public.touch_updated_at();

-- دوري في المشروع: owner للمالك، ودور المشارك أو manager إن كان فارغاً، وnull لغير الأعضاء
create or replace function public.project_role(e uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    when exists (select 1 from public.events where id = e and owner_id = auth.uid()) then 'owner'
    else (
      select coalesce(p.project_role, 'manager') from public.event_participants p
      where p.event_id = e
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
      order by p.created_at limit 1
    )
  end
$$;

create or replace function public.project_can_manage(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.project_role(e) in ('owner', 'manager', 'supervisor'), false)
$$;

create or replace function public.project_can_lead(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.project_role(e) in ('owner', 'manager'), false)
$$;

-- هل المشارك هو أنا؟ (للمنفّذ يحدّث مهمته)
create or replace function public.participant_is_me(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.event_participants p
    where p.id = pid
      and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
  )
$$;

revoke execute on function public.project_role(uuid), public.project_can_manage(uuid), public.project_can_lead(uuid), public.participant_is_me(uuid) from public, anon;
grant execute on function public.project_role(uuid), public.project_can_manage(uuid), public.project_can_lead(uuid), public.participant_is_me(uuid) to authenticated;

alter table public.project_tasks enable row level security;

create policy project_tasks_select on public.project_tasks for select to authenticated
  using (public.is_event_member(event_id));
create policy project_tasks_insert on public.project_tasks for insert to authenticated
  with check (public.project_can_manage(event_id));
create policy project_tasks_update on public.project_tasks for update to authenticated
  using (public.project_can_manage(event_id) or (assignee_participant_id is not null and public.participant_is_me(assignee_participant_id) and public.project_role(event_id) <> 'viewer'))
  with check (public.project_can_manage(event_id) or (assignee_participant_id is not null and public.participant_is_me(assignee_participant_id) and public.project_role(event_id) <> 'viewer'));
create policy project_tasks_delete on public.project_tasks for delete to authenticated
  using (public.project_can_manage(event_id));

-- المنفّذ لا يعتمد مهمته بنفسه: «انتهت» يضعها المشرف فما فوق فقط
create or replace function public.guard_task_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done')
     and not public.project_can_manage(new.event_id) then
    raise exception 'الاعتماد للمشرف أو المدير' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger project_tasks_guard_done before insert or update on public.project_tasks
  for each row execute function public.guard_task_done();

-- تغيير الأدوار للمالك والمدير فقط
create or replace function public.guard_project_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (tg_op = 'INSERT' and new.project_role is not null and not public.project_can_lead(new.event_id))
     or (tg_op = 'UPDATE' and new.project_role is distinct from old.project_role and not public.project_can_lead(new.event_id)) then
    raise exception 'تغيير الأدوار للمالك أو مدير المشروع' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger event_participants_guard_role before insert or update on public.event_participants
  for each row execute function public.guard_project_role();

revoke execute on function public.guard_task_done(), public.guard_project_role() from public, anon, authenticated;

-- الصلاحيات على الجدول الجديد (والصفوف تحكمها السياسات أعلاه)
grant select, insert, update, delete on public.project_tasks to authenticated;
