-- المرحلة ٤ (تكملة): صور ورسائل صوتية في المحادثة
-- الملفات في مخزن خاص chat-media، مسار كل ملف يبدأ برقم الحدث، ويقرأها أعضاء الحدث فقط

alter table public.event_messages add column if not exists attachment_path text;
alter table public.event_messages add column if not exists attachment_kind text;
alter table public.event_messages add column if not exists attachment_meta jsonb not null default '{}'::jsonb;

alter table public.event_messages drop constraint if exists event_messages_attachment_kind_check;
alter table public.event_messages add constraint event_messages_attachment_kind_check
  check (attachment_kind is null or attachment_kind in ('image', 'audio'));
alter table public.event_messages drop constraint if exists event_messages_attachment_path_check;
alter table public.event_messages add constraint event_messages_attachment_path_check
  check ((attachment_path is null) = (attachment_kind is null)
         and (attachment_path is null or attachment_path like event_id::text || '/%'));
-- النص صار اختياري إذا فيه مرفق
alter table public.event_messages drop constraint if exists event_messages_body_check;
alter table public.event_messages add constraint event_messages_body_check
  check (length(body) <= 2000 and (length(btrim(body)) >= 1 or attachment_path is not null));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.chat_media_event(path text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-fA-F-]{36}$' then split_part(path, '/', 1)::uuid end
$$;

drop policy if exists chat_media_select on storage.objects;
create policy chat_media_select on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and public.is_event_member(public.chat_media_event(name)));
drop policy if exists chat_media_insert on storage.objects;
create policy chat_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and public.is_event_member(public.chat_media_event(name)));
drop policy if exists chat_media_delete on storage.objects;
create policy chat_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and (owner_id = (select auth.uid())::text or public.is_event_owner(public.chat_media_event(name))));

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
