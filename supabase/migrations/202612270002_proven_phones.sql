-- ============================================================
-- الرقم يفتح أحداث صاحبه فقط بعد أن يثبت أنه له.
-- التسجيل مفتوح لكل الدول، والرقم غير السعودي لا تصله رسالة تأكيد. قبل هذا الملف كان من يسجّل
-- برقم غيره يدخل كل حدث أو بيت أُضيف فيه ذلك الرقم.
-- بعده: الربط التلقائي للرقم المؤكد برسالة، وغير المؤكد يوافق عليه صاحب الحدث أو مدير البيت مرة واحدة.
-- كل الروابط الموجودة تبقى كما هي. ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================
begin;

-- 1) هل أثبت صاحب الحساب رقمه برسالة؟
create or replace function public.phone_proven(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join public.profiles p on p.id = u.id
     where u.id = person and u.phone_confirmed_at is not null
       and '+' || ltrim(u.phone, '+') = p.phone_normalized)
$$;
revoke all on function public.phone_proven(uuid) from public, anon, authenticated;

-- 2) شخص وافق عليه المالك نفسه من قبل، في حدث أو بيت يملكه: لا يُسأل عنه ثانية
create or replace function public.person_known_to(boss uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select boss is not null and (
    exists (select 1 from public.event_participants p join public.events e on e.id = p.event_id
             where e.owner_id = boss and p.profile_id = person and p.removed_at is null)
    or exists (select 1 from public.household_members m join public.households h on h.id = m.household_id
             where h.owner_id = boss and m.profile_id = person))
$$;
revoke all on function public.person_known_to(uuid, uuid) from public, anon, authenticated;

-- 3) كل مطابقة بالرقم تمر من هنا، فلا ترجع إلا رقمًا مؤكدًا
create or replace function public.current_phone() returns text
language sql stable security definer set search_path = '' as $$
  select p.phone_normalized from public.profiles p where p.id = auth.uid() and public.phone_proven(p.id)
$$;

create or replace function public.household_role(h uuid) returns text
language sql stable security definer set search_path = 'public' as $$
  select case
    when exists (select 1 from public.households where id = h and owner_id = auth.uid()) then 'manager'
    else (
      select m.role from public.household_members m
      where m.household_id = h
        and (m.profile_id = auth.uid() or (m.phone_normalized is not null and m.phone_normalized = public.current_phone()))
      order by case m.role when 'manager' then 0 when 'member' then 1 else 2 end
      limit 1
    )
  end
$$;

create or replace function public.member_is_me(m uuid) returns boolean
language sql stable security definer set search_path = 'public' as $$
  select exists (
    select 1 from public.household_members
    where id = m
      and (profile_id = auth.uid() or (phone_normalized is not null and phone_normalized = public.current_phone()))
  )
$$;

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = 'public' as $$
  select exists (select 1 from public.app_admins where phone = public.current_phone())
$$;

-- التنبيهات لا تذهب لحساب غير مؤكد لمجرد تطابق الرقم
create or replace function public.event_member_profiles(e uuid) returns setof uuid
language sql stable security definer set search_path = 'public' as $$
  select owner_id from public.events where id = e
  union
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized and public.phone_proven(pr.id)
   where p.event_id = e and p.removed_at is null and coalesce(p.profile_id, pr.id) is not null
$$;

create or replace function public.participant_profile(pid uuid) returns uuid
language sql stable security definer set search_path = 'public' as $$
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized and public.phone_proven(pr.id)
   where p.id = pid
$$;

