-- ============================================================
-- رسائل خاصة بين شخصين داخل الحدث أو المشروع
-- إضافة فقط: عمود جديد في الرسائل وعمود في الإشعارات، وسياسات أضيق.
-- الرسائل العامة الحالية لا تتغير (recipient_id فارغ = عامة كما كانت).
-- ============================================================

alter table public.event_messages add column if not exists recipient_id uuid references public.profiles (id) on delete cascade;

-- الخاص نص فقط: لا تثبيت، ولا تعليق على بند، ولا مرفقات
-- (المرفقات في مخزن يقرؤه كل أعضاء الحدث، فلا تصلح للخاص)
alter table public.event_messages drop constraint if exists event_messages_private_check;
alter table public.event_messages add constraint event_messages_private_check
  check (recipient_id is null or (item_id is null and not pinned and attachment_path is null and recipient_id <> author_id));

create index if not exists event_messages_private_idx on public.event_messages (event_id, recipient_id, author_id, created_at)
  where recipient_id is not null;
create index if not exists event_messages_recipient_id_idx on public.event_messages (recipient_id) where recipient_id is not null;

-- هل أقدر أراسل هذا الشخص؟ لازم نكون الاثنين أعضاء في نفس الحدث
create or replace function public.can_dm(e uuid, r uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and r is not null and r <> auth.uid()
     and public.is_event_member(e)
     and exists (select 1 from public.event_member_profiles(e) m where m = r)
$$;
revoke execute on function public.can_dm(uuid, uuid) from public, anon;
grant execute on function public.can_dm(uuid, uuid) to authenticated;

-- من أقدر أراسل في هذا الحدث (أصحاب الحسابات فقط، بدوني)
create or replace function public.event_dm_peers(e uuid) returns table (profile_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select pr.id, coalesce(nullif(btrim(pr.display_name), ''), 'عضو')
    from public.event_member_profiles(e) m
    join public.profiles pr on pr.id = m
   where public.is_event_member(e) and m <> auth.uid()
   order by 2
$$;
revoke execute on function public.event_dm_peers(uuid) from public, anon;
grant execute on function public.event_dm_peers(uuid) to authenticated;

-- المستلم لا يتغير بعد الإرسال
create or replace function public.guard_message_recipient() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.recipient_id is distinct from old.recipient_id then
    raise exception 'لا يمكن تغيير هذا' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.guard_message_recipient() from public, anon, authenticated;
drop trigger if exists event_messages_guard_recipient on public.event_messages;
create trigger event_messages_guard_recipient before update on public.event_messages
  for each row execute function public.guard_message_recipient();

-- السياسات: الخاص يراه الطرفان فقط، ويحذفه كاتبه فقط
drop policy if exists event_messages_select on public.event_messages;
create policy event_messages_select on public.event_messages for select to authenticated
  using (public.is_event_member(event_id) and (recipient_id is null or author_id = (select auth.uid()) or recipient_id = (select auth.uid())));
drop policy if exists event_messages_insert on public.event_messages;
create policy event_messages_insert on public.event_messages for insert to authenticated
  with check (public.is_event_member(event_id) and (recipient_id is null or public.can_dm(event_id, recipient_id)));
drop policy if exists event_messages_update on public.event_messages;
create policy event_messages_update on public.event_messages for update to authenticated
  using (public.is_event_member(event_id) and (author_id = (select auth.uid()) or (recipient_id is null and public.can_announce(event_id))))
  with check (public.is_event_member(event_id));
drop policy if exists event_messages_delete on public.event_messages;
create policy event_messages_delete on public.event_messages for delete to authenticated
  using (author_id = (select auth.uid()) or (recipient_id is null and public.is_event_owner(event_id)));

-- الإشعارات: نوع جديد «dm» ومن أرسله (لفتح المحادثة الخاصة معه مباشرة)
alter table public.notifications add column if not exists actor_id uuid references public.profiles (id) on delete set null;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'dm', 'mention', 'announcement', 'comment', 'suggestion', 'suggestion_status', 'feedback_status'));

create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; snippet text; item text; mentioned uuid[];
begin
  select name into ev from public.events where id = new.event_id;
  snippet := case
    when btrim(new.body) <> '' then left(new.body, 140)
    when new.attachment_kind = 'image' then '📷 صورة'
    when new.attachment_kind = 'audio' then '🎤 رسالة صوتية'
    else '' end;

  -- رسالة خاصة: توصل للمستلم وحده
  if new.recipient_id is not null then
    if tg_op = 'INSERT' then
      insert into public.notifications (user_id, kind, title, body, event_id, actor_id)
      values (new.recipient_id, 'dm', new.author_name || ' راسلك على الخاص في ' || coalesce(ev, ''), snippet, new.event_id, new.author_id);
    end if;
    return new;
  end if;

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
