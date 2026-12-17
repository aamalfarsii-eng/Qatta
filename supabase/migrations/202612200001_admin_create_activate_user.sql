-- الأدمن ينشئ مستخدماً برقم جوال ورمز مؤقت مفعّلاً بدون رسالة تأكيد،
-- ويفعّل حساباً عالقاً بشاشة تأكيد الرقم (خدمة الرسائل قيد المراجعة).

create or replace function public.admin_activate_user(target_phone text) returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update auth.users
     set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) - 'verify_phone',
         phone = ltrim(target_phone, '+'),
         phone_confirmed_at = coalesce(phone_confirmed_at, now()),
         updated_at = now()
   where email = 'qatta+' || ltrim(target_phone, '+') || '@allinlingo.com';
  if not found then
    raise exception 'user not found';
  end if;
end $$;

create or replace function public.admin_create_user(target_phone text, display_name text, new_password text) returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  uid uuid := gen_random_uuid();
  mail text := 'qatta+' || ltrim(target_phone, '+') || '@allinlingo.com';
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if length(coalesce(new_password, '')) < 6 then
    raise exception 'password too short';
  end if;
  if exists (select 1 from auth.users where email = mail) then
    raise exception 'user already exists';
  end if;
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, phone, phone_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
    crypt(new_password, gen_salt('bf')),
    now(), ltrim(target_phone, '+'), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('phone', target_phone, 'display_name', display_name),
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  values (gen_random_uuid(), uid, uid::text, 'email',
          jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
          now(), now(), now());
  insert into public.profiles (id, phone_normalized, display_name)
  values (uid, target_phone, display_name)
  on conflict (id) do update set phone_normalized = excluded.phone_normalized, display_name = excluded.display_name;
end $$;

revoke all on function public.admin_activate_user(text) from public, anon;
grant execute on function public.admin_activate_user(text) to authenticated;
revoke all on function public.admin_create_user(text, text, text) from public, anon;
grant execute on function public.admin_create_user(text, text, text) to authenticated;
