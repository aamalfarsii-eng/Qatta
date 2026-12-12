-- ============================================================
-- مخطط قاعدة بيانات تطبيق حسبة التكلفة والرحلات والقطة (Supabase / Postgres)
-- نفّذ هذا الملف في Supabase → SQL Editor
-- البيانات مفصولة تماماً عن الدومين: نقل التطبيق لدومين جديد لا يمس البيانات.
-- ============================================================

create extension if not exists "pgcrypto";

-- ------------------------------------------------------------
-- 1) الملفات الشخصية (مرتبطة بحساب المصادقة برقم الجوال)
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  phone_normalized text not null unique check (phone_normalized ~ '^\+[0-9]{8,15}$'),
  display_name     text not null default '',
  created_at       timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2) الأحداث (سفرات، حفلات، أعياد ميلاد، مناسبات)
-- ------------------------------------------------------------
create table if not exists public.events (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references public.profiles (id) on delete cascade,
  name                text not null,
  type                text not null default 'trip' check (type in ('trip', 'party', 'birthday', 'occasion', 'project', 'monthly')),
  base_currency       text not null default 'SAR',
  start_date          date,
  end_date            date,
  project_phases      jsonb not null default '[]'::jsonb,
  qatta_months        jsonb not null default '[]'::jsonb,
  budget_mode         text not null default 'bottom_up' check (budget_mode in ('top_down', 'bottom_up')),
  total_budget        numeric(14, 2) not null default 0,
  contingency_percent numeric(5, 2) not null default 10 check (contingency_percent >= 0 and contingency_percent <= 100),
  share_token         text not null unique default encode(gen_random_bytes(8), 'hex'),
  share_permission    text not null default 'read' check (share_permission in ('read', 'edit')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists events_owner_idx on public.events (owner_id);

-- ------------------------------------------------------------
-- 3) المشاركون (بالجوال أو الاسم) مع الوزن/الحصص
-- ------------------------------------------------------------
create table if not exists public.event_participants (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events (id) on delete cascade,
  profile_id       uuid references public.profiles (id) on delete set null,
  display_name     text not null,
  phone_normalized text check (phone_normalized is null or phone_normalized ~ '^\+[0-9]{8,15}$'),
  weight           numeric(6, 2) not null default 1 check (weight >= 0),
  active_from      text check (active_from is null or active_from ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  active_to        text check (active_to is null or active_to ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_at       timestamptz not null default now()
);
create index if not exists participants_event_idx on public.event_participants (event_id);
create index if not exists participants_profile_idx on public.event_participants (profile_id);
create index if not exists participants_phone_idx on public.event_participants (phone_normalized);
create unique index if not exists participants_event_phone_uq
  on public.event_participants (event_id, phone_normalized) where phone_normalized is not null;

-- ------------------------------------------------------------
-- 4) تصنيفات الميزانية وتخصيصها (نمط الميزانية الكلية)
-- ------------------------------------------------------------
create table if not exists public.budget_categories (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events (id) on delete cascade,
  key              text not null check (key in ('transport', 'lodging', 'activities', 'food', 'supplies') or key ~ '^custom-[0-9a-f-]+$'),
  name             text not null,
  allocated_amount numeric(14, 2) not null default 0,
  unique (event_id, key)
);

-- ------------------------------------------------------------
-- 5) البنود (المخطط مقابل الفعلي، العملة وسعر الصرف، الاستحقاق)
-- ------------------------------------------------------------
create table if not exists public.expense_items (
  id                     uuid primary key default gen_random_uuid(),
  event_id               uuid not null references public.events (id) on delete cascade,
  category_key           text not null check (category_key in ('transport', 'lodging', 'activities', 'food', 'supplies') or category_key ~ '^custom-[0-9a-f-]+$'),
  project_phase_id       uuid,
  title                  text not null,
  vendor                 text,
  status                 text not null default 'planned' check (status in ('planned', 'booked', 'paid')),
  currency               text not null default 'SAR',
  exchange_rate          numeric(14, 6) not null default 1 check (exchange_rate > 0),
  planned_amount         numeric(14, 2) not null default 0,
  actual_amount          numeric(14, 2),
  paid_by_participant_id uuid references public.event_participants (id) on delete set null,
  due_date               date,
  notes                  text,
  month_key              text check (month_key is null or month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  recurring              boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index if not exists items_event_idx on public.expense_items (event_id);
create index if not exists expense_items_event_month_idx on public.expense_items (event_id, month_key);

-- ------------------------------------------------------------
-- 6) الحصص في البنود: صف لكل مشارك مستبعد (included = false).
--    غياب الصف يعني أن المشارك مشمول بوزنه الافتراضي.
-- ------------------------------------------------------------
create table if not exists public.expense_splits (
  event_id       uuid not null references public.events (id) on delete cascade,
  item_id        uuid not null references public.expense_items (id) on delete cascade,
  participant_id uuid not null references public.event_participants (id) on delete cascade,
  included       boolean not null default false,
  primary key (item_id, participant_id)
);
create index if not exists splits_event_idx on public.expense_splits (event_id);

-- ------------------------------------------------------------
-- 7) التحويلات المنفذة لتسوية القطة ("تم التحويل")
-- ------------------------------------------------------------
create table if not exists public.settlements (
  id                  uuid primary key default gen_random_uuid(),
  event_id            uuid not null references public.events (id) on delete cascade,
  from_participant_id uuid not null references public.event_participants (id) on delete cascade,
  to_participant_id   uuid not null references public.event_participants (id) on delete cascade,
  amount              numeric(14, 2) not null check (amount > 0),
  completed_at        timestamptz not null default now(),
  month_key           text check (month_key is null or month_key ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
create index if not exists settlements_event_idx on public.settlements (event_id);

-- ============================================================
-- دوال مساعدة للصلاحيات (security definer لتفادي التكرار في RLS)
-- ============================================================

-- رقم الجوال الموثوق للمستخدم الحالي، من هوية الدخول نفسها (لا من بيانات يكتبها المستخدم):
--  • دخول برقم الجوال والرمز السري: الإيميل المشتق qatta+966…@allinlingo.com (انظر phoneToAuthEmail)
--  • دخول برسالة SMS (إن فُعّل لاحقاً): خانة phone في الـ JWT
create or replace function public.auth_phone() returns text
language sql stable as $$
  select case
    when coalesce(auth.jwt() ->> 'phone', '') <> '' then '+' || ltrim(auth.jwt() ->> 'phone', '+')
    when (auth.jwt() ->> 'email') ~* '^qatta\+[0-9]{8,15}@allinlingo\.com$'
      then '+' || substring(auth.jwt() ->> 'email' from '^qatta\+([0-9]{8,15})@')
    else null
  end
$$;

create or replace function public.current_phone() returns text
language sql stable security definer set search_path = public as $$
  select phone_normalized from public.profiles where id = auth.uid()
$$;

create or replace function public.is_event_owner(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events where id = e and owner_id = auth.uid())
$$;

-- عضو الحدث: المالك، أو مشارك مرتبط بملفه، أو مشارك أُضيف برقم جواله قبل تسجيله
create or replace function public.is_event_member(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$$;

-- ربط المشاركات تلقائياً بالملف الشخصي عند التسجيل بنفس رقم الجوال
create or replace function public.link_participants_to_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.event_participants
     set profile_id = new.id
   where phone_normalized = new.phone_normalized
     and profile_id is null;
  return new;
end $$;

drop trigger if exists profiles_link_participants on public.profiles;
create trigger profiles_link_participants
  after insert or update of phone_normalized on public.profiles
  for each row execute function public.link_participants_to_profile();

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists events_touch on public.events;
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();
drop trigger if exists items_touch on public.expense_items;
create trigger items_touch before update on public.expense_items for each row execute function public.touch_updated_at();

-- ============================================================
-- سياسات أمان الصفوف (RLS)
-- ============================================================

alter table public.profiles           enable row level security;
alter table public.events             enable row level security;
alter table public.event_participants enable row level security;
alter table public.budget_categories  enable row level security;
alter table public.expense_items      enable row level security;
alter table public.expense_splits     enable row level security;
alter table public.settlements        enable row level security;

-- الملفات الشخصية: يرى المستخدم ملفه وملفات من يشاركونه حدثاً
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (
  id = auth.uid()
  or exists (
    select 1 from public.event_participants mine
    join public.event_participants theirs on theirs.event_id = mine.event_id
    where mine.profile_id = auth.uid() and theirs.profile_id = profiles.id
  )
);
drop policy if exists profiles_insert on public.profiles;
-- لا يستطيع أحد ادعاء رقم غير رقمه: الرقم في الملف لازم يطابق هوية الدخول
create policy profiles_insert on public.profiles for insert with check (id = auth.uid() and phone_normalized = public.auth_phone());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid() and phone_normalized = public.auth_phone());

-- الأحداث
drop policy if exists events_select on public.events;
-- owner_id = auth.uid() مباشرة أولاً: عند إنشاء حدث جديد لا تراه الدالة بعد (لقطة بداية الاستعلام)
create policy events_select on public.events for select using (owner_id = auth.uid() or public.is_event_member(id));
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert with check (owner_id = auth.uid());
drop policy if exists events_update on public.events;
create policy events_update on public.events for update using (owner_id = auth.uid() or public.is_event_member(id));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete using (owner_id = auth.uid());

-- الجداول التابعة: كل أعضاء الحدث يقرؤون ويعدّلون
do $$
declare t text;
begin
  foreach t in array array['event_participants', 'budget_categories', 'expense_items', 'expense_splits', 'settlements'] loop
    execute format('drop policy if exists %1$s_member_all on public.%1$s', t);
    execute format(
      'create policy %1$s_member_all on public.%1$s for all using (public.is_event_member(event_id)) with check (public.is_event_member(event_id))',
      t
    );
  end loop;
end $$;

-- ============================================================
-- RPC: البحث عن مستخدمين برقم الجوال (مطابقة تامة) أو بالاسم (بين من يشاركونك أحداثاً)
-- ============================================================
create or replace function public.search_profiles(q text)
returns table (id uuid, display_name text, phone_normalized text)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.phone_normalized
    from public.profiles p
   where auth.uid() is not null
     and (
       p.phone_normalized = q
       or (
         length(q) >= 2 and p.display_name ilike '%' || q || '%'
         and exists (
           select 1 from public.event_participants mine
           join public.event_participants theirs on theirs.event_id = mine.event_id
           where (mine.profile_id = auth.uid()) and theirs.profile_id = p.id
         )
       )
     )
   limit 10
$$;

-- ============================================================
-- RPC: صفحة المشاركة العامة /share/[token] (بدون تسجيل دخول)
-- ============================================================
create or replace function public.get_shared_event(token text)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare ev public.events; result jsonb;
begin
  select * into ev from public.events where share_token = token;
  if not found then return null; end if;

  select jsonb_build_object(
    'event', to_jsonb(ev),
    -- لا نكشف أرقام الجوالات في الرابط العام: نرسل بصمة SHA-256 ورقماً مُقنّعاً فقط
    'participants', coalesce((
      select jsonb_agg(
        (to_jsonb(p) - 'phone_normalized') || jsonb_build_object(
          'phone_hash',   case when p.phone_normalized is null then null else encode(digest(p.phone_normalized, 'sha256'), 'hex') end,
          'phone_masked', case when p.phone_normalized is null then null else left(p.phone_normalized, 4) || '•••' || right(p.phone_normalized, 3) end
        ) order by p.created_at)
      from public.event_participants p where p.event_id = ev.id), '[]'::jsonb),
    'categories',   coalesce((select jsonb_agg(to_jsonb(c)) from public.budget_categories c where c.event_id = ev.id), '[]'::jsonb),
    'items',        coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from public.expense_items i where i.event_id = ev.id), '[]'::jsonb),
    'splits',       coalesce((select jsonb_agg(to_jsonb(s)) from public.expense_splits s where s.event_id = ev.id), '[]'::jsonb),
    'settlements',  coalesce((select jsonb_agg(to_jsonb(s) order by s.completed_at) from public.settlements s where s.event_id = ev.id), '[]'::jsonb)
  ) into result;
  return result;
end $$;

-- إضافة/تعديل بند من صفحة المشاركة (فقط إذا سمح المالك بالتعديل للضيوف)
create or replace function public.shared_upsert_item(token text, item jsonb, excluded_ids uuid[] default '{}')
returns uuid
language plpgsql security definer set search_path = public as $$
declare ev public.events; v_item_id uuid; v_month text;
begin
  select * into ev from public.events where share_token = token;
  if not found or ev.share_permission <> 'edit' then
    raise exception 'غير مسموح بالتعديل على هذا الرابط';
  end if;
  v_item_id := coalesce((item ->> 'id')::uuid, gen_random_uuid());
  v_month := case when (item ->> 'month_key') ~ '^\d{4}-(0[1-9]|1[0-2])$' then item ->> 'month_key' end;

  insert into public.expense_items as x (
    id, event_id, category_key, title, vendor, status, currency, exchange_rate,
    planned_amount, actual_amount, paid_by_participant_id, due_date, notes, month_key
  ) values (
    v_item_id, ev.id,
    coalesce(item ->> 'category_key', 'supplies'),
    coalesce(nullif(item ->> 'title', ''), 'بند'),
    item ->> 'vendor',
    coalesce(item ->> 'status', 'planned'),
    coalesce(item ->> 'currency', ev.base_currency),
    coalesce((item ->> 'exchange_rate')::numeric, 1),
    coalesce((item ->> 'planned_amount')::numeric, 0),
    (item ->> 'actual_amount')::numeric,
    (select p.id from public.event_participants p where p.id = (item ->> 'paid_by_participant_id')::uuid and p.event_id = ev.id),
    (item ->> 'due_date')::date,
    item ->> 'notes',
    v_month
  )
  on conflict (id) do update set
    category_key = excluded.category_key, title = excluded.title, vendor = excluded.vendor,
    status = excluded.status, currency = excluded.currency, exchange_rate = excluded.exchange_rate,
    planned_amount = excluded.planned_amount, actual_amount = excluded.actual_amount,
    paid_by_participant_id = excluded.paid_by_participant_id, due_date = excluded.due_date, notes = excluded.notes,
    month_key = coalesce(x.month_key, excluded.month_key)
  where x.event_id = ev.id;

  delete from public.expense_splits s where s.item_id = v_item_id;
  insert into public.expense_splits (event_id, item_id, participant_id, included)
    select ev.id, v_item_id, p.id, false
      from public.event_participants p
     where p.event_id = ev.id and p.id = any (excluded_ids);

  update public.events set updated_at = now() where id = ev.id;
  return v_item_id;
end $$;

create or replace function public.shared_delete_item(token text, target uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare ev public.events;
begin
  select * into ev from public.events where share_token = token;
  if not found or ev.share_permission <> 'edit' then
    raise exception 'غير مسموح بالتعديل على هذا الرابط';
  end if;
  delete from public.expense_items where id = target and event_id = ev.id;
end $$;

grant execute on function public.get_shared_event(text) to anon, authenticated;
grant execute on function public.shared_upsert_item(text, jsonb, uuid[]) to anon, authenticated;
grant execute on function public.shared_delete_item(text, uuid) to anon, authenticated;
grant execute on function public.search_profiles(text) to authenticated;

-- ============================================================
-- لوحة الأدمن: أرقام الأدمن تُضاف من SQL Editor فقط (لا تُكتب في الكود)
--   insert into public.app_admins (phone) values ('+9665XXXXXXXX');
-- ============================================================
create table if not exists public.app_admins (
  phone    text primary key check (phone ~ '^\+[0-9]{8,15}$'),
  added_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
-- بدون سياسات عمداً: لا أحد يقرأ الجدول أو يعدّله من التطبيق

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where phone = public.auth_phone())
$$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  result jsonb;
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'users',        (select count(*) from public.profiles),
      'events',       (select count(*) from public.events),
      'items',        (select count(*) from public.expense_items),
      'participants', (select count(*) from public.event_participants)
    ),
    'users', coalesce((
      select jsonb_agg(u order by u.created_at desc) from (
        select p.display_name,
               p.phone_normalized as phone,
               p.created_at,
               (select count(*) from public.events e where e.owner_id = p.id) as events_owned,
               (select count(distinct ep.event_id) from public.event_participants ep
                 join public.events e2 on e2.id = ep.event_id
                 where ep.profile_id = p.id and e2.owner_id <> p.id) as events_joined,
               (select max(e.updated_at) from public.events e where e.owner_id = p.id) as last_activity
          from public.profiles p
      ) u
    ), '[]'::jsonb)
  ) into result;
  return result;
