-- ============================================================
-- المرحلة الرابعة: التواصل — المحادثة والتعليقات والاقتراحات والإشعارات
-- إضافة فقط: جداول ودوال جديدة. لا حذف ولا تعديل لبيانات موجودة.
-- ============================================================

-- هل أقدر أثبّت إعلاناً؟ مالك الحدث، أو من دوره «مدير» صراحة
create or replace function public.can_announce(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e and p.project_role = 'manager'
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$$;

-- حسابات أعضاء الحدث (المالك + المشاركون المرتبطون بحساب أو برقم جوال مسجّل)
create or replace function public.event_member_profiles(e uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select owner_id from public.events where id = e
  union
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized
   where p.event_id = e and coalesce(p.profile_id, pr.id) is not null
$$;

-- حساب مشارك معيّن (للإشارة @)
create or replace function public.participant_profile(pid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized
   where p.id = pid
$$;

-- ------------------------------------------------------------
-- الإشعارات داخل التطبيق
-- ------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('mention', 'announcement', 'comment', 'suggestion', 'suggestion_status', 'feedback_status')),
  title      text not null,
  body       text,
  event_id   uuid references public.events (id) on delete cascade,
  item_id    uuid,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ------------------------------------------------------------
-- المحادثة: عامة للحدث (item_id فارغ) أو تعليقات على بند أو مهمة
-- ------------------------------------------------------------
create table if not exists public.event_messages (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  item_id     uuid,
  author_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  body        text not null check (length(btrim(body)) between 1 and 2000),
  mentions    uuid[] not null default '{}',
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz
);
create index if not exists event_messages_event_idx on public.event_messages (event_id, created_at);
create index if not exists event_messages_item_idx on public.event_messages (item_id) where item_id is not null;

-- ------------------------------------------------------------
-- الاقتراحات داخل الحدث أو المشروع (تصل للمالك)
-- ------------------------------------------------------------
create table if not exists public.event_suggestions (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  author_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  title       text not null check (length(btrim(title)) between 1 and 120),
  body        text check (body is null or length(body) <= 2000),
  status      text not null default 'new' check (status in ('new', 'reviewing', 'approved', 'rejected')),
  reply       text check (reply is null or length(reply) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists event_suggestions_event_idx on public.event_suggestions (event_id, created_at desc);
create trigger event_suggestions_touch before update on public.event_suggestions for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- «اقترح علينا»: أفكار المستخدمين لتطوير حسبة، تصل للوحة الأدمن
-- ------------------------------------------------------------
create table if not exists public.app_feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  user_name   text not null default '',
  body        text not null check (length(btrim(body)) between 1 and 2000),
  status      text not null default 'new' check (status in ('new', 'reviewing', 'done')),
  admin_reply text check (admin_reply is null or length(admin_reply) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists app_feedback_created_idx on public.app_feedback (created_at desc);
create trigger app_feedback_touch before update on public.app_feedback for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- الحراسة: الكاتب والاسم يُؤخذان من الحساب دائماً، وما أحد ينتحل غيره
-- ------------------------------------------------------------
create or replace function public.talk_stamp_author() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  select display_name into nm from public.profiles where id = auth.uid();
  if tg_table_name = 'app_feedback' then
    new.user_id := auth.uid(); new.user_name := coalesce(nm, ''); new.status := 'new'; new.admin_reply := null;
  elsif tg_table_name = 'event_suggestions' then
    new.author_id := auth.uid(); new.author_name := coalesce(nm, ''); new.status := 'new'; new.reply := null;
  else
    new.author_id := auth.uid(); new.author_name := coalesce(nm, '');
    if new.pinned and not public.can_announce(new.event_id) then
      raise exception 'التثبيت للمالك أو المدير' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger event_messages_stamp before insert on public.event_messages for each row execute function public.talk_stamp_author();
create trigger event_suggestions_stamp before insert on public.event_suggestions for each row execute function public.talk_stamp_author();
create trigger app_feedback_stamp before insert on public.app_feedback for each row execute function public.talk_stamp_author();

create or replace function public.guard_message_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.author_id is distinct from old.author_id or new.author_name is distinct from old.author_name
     or new.event_id is distinct from old.event_id or new.item_id is distinct from old.item_id
     or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تغيير هذا' using errcode = '42501';
  end if;
  if new.pinned is distinct from old.pinned and not public.can_announce(new.event_id) then
    raise exception 'التثبيت للمالك أو المدير' using errcode = '42501';
  end if;
  if (new.body is distinct from old.body or new.mentions is distinct from old.mentions) then
    if old.author_id <> auth.uid() then
      raise exception 'تعديل الرسالة لكاتبها فقط' using errcode = '42501';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger event_messages_guard before update on public.event_messages for each row execute function public.guard_message_update();

create or replace function public.guard_suggestion_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare lead boolean := public.can_announce(old.event_id);
begin
  if new.author_id is distinct from old.author_id or new.author_name is distinct from old.author_name
     or new.event_id is distinct from old.event_id or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تغيير هذا' using errcode = '42501';
  end if;
  if (new.status is distinct from old.status or new.reply is distinct from old.reply) and not lead then
    raise exception 'الرد على الاقتراح للمالك أو المدير' using errcode = '42501';
  end if;
  if (new.title is distinct from old.title or new.body is distinct from old.body)
     and (old.author_id <> auth.uid() or old.status <> 'new') then
    raise exception 'تعديل الاقتراح لكاتبه قبل الرد عليه' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger event_suggestions_guard before update on public.event_suggestions for each row execute function public.guard_suggestion_update();

create or replace function public.guard_feedback_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'للأدمن فقط' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id or new.user_name is distinct from old.user_name
     or new.body is distinct from old.body or new.created_at is distinct from old.created_at then
    raise exception 'الأدمن يغيّر الحالة والرد فقط' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger app_feedback_guard before update on public.app_feedback for each row execute function public.guard_feedback_update();

-- ------------------------------------------------------------
-- الإشعارات تُكتب من هنا فقط (المستخدم ما يقدر يكتب إشعاراً لغيره)
-- ------------------------------------------------------------
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; snippet text;
begin
  select name into ev from public.events where id = new.event_id;
  snippet := left(new.body, 140);
  -- إعلان مثبت جديد: لكل الأعضاء
  if new.pinned and (tg_op = 'INSERT' or not old.pinned) then
    insert into public.notifications (user_id, kind, title, body, event_id, item_id)
    select m, 'announcement', 'إعلان في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
      from public.event_member_profiles(new.event_id) m
     where m <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  end if;
  if tg_op = 'INSERT' then
    -- الإشارة @: لمن أُشير له
    insert into public.notifications (user_id, kind, title, body, event_id, item_id)
    select distinct pp, 'mention', new.author_name || ' أشار لك في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
      from unnest(new.mentions) pid
      cross join lateral (select public.participant_profile(pid) as pp) x
     where pp is not null and pp <> new.author_id
       and pp in (select public.event_member_profiles(new.event_id));
  end if;
  return new;
end $$;
create trigger event_messages_notify after insert or update of pinned on public.event_messages for each row execute function public.notify_message();

create or replace function public.notify_suggestion() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; owner uuid;
begin
  select name, owner_id into ev, owner from public.events where id = new.event_id;
  if tg_op = 'INSERT' then
    if owner is not null and owner <> new.author_id then
      insert into public.notifications (user_id, kind, title, body, event_id)
      values (owner, 'suggestion', 'اقتراح جديد في ' || coalesce(ev, '') || ' من ' || new.author_name, left(new.title, 140), new.event_id);
    end if;
  elsif new.status is distinct from old.status and new.author_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into public.notifications (user_id, kind, title, body, event_id)
    values (new.author_id, 'suggestion_status',
            'اقتراحك «' || left(new.title, 60) || '» ' ||
              case new.status when 'reviewing' then 'قيد الدراسة' when 'approved' then 'اعتُمد' when 'rejected' then 'ما اعتُمد' else 'رجع جديد' end,
            left(new.reply, 140), new.event_id);
  end if;
  return new;
end $$;
create trigger event_suggestions_notify after insert or update of status on public.event_suggestions for each row execute function public.notify_suggestion();

create or replace function public.notify_feedback() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status or new.admin_reply is distinct from old.admin_reply then
    insert into public.notifications (user_id, kind, title, body)
    values (new.user_id, 'feedback_status',
            'اقتراحك لتطوير حسبة ' || case new.status when 'reviewing' then 'قيد الدراسة' when 'done' then 'نُفّذ، شكراً لك' else 'وصلنا' end,
            left(coalesce(new.admin_reply, new.body), 140));
  end if;
  return new;
end $$;
create trigger app_feedback_notify after update on public.app_feedback for each row execute function public.notify_feedback();

revoke execute on function public.talk_stamp_author(), public.guard_message_update(), public.guard_suggestion_update(), public.guard_feedback_update(),
  public.notify_message(), public.notify_suggestion(), public.notify_feedback() from public, anon, authenticated;
revoke execute on function public.can_announce(uuid), public.event_member_profiles(uuid), public.participant_profile(uuid) from public, anon;
grant execute on function public.can_announce(uuid) to authenticated;
revoke execute on function public.event_member_profiles(uuid), public.participant_profile(uuid) from authenticated;

-- ------------------------------------------------------------
-- سياسات الصفوف
-- ------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.event_messages enable row level security;
alter table public.event_suggestions enable row level security;
alter table public.app_feedback enable row level security;

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy event_messages_select on public.event_messages for select to authenticated using (public.is_event_member(event_id));
create policy event_messages_insert on public.event_messages for insert to authenticated with check (public.is_event_member(event_id));
create policy event_messages_update on public.event_messages for update to authenticated
  using (public.is_event_member(event_id) and (author_id = auth.uid() or public.can_announce(event_id)))
  with check (public.is_event_member(event_id));
create policy event_messages_delete on public.event_messages for delete to authenticated
  using (author_id = auth.uid() or public.is_event_owner(event_id));

create policy event_suggestions_select on public.event_suggestions for select to authenticated
  using (author_id = auth.uid() or (public.is_event_member(event_id) and public.can_announce(event_id)));
create policy event_suggestions_insert on public.event_suggestions for insert to authenticated with check (public.is_event_member(event_id));
create policy event_suggestions_update on public.event_suggestions for update to authenticated
  using (author_id = auth.uid() or public.can_announce(event_id)) with check (public.is_event_member(event_id));
create policy event_suggestions_delete on public.event_suggestions for delete to authenticated
  using ((author_id = auth.uid() and status = 'new') or public.is_event_owner(event_id));

create policy app_feedback_select on public.app_feedback for select to authenticated using (user_id = auth.uid() or public.is_app_admin());
create policy app_feedback_insert on public.app_feedback for insert to authenticated with check (user_id = auth.uid());
create policy app_feedback_update on public.app_feedback for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());

grant select, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.event_messages to authenticated;
grant select, insert, update, delete on public.event_suggestions to authenticated;
grant select, insert, update on public.app_feedback to authenticated;

-- الرسائل والإشعارات فورية (Realtime يحترم سياسات الصفوف)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.event_messages; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
  end if;
end $$;