-- 4) الربط التلقائي
create or replace function public.link_person(person uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare ph text; ok boolean;
begin
  select phone_normalized into ph from public.profiles where id = person;
  if ph is null then return; end if;
  ok := public.phone_proven(person);
  update public.event_participants p set profile_id = person
    from public.events e
   where e.id = p.event_id and p.phone_normalized = ph and p.profile_id is null
     and (ok or public.person_known_to(e.owner_id, person));
  update public.household_members m set profile_id = person
    from public.households h
   where h.id = m.household_id and m.phone_normalized = ph and m.profile_id is null
     and (ok or public.person_known_to(h.owner_id, person));
end $$;
revoke all on function public.link_person(uuid) from public, anon, authenticated;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message','dm','mention','announcement','comment','suggestion','suggestion_status','feedback_status','join'));

create or replace function public.link_participants_to_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.link_person(new.id);
  -- رقم غير مؤكد: يُسأل صاحب الحدث، ولا يُفتح شيء قبل موافقته
  if tg_op = 'INSERT' and not public.phone_proven(new.id) and coalesce((
       select u.raw_user_meta_data ->> 'verify_phone' from auth.users u where u.id = new.id), '') <> 'true' then
   begin
    insert into public.notifications (user_id, kind, title, body, event_id, actor_id)
    select distinct on (e.id) e.owner_id, 'join', left(new.display_name, 60) || ' سجّل برقم أضفته في ' || e.name,
           'افتح المشاركين ووافق عليه إذا كان هو', e.id, new.id
      from public.event_participants p join public.events e on e.id = p.event_id
     where p.phone_normalized = new.phone_normalized and p.profile_id is null and p.removed_at is null and e.owner_id <> new.id;
   exception when others then
    raise warning 'join notice: %', sqlerrm; -- التنبيه لا يوقف التسجيل
   end;
  end if;
  return new;
end $$;

create or replace function public.link_household_members_to_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.link_person(new.id);
  return new;
end $$;

create or replace function public.link_household_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.profile_id is null and new.phone_normalized is not null then
    select p.id into new.profile_id from public.profiles p
     where p.phone_normalized = new.phone_normalized
       and (public.phone_proven(p.id) or public.person_known_to((select owner_id from public.households where id = new.household_id), p.id))
     limit 1;
  end if;
  return new;
end $$;

-- من أكد رقمه بعد التسجيل يرتبط لحظتها. أي خطأ هنا لا يوقف الدخول
create or replace function public.link_after_phone_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.link_person(new.id);
  exception when others then
    raise warning 'link_after_phone_proof: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.link_after_phone_proof() from public, anon, authenticated;
drop trigger if exists users_link_after_phone_proof on auth.users;
create trigger users_link_after_phone_proof after update of phone_confirmed_at on auth.users
  for each row when (new.phone_confirmed_at is not null and old.phone_confirmed_at is distinct from new.phone_confirmed_at)
  execute function public.link_after_phone_proof();

-- 5) من ينتظر الموافقة في هذا الحدث أو البيت؟ لصاحبه فقط
create or replace function public.pending_people(target uuid)
returns table (row_id uuid, person uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, pr.id, pr.display_name
    from public.event_participants p
    join public.events e on e.id = p.event_id and e.owner_id = auth.uid()
    join public.profiles pr on pr.phone_normalized = p.phone_normalized
   where p.event_id = target and p.profile_id is null and p.removed_at is null
  union all
  select m.id, pr.id, pr.display_name
    from public.household_members m
    join public.profiles pr on pr.phone_normalized = m.phone_normalized
   where m.household_id = target and m.profile_id is null and public.household_role(target) = 'manager'
$$;
revoke all on function public.pending_people(uuid) from public, anon;
grant execute on function public.pending_people(uuid) to authenticated;

create or replace function public.approve_person(row_id uuid, person uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.event_participants p set profile_id = approve_person.person
    from public.events e, public.profiles pr
   where p.id = approve_person.row_id and e.id = p.event_id and e.owner_id = auth.uid()
     and pr.id = approve_person.person and pr.phone_normalized = p.phone_normalized
     and p.profile_id is null and p.removed_at is null;
  if found then return true; end if;
  update public.household_members m set profile_id = approve_person.person
    from public.profiles pr
   where m.id = approve_person.row_id and public.household_role(m.household_id) = 'manager'
     and pr.id = approve_person.person and pr.phone_normalized = m.phone_normalized and m.profile_id is null;
  return found;
end $$;
revoke all on function public.approve_person(uuid, uuid) from public, anon;
grant execute on function public.approve_person(uuid, uuid) to authenticated;

-- 6) البحث يقول هل يُربط الشخص مباشرة، أم يحتاج موافقة
drop function if exists public.search_profiles(text);
create function public.search_profiles(q text)
returns table (id uuid, display_name text, phone_normalized text, linkable boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.phone_normalized, public.phone_proven(p.id) or public.person_known_to(auth.uid(), p.id)
    from public.profiles p
   where auth.uid() is not null
     and (
       p.phone_normalized = q
       or (
         length(q) >= 2 and p.display_name ilike '%' || q || '%'
         and exists (
           select 1 from public.event_participants mine
           join public.event_participants theirs on theirs.event_id = mine.event_id
           where mine.profile_id = auth.uid() and theirs.profile_id = p.id
         )
       )
     )
   limit 10
$$;
revoke all on function public.search_profiles(text) from public, anon;
grant execute on function public.search_profiles(text) to authenticated;

-- 7) من يملك «تعديل» يعدّل البنود والمشاركين، أما صلاحية كل مشارك فيغيّرها صاحب الحدث وحده (كما في الواجهة)
create or replace function public.keep_participant_access() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and new.access is distinct from old.access
     and exists (select 1 from public.events e where e.id = old.event_id and e.type <> 'project' and e.owner_id is distinct from auth.uid()) then
    new.access := old.access;
  end if;
  return new;
end $$;
drop trigger if exists participants_keep_access on public.event_participants;
create trigger participants_keep_access before update of access on public.event_participants
  for each row execute function public.keep_participant_access();

commit;
notify pgrst, 'reload schema';