end $$;

-- إعادة تعيين رمز مستخدم نسيه (الأدمن فقط): يضع رمزاً مؤقتاً يغيّره المستخدم بعد الدخول
create or replace function public.admin_reset_password(target_phone text, new_password text) returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if length(coalesce(new_password, '')) < 6 then
    raise exception 'password too short';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')),
         updated_at = now()
   where email = 'qatta+' || ltrim(target_phone, '+') || '@allinlingo.com';
  if not found then
    raise exception 'user not found';
  end if;
end $$;

revoke all on function public.admin_reset_password(text, text) from public, anon;
grant execute on function public.admin_reset_password(text, text) to authenticated;

revoke all on function public.admin_overview() from public, anon;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;
grant execute on function public.admin_overview() to authenticated;

-- ============================================================
-- صلاحيات الجداول للمستخدمين المسجّلين
-- مشاريع Supabase الجديدة لا تمنحها تلقائياً للجداول المنشأة بـ SQL.
-- الصفوف نفسها محمية بسياسات RLS أعلاه؛ الزوار (anon) لا يصلون للجداول إلا عبر دوال المشاركة.
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.auth_phone() to authenticated;
grant execute on function public.current_phone() to authenticated;
grant execute on function public.is_event_owner(uuid) to authenticated;
grant execute on function public.is_event_member(uuid) to authenticated;
