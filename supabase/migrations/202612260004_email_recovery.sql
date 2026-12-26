-- ============================================================
-- استعادة الرمز السري بالبريد (لمن لا تصله رسالة SMS، مثل الأرقام غير السعودية).
-- صاحب الحساب يضيف بريده من «حسابي» ويؤكده برمز، وعند النسيان يصله رمز على نفس البريد.
-- الجداول مغلقة تمامًا أمام الواجهة: كل شيء عبر الدوال أدناه. لا تغيير على أي بيانات موجودة.
-- يمكن تشغيل الملف أكثر من مرة.
-- ============================================================
create table if not exists public.recovery_emails (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  verified_at timestamptz not null default now()
);
create table if not exists public.recovery_codes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  purpose    text not null check (purpose in ('add', 'reset')),
  email      text not null,
  code_hash  bytea not null,
  attempts   int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  sent_at    timestamptz,
  used_at    timestamptz
);
create index if not exists recovery_codes_user_idx on public.recovery_codes (user_id, created_at desc);
create table if not exists public.recovery_pin_fails (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists recovery_pin_fails_idx on public.recovery_pin_fails (user_id, at);
alter table public.recovery_emails enable row level security;
alter table public.recovery_codes enable row level security;
alter table public.recovery_pin_fails enable row level security;
revoke all on public.recovery_emails, public.recovery_codes, public.recovery_pin_fails from public, anon, authenticated;

do $$ begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'mail_hook_url') then
    perform vault.create_secret('https://qatta.allinlingo.com/api/mail-hook', 'mail_hook_url');
  end if;
end $$;

-- إنشاء رمز وإرساله. الحدود: رمز كل دقيقة، 3 في الساعة و6 في اليوم لكل حساب، و200 في اليوم للموقع كله
create or replace function public.recovery_send(uid uuid, why text, target text) returns text
language plpgsql security definer set search_path = '' as $$
declare u text; s text; n bigint; code text; cid uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtext('recovery:' || uid::text));
  delete from public.recovery_codes where created_at < now() - interval '2 days';
  if exists (select 1 from public.recovery_codes c where c.user_id = uid and c.created_at > now() - interval '55 seconds')
     or (select count(*) from public.recovery_codes c where c.user_id = uid and c.created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.recovery_codes c where c.user_id = uid and c.created_at > now() - interval '1 day') >= 6
     or (select count(*) from public.recovery_codes c where c.created_at > now() - interval '1 day') >= 200 then
    return 'rate';
  end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'mail_hook_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_hook_secret';
  if u is null or s is null then return 'unavailable'; end if;
  n := ('x' || encode(extensions.gen_random_bytes(6), 'hex'))::bit(48)::bigint;
  code := lpad((n % 1000000)::text, 6, '0');
  -- رمز جديد يلغي ما قبله من نفس النوع
  update public.recovery_codes c set used_at = now() where c.user_id = uid and c.purpose = why and c.used_at is null;
  insert into public.recovery_codes (id, user_id, purpose, email, code_hash)
    values (cid, uid, why, target, sha256(convert_to(cid::text || code, 'UTF8')));
  perform net.http_post(url := u, body := jsonb_build_object('id', cid, 'code', code),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), timeout_milliseconds := 15000);
  return 'ok';
end $$;
revoke all on function public.recovery_send(uuid, text, text) from public, anon, authenticated;

