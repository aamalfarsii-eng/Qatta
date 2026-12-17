-- إصلاح إعادة تعيين الرمز من لوحة الأدمن + حذف مستخدم من اللوحة.
-- admin_reset_password كانت معرفة في schema.sql فقط ولم تصل لقاعدة الإنتاج بترحيل،
-- فكان PostgREST يرد: Could not find the function ... in the schema cache.

-- تطبيع رقم الهدف داخل قاعدة البيانات (يقبل +966… أو 966… أو 05…)
create or replace function public.admin_normalize_phone(target_phone text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(target_phone, ''), '\D', '', 'g');
begin
  if d like '00%' then d := substr(d, 3); end if;
  if d like '0%' and length(d) = 10 then d := '966' || substr(d, 2); end if;
  if length(d) < 8 or length(d) > 15 then return null; end if;
  return '+' || d;
end $$;
revoke all on function public.admin_normalize_phone(text) from public, anon, authenticated;

-- إيجاد حساب Auth بالرقم: بالملف الشخصي، أو بالإيميل المشتق، أو بخانة phone (حسابات SMS)
create or replace function public.admin_find_user(target_phone text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  normalized text := public.admin_normalize_phone(target_phone);
  digits text;
  uid uuid;
begin
  if normalized is null then return null; end if;
  digits := substr(normalized, 2);
  select id into uid from public.profiles where phone_normalized = normalized;
  if uid is not null then return uid; end if;
  select id into uid from auth.users
   where email = 'qatta+' || digits || '@allinlingo.com'
      or phone = digits or phone = normalized
   limit 1;
  return uid;
end $$;
revoke all on function public.admin_find_user(text) from public, anon, authenticated;

-- إعادة تعيين رمز مستخدم (الأدمن فقط). يضمن أيضاً أن الدخول بالرمز السري يعمل
-- حتى لو أُنشئ الحساب برسالة SMS فقط (بدون إيميل مشتق/هوية إيميل).
create or replace function public.admin_reset_password(target_phone text, new_password text) returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  normalized text := public.admin_normalize_phone(target_phone);
  digits text;
  mail text;
  uid uuid;
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if length(coalesce(new_password, '')) < 6 then
    raise exception 'password too short';
  end if;
  uid := public.admin_find_user(target_phone);
  if uid is null or normalized is null then
    raise exception 'user not found';
  end if;
  digits := substr(normalized, 2);
  mail := 'qatta+' || digits || '@allinlingo.com';
  if exists (select 1 from auth.users where email = mail and id <> uid) then
    raise exception 'email conflict';
  end if;
  update auth.users
     set encrypted_password = crypt(new_password, gen_salt('bf')),
         email = mail,
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         phone = digits,
         phone_confirmed_at = coalesce(phone_confirmed_at, now()),
         raw_user_meta_data = (coalesce(raw_user_meta_data, '{}'::jsonb) - 'verify_phone')
                              || jsonb_build_object('phone', normalized),
         updated_at = now()
   where id = uid;
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  select gen_random_uuid(), uid, uid::text, 'email',
         jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
         now(), now(), now()
   where not exists (select 1 from auth.identities where user_id = uid and provider = 'email');
  update auth.identities
     set identity_data = identity_data || jsonb_build_object('email', mail, 'email_verified', true),
         updated_at = now()
   where user_id = uid and provider = 'email';
end $$;

-- حذف مستخدم نهائياً (الأدمن فقط، ولا يحذف نفسه ولا أدمن آخر).
-- حذف auth.users يتسلسل: الملف، والأحداث/المشاريع/البيوت التي يملكها، ورسائله وإشعاراته.
-- مشاركته في أحداث الآخرين تبقى كمشارك بلا حساب (profile_id = null).
create or replace function public.admin_delete_user(target_phone text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  normalized text := public.admin_normalize_phone(target_phone);
  uid uuid;
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  uid := public.admin_find_user(target_phone);
  if uid is null or normalized is null then
    raise exception 'user not found';
  end if;
  if uid = auth.uid() then
    raise exception 'cannot delete yourself';
  end if;
  if exists (select 1 from public.app_admins where phone = normalized) then
    raise exception 'cannot delete an admin';
  end if;
  delete from auth.users where id = uid;
  if not found then
    raise exception 'user not found';
  end if;
end $$;

revoke all on function public.admin_reset_password(text, text) from public, anon;
grant execute on function public.admin_reset_password(text, text) to authenticated;
revoke all on function public.admin_delete_user(text) from public, anon;
grant execute on function public.admin_delete_user(text) to authenticated;

notify pgrst, 'reload schema';
