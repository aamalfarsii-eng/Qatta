-- إشعارات الجهاز (Web Push): كل تنبيه يُكتب في notifications يُرسل أيضًا لأجهزة صاحبه المشتركة.
-- المسار: مشغّل على notifications ← pg_net يستدعي /api/push-hook بمعرّف التنبيه وسرّ مخزّن في Vault
-- ← الخادم يطلب push_job(سرّ، معرّف) فيرجع النص والأجهزة ← يرسل بمفاتيح VAPID من Vercel.
-- السرّ يُولَّد هنا ولا يغادر قاعدة البيانات إلا إلى رابط التطبيق نفسه. لا مفاتيح خدمة في Vercel.
create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  lang text not null default 'ar' check (lang in ('ar', 'en')),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- السرّ والرابط في Vault (يُنشآن مرة واحدة؛ غيّر الرابط عند تغيير الدومين)
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'push_hook_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_hook_secret');
  end if;
  if not exists (select 1 from vault.secrets where name = 'push_hook_url') then
    perform vault.create_secret('https://qatta.allinlingo.com/api/push-hook', 'push_hook_url');
  end if;
end $$;

create or replace function public.push_secret_ok(s text) returns boolean
language sql stable security definer set search_path = '' as $$
  select s is not null and length(s) = 64 and exists (select 1 from vault.decrypted_secrets where name = 'push_hook_secret' and decrypted_secret = s)
$$;
revoke all on function public.push_secret_ok(text) from public, anon, authenticated;

-- يرجع نص التنبيه وأجهزة صاحبه (للخادم فقط، بالسرّ)
create or replace function public.push_job(s text, n uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  select id, user_id, kind, title, body, event_id into r from public.notifications where id = n;
  if not found then return null; end if;
  return jsonb_build_object(
    'title', r.title, 'body', coalesce(r.body, ''), 'kind', r.kind, 'event_id', r.event_id,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth, 'lang', p.lang))
                        from public.push_subscriptions p where p.user_id = r.user_id), '[]'::jsonb));
end $$;
revoke all on function public.push_job(text, uuid) from public;
grant execute on function public.push_job(text, uuid) to anon, authenticated;

-- حذف الأجهزة التي ألغت الاشتراك (ردّ 404/410 من خادم الإشعارات)
create or replace function public.push_forget(s text, endpoints text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.push_subscriptions where endpoint = any (endpoints);
end $$;
revoke all on function public.push_forget(text, text[]) from public;
grant execute on function public.push_forget(text, text[]) to anon, authenticated;

-- المشغّل: لا يُفشل كتابة التنبيه أبدًا، ولا يرسل شيئًا لمن لا جهاز له
create or replace function public.push_on_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; s text;
begin
  if not exists (select 1 from public.push_subscriptions where user_id = new.user_id) then return null; end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'push_hook_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_hook_secret';
  if u is null or s is null then return null; end if;
  perform net.http_post(url := u, body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), timeout_milliseconds := 5000);
  return null;
exception when others then return null;
end $$;
revoke all on function public.push_on_notification() from public, anon, authenticated;
drop trigger if exists push_on_notification on public.notifications;
create trigger push_on_notification after insert on public.notifications for each row execute function public.push_on_notification();