-- فحص رمز: خمس محاولات لكل رمز، ويُستعمل مرة واحدة. يرجع البريد المرتبط بالرمز أو null
create or replace function public.recovery_check(uid uuid, why text, code text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.recovery_codes;
begin
  update public.recovery_codes c set attempts = c.attempts + 1
   where c.id = (select x.id from public.recovery_codes x where x.user_id = uid and x.purpose = why order by x.created_at desc limit 1)
     and c.used_at is null and c.expires_at > now() and c.attempts < 5
  returning c.* into r;
  if r.id is null or r.code_hash <> sha256(convert_to(r.id::text || coalesce(recovery_check.code, ''), 'UTF8')) then return null; end if;
  update public.recovery_codes c set used_at = now() where c.id = r.id;
  return r.email;
end $$;
revoke all on function public.recovery_check(uuid, text, text) from public, anon, authenticated;

-- الخادم يأخذ عنوان المستلم بالسرّ، مرة واحدة لكل رمز
create or replace function public.mail_job(s text, n uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.recovery_codes;
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.recovery_codes c set sent_at = now()
   where c.id = n and c.sent_at is null and c.used_at is null and c.expires_at > now() returning c.* into r;
  if r.id is null then return null; end if;
  return jsonb_build_object('to', r.email, 'purpose', r.purpose);
end $$;
revoke all on function public.mail_job(text, uuid) from public;
grant execute on function public.mail_job(text, uuid) to anon, authenticated;

-- «حسابي»: بريد الاستعادة الحالي
create or replace function public.recovery_email_get() returns text
language sql stable security definer set search_path = '' as $$
  select email from public.recovery_emails where user_id = auth.uid()
$$;
revoke all on function public.recovery_email_get() from public, anon;
grant execute on function public.recovery_email_get() to authenticated;

-- الرمز السري الحالي شرط للإضافة والحذف: جهاز مفتوح وحده لا يكفي للاستيلاء على الحساب
create or replace function public.recovery_pin(uid uuid, pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  perform pg_advisory_xact_lock(hashtext('recovery:' || uid::text));
  if (select count(*) from public.recovery_pin_fails f where f.user_id = uid and f.at > now() - interval '1 hour') >= 5 then return 'rate'; end if;
  select encrypted_password into h from auth.users where id = uid;
  if coalesce(h, '') = '' then return 'no_pin'; end if;
  if extensions.crypt(coalesce(pin, ''), h) <> h then
    insert into public.recovery_pin_fails (user_id) values (uid);
    return 'bad_pin';
  end if;
  return 'ok';
end $$;
revoke all on function public.recovery_pin(uuid, text) from public, anon, authenticated;

create or replace function public.recovery_email_start(new_email text, pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); st text; e text := lower(btrim(coalesce(new_email, '')));
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if length(e) > 200 or e !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then return 'bad_email'; end if;
  st := public.recovery_pin(uid, pin);
  if st <> 'ok' then return st; end if;
  return public.recovery_send(uid, 'add', e);
end $$;
revoke all on function public.recovery_email_start(text, text) from public, anon;
grant execute on function public.recovery_email_start(text, text) to authenticated;

create or replace function public.recovery_email_confirm(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare e text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  e := public.recovery_check(auth.uid(), 'add', code);
  if e is null then return 'bad_code'; end if;
  insert into public.recovery_emails (user_id, email) values (auth.uid(), e)
    on conflict (user_id) do update set email = excluded.email, verified_at = now();
  -- رمز استعادة أُرسل إلى البريد القديم لا يبقى صالحًا
  update public.recovery_codes c set used_at = now() where c.user_id = auth.uid() and c.used_at is null;
  return 'ok';
end $$;
revoke all on function public.recovery_email_confirm(text) from public, anon;
grant execute on function public.recovery_email_confirm(text) to authenticated;

create or replace function public.recovery_email_remove(pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare st text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  st := public.recovery_pin(auth.uid(), pin);
  if st <> 'ok' then return st; end if;
  delete from public.recovery_emails where user_id = auth.uid();
  update public.recovery_codes c set used_at = now() where c.user_id = auth.uid() and c.used_at is null;
  return 'ok';
end $$;
revoke all on function public.recovery_email_remove(text) from public, anon;
grant execute on function public.recovery_email_remove(text) to authenticated;

-- شاشة الدخول: الرد واحد دائمًا، فلا تكشف هل للرقم حساب أو بريد
create or replace function public.pin_reset_start(phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid; e text;
begin
  if phone !~ '^\+[0-9]{8,15}$' then return; end if;
  select r.user_id, r.email into uid, e from auth.users a join public.recovery_emails r on r.user_id = a.id
   where a.email = 'qatta+' || substr(pin_reset_start.phone, 2) || '@allinlingo.com';
  if uid is not null then perform public.recovery_send(uid, 'reset', e); end if;
end $$;
revoke all on function public.pin_reset_start(text) from public;
grant execute on function public.pin_reset_start(text) to anon, authenticated;

create or replace function public.pin_reset_finish(phone text, code text, new_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if length(coalesce(new_pin, '')) < 6 or octet_length(new_pin) > 72 then return 'bad_pin'; end if;
  select a.id into uid from auth.users a where a.email = 'qatta+' || substr(coalesce(pin_reset_finish.phone, ''), 2) || '@allinlingo.com';
  if uid is null or public.recovery_check(uid, 'reset', code) is null then return 'bad_code'; end if;
  update auth.users set encrypted_password = extensions.crypt(new_pin, extensions.gen_salt('bf', 10)), updated_at = now() where id = uid;
  -- من كان داخلًا بالرمز القديم يخرج
  delete from auth.sessions where user_id = uid;
  delete from public.recovery_pin_fails where user_id = uid;
  return 'ok';
end $$;
revoke all on function public.pin_reset_finish(text, text, text) from public;
grant execute on function public.pin_reset_finish(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
