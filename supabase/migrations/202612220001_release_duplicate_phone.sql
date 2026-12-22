-- كسر حلقة الدخول: حساب بالرمز السري لم يُربط رقمه بعد، وحساب رسالة فارغ
-- أُنشئ بنفس الرقم قبل الربط، فيرفض Supabase ربط الرقم بحساب الرمز السري
-- («مسجّل من قبل») ولا يقدر صاحب الحساب يدخل بأي طريقة.
-- هذه الدالة يستدعيها صاحب حساب الرمز السري نفسه بعد دخوله به، فتحذف حساب
-- الرسالة المكرر فقط إذا كان فارغاً تماماً (بلا ملف شخصي، فبلا أي بيانات،
-- لأن كل البيانات مرتبطة بالملف)، ثم يعيد العميل إرسال رمز الربط فيُثبت
-- ملكية الرقم بالرسالة كالمعتاد. حساب مكرر له ملف/بيانات لا يُمس.

create or replace function public.release_duplicate_phone(target_phone text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  digits text := ltrim(target_phone, '+');
  mail text := 'qatta+' || digits || '@allinlingo.com';
  dup uuid;
begin
  -- المستدعي لازم يكون صاحب حساب الرمز السري لهذا الرقم نفسه
  if auth.uid() is null or not exists (
    select 1 from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = auth.uid() and u.email = mail and p.phone_normalized = target_phone
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select id into dup from auth.users
   where phone = digits and id <> auth.uid()
   limit 1;
  if dup is null then
    return false;
  end if;

  -- فارغ فقط: لا ملف شخصي، فلا أحداث ولا أي بيانات مرتبطة به
  if exists (select 1 from public.profiles where id = dup) then
    raise exception 'duplicate has data';
  end if;

  delete from auth.users where id = dup;
  return true;
end $$;

revoke all on function public.release_duplicate_phone(text) from public, anon;
grant execute on function public.release_duplicate_phone(text) to authenticated;

notify pgrst, 'reload schema';
