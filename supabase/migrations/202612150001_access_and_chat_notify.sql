-- ============================================================
-- صلاحية كل مشارك (تعديل أو مشاهدة فقط) + إشعار لكل رسالة في المحادثة
-- إضافة فقط: عمود جديد افتراضه «تعديل» فما يتغير شي على الموجودين.
-- ============================================================

alter table public.event_participants
  add column if not exists access text not null default 'edit' check (access in ('edit', 'view'));

-- هل أقدر أعدّل الحدث؟ المالك، أو مشارك صلاحيته «تعديل» (والمشاهد في المشاريع لا)
create or replace function public.can_edit_event(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e and p.access = 'edit' and coalesce(p.project_role, 'manager') <> 'viewer'
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$$;
revoke execute on function public.can_edit_event(uuid) from public, anon;
grant execute on function public.can_edit_event(uuid) to authenticated;

-- تغيير الصلاحية للمالك أو المدير فقط، وغيرهم يضيف المشارك بصلاحية التعديل الافتراضية
create or replace function public.guard_participant_access() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.can_announce(new.event_id) then return new; end if;
  if tg_op = 'INSERT' then
    new.access := 'edit';
  else
    -- غير صاحب الحدث ما يغيّر الصلاحية، نرجعها كما كانت بدون ما نوقف الحفظ
    new.access := old.access;
  end if;
  return new;
end $$;
revoke execute on function public.guard_participant_access() from public, anon, authenticated;
drop trigger if exists event_participants_access_guard on public.event_participants;
create trigger event_participants_access_guard before insert or update on public.event_participants
  for each row execute function public.guard_participant_access();

-- السياسات: القراءة لكل الأعضاء، والكتابة لمن صلاحيته تعديل
do $$
declare t text;
begin
  foreach t in array array['event_participants', 'expense_items', 'budget_categories', 'expense_splits', 'settlements'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_all', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_event_member(event_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_edit_event(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_edit_event(event_id)) with check (public.can_edit_event(event_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_edit_event(event_id))', t || '_delete', t);
  end loop;
end $$;

drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (owner_id = auth.uid() or public.can_edit_event(id));

-- ------------------------------------------------------------
-- المحادثة: كل رسالة جديدة توصل لكل الأعضاء ما عدا كاتبها
-- (المُشار له يوصله «أشار لك»، والإعلان «إعلان»، والباقي «رسالة جديدة»)
-- ------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'mention', 'announcement', 'comment', 'suggestion', 'suggestion_status', 'feedback_status'));

create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; snippet text; item text; mentioned uuid[];
begin
  select name into ev from public.events where id = new.event_id;
  snippet := left(new.body, 140);
  if new.item_id is not null then
    select title into item from public.expense_items where id = new.item_id;
  end if;

  if tg_op = 'UPDATE' then
    -- تثبيت رسالة قديمة كإعلان
    if new.pinned and not old.pinned then
      insert into public.notifications (user_id, kind, title, body, event_id, item_id)
      select m, 'announcement', 'إعلان في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
        from public.event_member_profiles(new.event_id) m
       where m <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
    end if;
    return new;
  end if;

  select coalesce(array_agg(distinct pp), '{}') into mentioned
    from unnest(new.mentions) pid cross join lateral (select public.participant_profile(pid) as pp) x
   where pp is not null;

  insert into public.notifications (user_id, kind, title, body, event_id, item_id)
  select m,
         case when new.pinned then 'announcement'
              when m = any (mentioned) then 'mention'
              when new.item_id is not null then 'comment'
              else 'message' end,
         case when new.pinned then 'إعلان في ' || coalesce(ev, '')
              when m = any (mentioned) then new.author_name || ' أشار لك في ' || coalesce(ev, '')
              when new.item_id is not null then new.author_name || ' علّق على «' || coalesce(item, 'بند') || '»'
              else new.author_name || ' في ' || coalesce(ev, '') end,
         snippet, new.event_id, new.item_id
    from public.event_member_profiles(new.event_id) m
   where m <> new.author_id;
  return new;
end $$;
revoke execute on function public.notify_message() from public, anon, authenticated;
