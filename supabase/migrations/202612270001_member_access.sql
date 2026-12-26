-- ============================================================
-- من يدخل الحدث ومن يملكه.
-- لا تغيير على أي بيانات موجودة، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================

-- 1) مالك الحدث لا يتغير إلا بيد المالك نفسه.
-- سياسة التعديل تسمح لمن له صلاحية «تعديل» بتحديث صف الحدث، وكان يقدر عبر الواجهة البرمجية
-- أن يكتب نفسه مالكًا ثم يحذف الحدث. هنا يبقى المالك الأصلي مهما أُرسل.
create or replace function public.keep_event_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- دوال النظام والأدمن (security definer) لا تمر من هنا: القيد على طلبات المستخدمين المباشرة فقط
  if current_user in ('authenticated', 'anon') and auth.uid() is distinct from old.owner_id then
    new.owner_id := old.owner_id;
  end if;
  return new;
end $$;

drop trigger if exists events_keep_owner on public.events;
create trigger events_keep_owner before update of owner_id on public.events
  for each row execute function public.keep_event_owner();

-- 2) المشارك المحذوف الذي بقيت مبالغه في الحسابات (removed_at) لا يقرأ الحدث ولا يعدله ولا تصله إشعاراته.
-- الدوال نفسها المطبقة الآن، والمضاف شرط واحد: removed_at is null
CREATE OR REPLACE FUNCTION public.can_announce(e uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e and p.removed_at is null and p.project_role = 'manager'
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$function$
;
CREATE OR REPLACE FUNCTION public.can_edit_event(e uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select auth.uid() is not null and case when exists(select 1 from public.events where id=e and type='project') then public.project_can_lead(e)
 else exists(select 1 from public.events where id=e and owner_id=auth.uid()) or exists(
 select 1 from public.event_participants p where p.event_id=e and p.removed_at is null and p.access='edit' and coalesce(p.project_role,'manager')<>'viewer'
 and (p.profile_id=auth.uid() or (p.phone_normalized is not null and p.phone_normalized=public.current_phone()))) end
$function$
;
CREATE OR REPLACE FUNCTION public.event_member_profiles(e uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select owner_id from public.events where id = e
  union
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized
   where p.event_id = e and p.removed_at is null and coalesce(p.profile_id, pr.id) is not null
$function$
;
CREATE OR REPLACE FUNCTION public.is_event_member(e uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e and p.removed_at is null
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$function$
;
CREATE OR REPLACE FUNCTION public.project_role(e uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select case when auth.uid() is null then null
 when exists(select 1 from public.events where id=e and owner_id=auth.uid()) then 'owner'
 else (select case when p.access='view' then 'viewer' else coalesce(p.project_role,'viewer') end
 from public.event_participants p where p.event_id=e and p.removed_at is null and
 (p.profile_id=auth.uid() or (p.profile_id is null and p.phone_normalized=public.current_phone()))
 order by (p.profile_id is not null) desc,p.created_at limit 1) end
$function$
;
