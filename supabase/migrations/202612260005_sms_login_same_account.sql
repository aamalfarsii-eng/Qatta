-- ============================================================
-- الدخول برسالة يفتح حساب الرمز السري نفسه.
-- كان من سجّل بالرمز السري ولم يربط رقمه يُقال له «غير مربوط»، وإن أكمل بـ«حساب جديد» نشأ له حساب فارغ ثانٍ.
-- الدالة الأولى تضع الرقم على حسابه غير مؤكد، فلا يتأكد ولا يُفتح الحساب إلا برمز يصل الرقم نفسه.
-- لا تتغير أي بيانات عند تشغيل الملف. يمكن تشغيله أكثر من مرة.
-- ============================================================

-- قبل إرسال الرمز. لا ترجع شيئًا، فلا تكشف هل للرقم حساب
create or replace function public.sms_login_prepare(phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare digits text := substr(coalesce(sms_login_prepare.phone, ''), 2); uid uuid; dup uuid;
begin
  if sms_login_prepare.phone is null or sms_login_prepare.phone !~ '^\+9665[0-9]{8}$' then return; end if;
  select a.id into uid from auth.users a
   where a.email = 'qatta+' || digits || '@allinlingo.com' and coalesce(a.phone, '') = '' and a.deleted_at is null
   for update;
  if uid is null then return; end if;
  -- حساب رسالة مكرر بنفس الرقم: يُحذف إذا كان فارغًا تمامًا (بلا ملف شخصي، وكل البيانات مرتبطة بالملف)، وإلا لا نغيّر شيئًا
  select a.id into dup from auth.users a where a.phone = digits and a.id <> uid;
  if dup is not null then
    if exists (select 1 from public.profiles p where p.id = dup) then return; end if;
    delete from auth.users where id = dup;
  end if;
  -- sms_first: أول دخول برسالة لحساب لم يتأكد رقمه من قبل، فيُسأل صاحبه عن الرمز السري القديم
  update auth.users set phone = digits, phone_confirmed_at = null, updated_at = now(),
    raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"sms_first": true}'::jsonb
   where id = uid;
end $$;
revoke all on function public.sms_login_prepare(text) from public;
grant execute on function public.sms_login_prepare(text) to anon, authenticated;

-- بعد أول دخول برسالة: رمز سري جديد يُخرج كل الأجهزة الأخرى ويلغي بريد الاستعادة القديم، أو إبقاء الحالي (null).
-- تُقبل من جلسة فُتحت برسالة فقط: من يعرف الرمز السري وحده لا يقدر يحسمها
create or replace function public.sms_login_settle(new_pin text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not coalesce(auth.jwt() -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users a where a.id = uid and a.phone_confirmed_at is not null and a.raw_app_meta_data ->> 'sms_first' = 'true') then
    return 'done';
  end if;
  if new_pin is not null then
    if length(new_pin) < 6 or octet_length(new_pin) > 72 then return 'bad_pin'; end if;
    update auth.users set encrypted_password = extensions.crypt(new_pin, extensions.gen_salt('bf', 10)) where id = uid;
    delete from auth.sessions s where s.user_id = uid and s.id::text is distinct from auth.jwt() ->> 'session_id';
    delete from public.recovery_emails r where r.user_id = uid;
    update public.recovery_codes c set used_at = now() where c.user_id = uid and c.used_at is null;
    delete from public.recovery_pin_fails f where f.user_id = uid;
  end if;
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'sms_first', updated_at = now() where id = uid;
  return 'ok';
end $$;
revoke all on function public.sms_login_settle(text) from public, anon;
grant execute on function public.sms_login_settle(text) to authenticated;

notify pgrst, 'reload schema';
