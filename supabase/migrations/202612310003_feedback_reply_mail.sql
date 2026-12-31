-- ============================================================
-- الرد على ملاحظات المستخدمين يصل بالإيميل أيضًا، إضافة إلى إشعار التطبيق الموجود.
-- المستخدم يكتب بريده مع الملاحظة (اختياري). عند حفظ رد الأدمن: إشعار في التطبيق، ورسالة لبريده إن كتبه.
-- نفس مسار بريد الاستعادة: القاعدة تستدعي /api/mail-hook بالمعرّف والسرّ، والخادم يأخذ النص والعنوان بالسرّ.
-- لا تغيير على أي بيانات موجودة. يمكن تشغيل الملف أكثر من مرة.
-- ============================================================
alter table public.app_feedback add column if not exists contact_email text;
alter table public.app_feedback drop constraint if exists app_feedback_contact_email_check;
alter table public.app_feedback add constraint app_feedback_contact_email_check
  check (contact_email is null or (length(contact_email) <= 200 and contact_email ~* '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'));

-- حالة إرسال الرد لكل ملاحظة: يقرؤها الأدمن فقط، ولا يكتبها إلا الدوال أدناه
create table if not exists public.app_feedback_mail (
  feedback_id uuid primary key references public.app_feedback (id) on delete cascade,
  state       text not null default 'queued' check (state in ('queued', 'sending', 'sent', 'failed')),
  updated_at  timestamptz not null default now()
);
alter table public.app_feedback_mail enable row level security;
revoke all on public.app_feedback_mail from public, anon, authenticated;
grant select on public.app_feedback_mail to authenticated;
drop policy if exists app_feedback_mail_admin on public.app_feedback_mail;
create policy app_feedback_mail_admin on public.app_feedback_mail for select to authenticated using (public.is_app_admin());

-- الأدمن يغيّر الحالة والرد فقط، والبريد مثل بقية ما كتبه صاحب الملاحظة
create or replace function public.guard_feedback_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'للأدمن فقط' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id or new.user_name is distinct from old.user_name
     or new.body is distinct from old.body or new.created_at is distinct from old.created_at
     or new.contact_email is distinct from old.contact_email then
    raise exception 'الأدمن يغيّر الحالة والرد فقط' using errcode = '42501';
  end if;
  return new;
end $$;

-- الإشعار: إن كان فيه رد جديد يقول ذلك صراحة، وإلا يذكر الحالة كما كان
create or replace function public.notify_feedback() returns trigger
language plpgsql security definer set search_path = public as $$
declare replied boolean := new.admin_reply is not null and new.admin_reply is distinct from old.admin_reply;
begin
  if replied or new.status is distinct from old.status then
    insert into public.notifications (user_id, kind, title, body)
    values (new.user_id, 'feedback_status',
            case when replied then 'وصلك رد على ملاحظتك'
                 else 'ملاحظتك ' || case new.status when 'reviewing' then 'قيد الدراسة' when 'done' then 'نُفّذت، شكرًا لك' else 'وصلتنا' end end,
            left(coalesce(new.admin_reply, new.body), 140));
  end if;
  return new;
end $$;

-- الرسالة: لا تُفشل حفظ الرد أبدًا
create or replace function public.mail_feedback_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; s text;
begin
  if new.contact_email is null or new.admin_reply is null or new.admin_reply is not distinct from old.admin_reply then return null; end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'mail_hook_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_hook_secret';
  insert into public.app_feedback_mail as m (feedback_id, state) values (new.id, case when u is null or s is null then 'failed' else 'queued' end)
    on conflict (feedback_id) do update set state = excluded.state, updated_at = now();
  if u is not null and s is not null then
    perform net.http_post(url := u, body := jsonb_build_object('feedback', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), timeout_milliseconds := 15000);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists app_feedback_mail_reply on public.app_feedback;
create trigger app_feedback_mail_reply after update on public.app_feedback for each row execute function public.mail_feedback_reply();
revoke all on function public.guard_feedback_update(), public.notify_feedback(), public.mail_feedback_reply() from public, anon, authenticated;

-- الخادم يأخذ الرد وعنوان المستلم بالسرّ، مرة واحدة لكل رد
create or replace function public.feedback_mail_job(s text, n uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.app_feedback;
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.app_feedback_mail m set state = 'sending', updated_at = now() where m.feedback_id = n and m.state = 'queued';
  if not found then return null; end if;
  select * into r from public.app_feedback f where f.id = n and f.contact_email is not null and f.admin_reply is not null;
  if not found then return null; end if;
  return jsonb_build_object('to', r.contact_email, 'body', r.body, 'reply', r.admin_reply);
end $$;
create or replace function public.feedback_mail_done(s text, n uuid, ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.app_feedback_mail m set state = case when ok then 'sent' else 'failed' end, updated_at = now() where m.feedback_id = n and m.state = 'sending';
end $$;
revoke all on function public.feedback_mail_job(text, uuid), public.feedback_mail_done(text, uuid, boolean) from public;
grant execute on function public.feedback_mail_job(text, uuid), public.feedback_mail_done(text, uuid, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
