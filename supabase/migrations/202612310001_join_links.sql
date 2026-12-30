-- ============================================================
-- رابط انضمام للقروب: صاحب الحدث ينشئه ويوقفه، ومن يفتحه يكتب اسمه ورقمه فقط.
-- الرابط لا يضيف أحدًا ولا يفتح شيئًا: يصل الطلب لصاحب الحدث، وهو يضيفه أو يتجاهله.
-- ومن أُضيف يدخل بالقواعد الموجودة: رقمه مؤكد برسالة، أو يوافق عليه صاحب الحدث.
-- لا تغيير على أي بيانات موجودة، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================
begin;

create table if not exists public.event_invites (
  event_id   uuid primary key references public.events (id) on delete cascade,
  token      text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists public.event_join_requests (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 60),
  phone        text not null check (phone ~ '^\+[0-9]{8,15}$'),
  created_at   timestamptz not null default now(),
  unique (event_id, phone)
);
-- لا قراءة ولا كتابة مباشرة: كل شيء عبر الدوال التالية
alter table public.event_invites enable row level security;
alter table public.event_join_requests enable row level security;
revoke all on public.event_invites, public.event_join_requests from anon, authenticated;

-- 1) لصاحب الحدث وحده: act = get يعرض الرابط، new ينشئ رابطًا جديدًا (والقديم يتوقف)، off يوقفه
create or replace function public.event_invite(target uuid, act text default 'get') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r public.event_invites;
begin
  if auth.uid() is null or not exists (select 1 from public.events e where e.id = target and e.owner_id = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if act = 'off' then
    delete from public.event_invites i where i.event_id = target;
    return null;
  elsif act = 'new' then
    insert into public.event_invites (event_id, token, expires_at)
    values (target, replace(gen_random_uuid()::text, '-', ''), now() + interval '7 days')
    on conflict (event_id) do update set token = excluded.token, created_at = now(), expires_at = excluded.expires_at
    returning * into r;
  else
    select * into r from public.event_invites i where i.event_id = target and i.expires_at > now();
    if not found then return null; end if;
  end if;
  return jsonb_build_object('token', r.token, 'expires_at', r.expires_at);
end $$;
revoke all on function public.event_invite(uuid, text) from public, anon;
grant execute on function public.event_invite(uuid, text) to authenticated;

-- 2) ما يراه من يفتح الرابط: اسم الحدث واسم صاحبه، ولا شيء غيرهما
create or replace function public.join_info(invite text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('event', e.name, 'owner', p.display_name)
    from public.event_invites i
    join public.events e on e.id = i.event_id
    join public.profiles p on p.id = e.owner_id
   where i.token = invite and i.expires_at > now()
$$;
revoke all on function public.join_info(text) from public;
grant execute on function public.join_info(text) to anon, authenticated;

-- 3) إرسال الطلب. الجواب واحد لو كان الرقم مضافًا من قبل، فلا يُعرف من الرابط من في الحدث
create or replace function public.join_by_invite(invite text, person_name text, person_phone text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare ev public.events; nm text := left(btrim(regexp_replace(coalesce(person_name, ''), '\s+', ' ', 'g')), 60);
begin
  if nm = '' or person_phone is null or person_phone !~ '^\+[0-9]{8,15}$' then return 'invalid'; end if;
  select e.* into ev from public.event_invites i join public.events e on e.id = i.event_id
   where i.token = invite and i.expires_at > now() for update of i;
  if not found then return 'closed'; end if;
  delete from public.event_join_requests q where q.event_id = ev.id and q.created_at < now() - interval '30 days';
  if exists (select 1 from public.event_participants p where p.event_id = ev.id and p.phone_normalized = person_phone and p.removed_at is null) then
    return 'ok';
  end if;
  if exists (select 1 from public.event_join_requests q where q.event_id = ev.id and q.phone = person_phone) then
    return 'ok'; -- أول اسم يبقى: لا يغيّره من يعرف الرقم
  end if;
  if (select count(*) from public.event_join_requests q where q.event_id = ev.id) >= 50 then return 'full'; end if;
  insert into public.event_join_requests (event_id, display_name, phone) values (ev.id, nm, person_phone);
  -- تنبيه واحد كل 5 دقائق للحدث: قروب كامل لا يغرق صاحبه
  begin
    if not exists (select 1 from public.notifications n where n.user_id = ev.owner_id and n.event_id = ev.id and n.kind = 'join' and n.created_at > now() - interval '5 minutes') then
      insert into public.notifications (user_id, kind, title, body, event_id)
      values (ev.owner_id, 'join', nm || ' يبغى ينضم إلى ' || ev.name, 'افتح المشاركين وأضفه إذا تعرفه', ev.id);
    end if;
  exception when others then
    raise warning 'join notice: %', sqlerrm;
  end;
  return 'ok';
end $$;
revoke all on function public.join_by_invite(text, text, text) from public;
grant execute on function public.join_by_invite(text, text, text) to anon, authenticated;

-- 4) الطلبات لصاحب الحدث وحده، ومسحها بعد الإضافة أو التجاهل
create or replace function public.join_requests(target uuid)
returns table (id uuid, display_name text, phone text)
language sql stable security definer set search_path = '' as $$
  select q.id, q.display_name, q.phone
    from public.event_join_requests q join public.events e on e.id = q.event_id and e.owner_id = auth.uid()
   where q.event_id = target order by q.created_at
$$;
revoke all on function public.join_requests(uuid) from public, anon;
grant execute on function public.join_requests(uuid) to authenticated;

create or replace function public.clear_join_requests(ids uuid[]) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.event_join_requests q using public.events e
   where q.id = any (ids) and e.id = q.event_id and e.owner_id = auth.uid()
$$;
revoke all on function public.clear_join_requests(uuid[]) from public, anon;
grant execute on function public.clear_join_requests(uuid[]) to authenticated;

commit;
notify pgrst, 'reload schema';
