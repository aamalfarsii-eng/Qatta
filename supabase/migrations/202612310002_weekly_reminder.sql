-- ============================================================
-- تنبيه أسبوعي لصاحب الحدث باللي ما دفعوا، في اليوم والساعة التي يختارها.
-- المسار: pg_cron كل ربع ساعة ← remind_tick ← /api/remind-hook بسرّ إشعارات الجهاز الموجود
-- ← الخادم يحسب الباقي بنفس محاسبة التطبيق ← remind_done يكتب التنبيه لصاحب الحدث فقط.
-- لا يُرسل شيء للمشاركين. لا تغيير على أي بيانات موجودة، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================
begin;
create extension if not exists pg_cron with schema pg_catalog;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message','dm','mention','announcement','comment','suggestion','suggestion_status','feedback_status','join','remind','points'));

create table if not exists public.event_reminders (
  event_id   uuid primary key references public.events (id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),  -- 0 = الأحد
  hour       smallint not null check (hour between 0 and 23),
  tz         text not null,
  next_at    timestamptz not null,
  due_at     timestamptz,  -- موعد حلّ ولم يُكتب تنبيهه بعد
  created_at timestamptz not null default now()
);
-- لا قراءة ولا كتابة مباشرة: كل شيء عبر الدوال التالية
alter table public.event_reminders enable row level security;
revoke all on public.event_reminders from anon, authenticated;

-- أول موعد بعد لحظة معيّنة، بتوقيت صاحب الحدث
create or replace function public.reminder_next(wd int, h int, zone text, after_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (case when c.at <= c.now_local then c.at + interval '7 days' else c.at end) at time zone zone
    from (select l.now_local,
                 date_trunc('day', l.now_local) + make_interval(days => (wd - extract(dow from l.now_local)::int + 7) % 7, hours => h) as at
            from (select after_at at time zone zone as now_local) l) c
$$;
revoke all on function public.reminder_next(int, int, text, timestamptz) from public, anon, authenticated;

-- لصاحب الحدث وحده: act = get أو set أو off
create or replace function public.event_reminder(target uuid, act text default 'get', wd int default null, h int default null, zone text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r public.event_reminders;
begin
  if auth.uid() is null or not exists (select 1 from public.events e where e.id = target and e.owner_id = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if act = 'off' then
    delete from public.event_reminders x where x.event_id = target;
    return null;
  elsif act = 'set' then
    if wd is null or wd not between 0 and 6 or h is null or h not between 0 and 23
       or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = zone) then
      raise exception 'invalid' using errcode = '22023';
    end if;
    insert into public.event_reminders (event_id, weekday, hour, tz, next_at)
    values (target, wd, h, zone, public.reminder_next(wd, h, zone, now()))
    on conflict (event_id) do update set weekday = excluded.weekday, hour = excluded.hour, tz = excluded.tz, next_at = excluded.next_at, due_at = null;
  end if;
  select * into r from public.event_reminders x where x.event_id = target;
  if not found then return null; end if;
  return jsonb_build_object('weekday', r.weekday, 'hour', r.hour);
end $$;
revoke all on function public.event_reminder(uuid, text, int, int, text) from public, anon;
grant execute on function public.event_reminder(uuid, text, int, int, text) to authenticated;

-- ما حلّ موعده: نطلب من الخادم حسابه، ونعيد الطلب 3 ساعات إن تعذّر
create or replace function public.remind_tick() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare u text; s text; r record;
begin
  update public.event_reminders x set due_at = now(), next_at = public.reminder_next(x.weekday, x.hour, x.tz, now()) where x.next_at <= now();
  update public.event_reminders x set due_at = null where x.due_at < now() - interval '3 hours';
  select replace(decrypted_secret, '/api/push-hook', '/api/remind-hook') into u from vault.decrypted_secrets where name = 'push_hook_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_hook_secret';
  if u is null or s is null then return; end if;
  for r in select x.event_id from public.event_reminders x join public.events e on e.id = x.event_id
            where x.due_at is not null and e.archived_at is null loop
    perform net.http_post(url := u, body := jsonb_build_object('id', r.event_id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), timeout_milliseconds := 10000);
  end loop;
end $$;
revoke all on function public.remind_tick() from public, anon, authenticated;

-- للخادم فقط، بالسرّ: بيانات الحساب لحدث حلّ موعده، بلا أرقام جوالات
create or replace function public.remind_job(s text, target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ev public.events;
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  select e.* into ev from public.events e join public.event_reminders x on x.event_id = e.id where e.id = target and x.due_at is not null;
  if not found then return null; end if;
  return jsonb_build_object(
    'event', to_jsonb(ev) - 'trip_bookings' - 'share_token',
    'me', (select p.id from public.event_participants p join public.profiles o on o.id = ev.owner_id
            where p.event_id = ev.id and (p.profile_id = o.id or p.phone_normalized = o.phone_normalized)
            order by (p.profile_id = o.id) desc nulls last limit 1),
    'participants', coalesce((select jsonb_agg(to_jsonb(p) - 'phone_normalized') from public.event_participants p where p.event_id = ev.id), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i)) from public.expense_items i where i.event_id = ev.id), '[]'::jsonb),
    'splits', coalesce((select jsonb_agg(to_jsonb(x)) from public.expense_splits x where x.event_id = ev.id), '[]'::jsonb),
    'settlements', coalesce((select jsonb_agg(to_jsonb(x)) from public.settlements x where x.event_id = ev.id), '[]'::jsonb));
end $$;
revoke all on function public.remind_job(text, uuid) from public;
grant execute on function public.remind_job(text, uuid) to anon, authenticated;

-- يكتب التنبيه مرة واحدة لكل موعد. stop: الكل دفع، فيتوقف الموعد
create or replace function public.remind_done(s text, target uuid, heading text, detail text, stop boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare o uuid;
begin
  if not public.push_secret_ok(s) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.event_reminders x set due_at = null from public.events e
   where x.event_id = target and x.due_at is not null and e.id = x.event_id returning e.owner_id into o;
  if not found then return false; end if;
  if heading is not null then
    insert into public.notifications (user_id, kind, title, body, event_id) values (o, 'remind', left(heading, 140), left(detail, 240), target);
  end if;
  if stop then delete from public.event_reminders x where x.event_id = target; end if;
  return true;
end $$;
revoke all on function public.remind_done(text, uuid, text, text, boolean) from public;
grant execute on function public.remind_done(text, uuid, text, text, boolean) to anon, authenticated;

select cron.schedule('qatta-weekly-reminder', '*/15 * * * *', 'select public.remind_tick()');
commit;
notify pgrst, 'reload schema';
