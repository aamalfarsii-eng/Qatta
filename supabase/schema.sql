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
    -- لا رقم ولا بصمة ولا جزء من الرقم في الرابط العام
    'participants', coalesce((
      select jsonb_agg(to_jsonb(p) - 'phone_normalized' order by p.created_at)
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


-- ════════════ ميزانية البيت (المرحلة الثانية) — نفس محتوى migrations/202612130001_monthly_plan.sql ════════════

-- ============================================================
-- المرحلة الثانية: ميزانية البيت (التخطيط الشهري والخزينة والجيوب والعائلة)
-- إضافة فقط: جداول ودوال جديدة، لا يُحذف ولا يُعدّل أي جدول قائم.
-- الأرصدة لا تُخزّن: تُحسب من التحويلات المنفذة.
-- ============================================================

-- ------------------------------------------------------------
-- 1) البيت (أسرة من فرد أو أكثر)
-- ------------------------------------------------------------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'بيتنا',
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  currency    text not null default 'SAR',
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists households_owner_idx on public.households (owner_id);

-- أفراد البيت بأدوارهم. يُدعى الفرد برقم جواله ويرتبط بحسابه تلقائياً متى سجّل
create table if not exists public.household_members (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  profile_id        uuid references public.profiles (id) on delete set null,
  phone_normalized  text,
  display_name      text not null,
  role              text not null default 'member' check (role in ('manager', 'member', 'viewer')),
  created_at        timestamptz not null default now(),
  unique (household_id, phone_normalized)
);
create index if not exists household_members_household_idx on public.household_members (household_id);
create index if not exists household_members_profile_idx on public.household_members (profile_id);
create index if not exists household_members_phone_idx on public.household_members (phone_normalized);

-- ------------------------------------------------------------
-- 2) الشهور وأسطرها (دخل، ثابت، متغير)
-- ------------------------------------------------------------
create table if not exists public.money_months (
  household_id  uuid not null references public.households (id) on delete cascade,
  month_key     text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status        text not null default 'open' check (status in ('open', 'closed')),
  closed_at     timestamptz,
  closed_by     uuid references public.profiles (id) on delete set null,
  reopened_at   timestamptz,
  reopened_by   uuid references public.profiles (id) on delete set null,
  primary key (household_id, month_key)
);

create table if not exists public.money_lines (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  month_key     text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  kind          text not null check (kind in ('income', 'fixed', 'variable')),
  title         text not null,
  planned       numeric(14, 2) not null default 0 check (planned >= 0),
  actual        numeric(14, 2) check (actual is null or actual >= 0),
  owner_id      uuid not null references public.household_members (id), -- لا يُحذف فرد له أسطر
  is_private    boolean not null default false,
  recurring     boolean not null default true,
  series_id     uuid,
  day           smallint check (day is null or day between 1 and 31),
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists money_lines_month_idx on public.money_lines (household_id, month_key);

-- ------------------------------------------------------------
-- 3) الجيوب والتحويلات (الخزينة والطوارئ والاستثمار وجيوب خاصة)
-- ------------------------------------------------------------
create table if not exists public.pockets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  kind          text not null check (kind in ('treasury', 'emergency', 'investment', 'custom')),
  name          text not null,
  goal          numeric(14, 2) check (goal is null or goal >= 0),
  owner_id      uuid references public.household_members (id), -- فارغ = جيب مشترك
  created_at    timestamptz not null default now()
);
create index if not exists pockets_household_idx on public.pockets (household_id);

create table if not exists public.money_transfers (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  from_kind     text not null check (from_kind in ('month', 'pocket', 'event', 'external')),
  from_ref      text,
  to_kind       text not null check (to_kind in ('month', 'pocket', 'event', 'external')),
  to_ref        text,
  suggested     numeric(14, 2),
  amount        numeric(14, 2) not null check (amount >= 0),
  status        text not null default 'done' check (status in ('done', 'requested', 'rejected')),
  reason        text not null check (reason in ('close', 'rollover', 'saving', 'withdraw', 'deposit', 'fund_event', 'event_return', 'move')),
  note          text,
  month_key     text check (month_key is null or month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  private_to    uuid references public.household_members (id)
);
create index if not exists money_transfers_household_idx on public.money_transfers (household_id);

-- سجل التغييرات: يكتبه الخادم فقط، والأسطر الخاصة تظهر فيه بلا تفاصيل
create table if not exists public.money_activity (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  actor_name    text,
  action        text not null,
  summary       text not null,
  month_key     text,
  created_at    timestamptz not null default now()
);
create index if not exists money_activity_household_idx on public.money_activity (household_id, created_at desc);

-- ------------------------------------------------------------
-- 4) دوال الصلاحيات
-- ------------------------------------------------------------
create or replace function public.household_role(h uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.households where id = h and owner_id = auth.uid()) then 'manager'
    else (
      select m.role from public.household_members m
      where m.household_id = h
        and (m.profile_id = auth.uid() or (m.phone_normalized is not null and m.phone_normalized = public.auth_phone()))
      order by case m.role when 'manager' then 0 when 'member' then 1 else 2 end
      limit 1
    )
  end
$$;

create or replace function public.is_household_member(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.household_role(h) is not null
$$;

create or replace function public.can_edit_household(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.household_role(h) in ('manager', 'member'), false)
$$;

create or replace function public.is_household_manager(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.household_role(h) = 'manager', false)
$$;

-- هل فرد البيت هذا هو المستخدم الحالي؟
create or replace function public.member_is_me(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members
    where id = m
      and (profile_id = auth.uid() or (phone_normalized is not null and phone_normalized = public.auth_phone()))
  )
$$;

create or replace function public.money_month_closed(h uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.money_months where household_id = h and month_key = k and status = 'closed')
$$;

create or replace function public.pocket_is_shared(h uuid, ref text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pockets where household_id = h and id::text = ref and owner_id is null)
$$;

-- ربط الفرد بحسابه عند الدعوة (إن كان مسجلاً) وعند التسجيل لاحقاً
create or replace function public.link_household_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.profile_id is null and new.phone_normalized is not null then
    select id into new.profile_id from public.profiles where phone_normalized = new.phone_normalized limit 1;
  end if;
  return new;
end $$;
drop trigger if exists household_members_link on public.household_members;
create trigger household_members_link before insert or update of phone_normalized on public.household_members
  for each row execute function public.link_household_member();

create or replace function public.link_household_members_to_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.household_members
     set profile_id = new.id
   where phone_normalized = new.phone_normalized
     and profile_id is null;
  return new;
end $$;
drop trigger if exists profiles_link_household_members on public.profiles;
create trigger profiles_link_household_members after insert or update of phone_normalized on public.profiles
  for each row execute function public.link_household_members_to_profile();

drop trigger if exists money_lines_touch on public.money_lines;
create trigger money_lines_touch before update on public.money_lines for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- 5) سجل التغييرات
-- ------------------------------------------------------------
create or replace function public.money_log(h uuid, act text, txt text, k text) returns void
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  -- عند حذف البيت كله لا نسجّل شيئاً
  if not exists (select 1 from public.households where id = h) then return; end if;
  select display_name into who from public.profiles where id = auth.uid();
  insert into public.money_activity (household_id, actor_id, actor_name, action, summary, month_key)
  values (h, auth.uid(), who, act, txt, k);
end $$;

create or replace function public.money_lines_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.money_lines; label text; verb text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  label := case when r.is_private then 'سطراً خاصاً' else '«' || r.title || '»' end;
  if tg_op = 'INSERT' then verb := 'أضاف ' || label;
  elsif tg_op = 'DELETE' then verb := 'حذف ' || label;
  else
    if new.actual is distinct from old.actual and new.actual is not null and old.actual is null then
      verb := case when r.kind = 'income' then 'سجّل وصول ' else 'سجّل دفع ' end || label;
    else
      verb := 'عدّل ' || label;
    end if;
  end if;
  if not r.is_private then
    verb := verb || ' بمبلغ ' || coalesce(r.actual, r.planned)::text;
  end if;
  perform public.money_log(r.household_id, 'line', verb, r.month_key);
  return null;
end $$;
drop trigger if exists money_lines_activity on public.money_lines;
create trigger money_lines_activity after insert or update or delete on public.money_lines
  for each row execute function public.money_lines_log();

create or replace function public.money_months_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'closed' and (tg_op = 'INSERT' or old.status is distinct from 'closed') then
    perform public.money_log(new.household_id, 'close', 'أقفل شهر ' || new.month_key, new.month_key);
  elsif tg_op = 'UPDATE' and new.status = 'open' and old.status = 'closed' then
    perform public.money_log(new.household_id, 'reopen', 'أعاد فتح شهر ' || new.month_key, new.month_key);
  end if;
  return null;
end $$;
drop trigger if exists money_months_activity on public.money_months;
create trigger money_months_activity after insert or update on public.money_months
  for each row execute function public.money_months_log();

create or replace function public.money_transfers_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare txt text;
begin
  if new.private_to is not null then
    return null; -- حركات الجيوب الشخصية لا تظهر في سجل البيت
  end if;
  if tg_op = 'INSERT' then
    txt := case new.reason
      when 'close' then 'حوّل متبقي الشهر للخزينة'
      when 'rollover' then 'رحّل رصيداً بين الشهور'
      when 'saving' then 'دفع للادخار'
      when 'withdraw' then case when new.status = 'requested' then 'طلب سحباً من جيب' else 'سحب من جيب' end
      when 'deposit' then 'أودع في جيب'
      when 'fund_event' then 'موّل حدثاً'
      when 'event_return' then 'أرجع متبقي حدث'
      else 'نقل بين جيبين'
    end || ' بمبلغ ' || new.amount::text;
  elsif new.status is distinct from old.status then
    txt := case new.status when 'done' then 'وافق على سحب بمبلغ ' when 'rejected' then 'رفض سحباً بمبلغ ' else 'عدّل طلباً بمبلغ ' end || new.amount::text;
  elsif new.amount is distinct from old.amount then
    txt := 'عدّل مبلغ تحويل إلى ' || new.amount::text;
  else
    return null;
  end if;
  perform public.money_log(new.household_id, 'transfer', txt, new.month_key);
  return null;
end $$;
drop trigger if exists money_transfers_activity on public.money_transfers;
create trigger money_transfers_activity after insert or update on public.money_transfers
  for each row execute function public.money_transfers_log();

create or replace function public.household_members_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.money_log(new.household_id, 'member', 'أضاف ' || new.display_name || ' للبيت', null);
  elsif tg_op = 'DELETE' then
    perform public.money_log(old.household_id, 'member', 'أزال ' || old.display_name || ' من البيت', null);
  elsif new.role is distinct from old.role then
    perform public.money_log(new.household_id, 'member', 'غيّر دور ' || new.display_name, null);
  end if;
  return null;
end $$;
drop trigger if exists household_members_activity on public.household_members;
create trigger household_members_activity after insert or update or delete on public.household_members
  for each row execute function public.household_members_log();

-- ------------------------------------------------------------
-- 6) سياسات أمان الصفوف
-- ------------------------------------------------------------
alter table public.households         enable row level security;
alter table public.household_members  enable row level security;
alter table public.money_months       enable row level security;
alter table public.money_lines        enable row level security;
alter table public.pockets            enable row level security;
alter table public.money_transfers    enable row level security;
alter table public.money_activity     enable row level security;

drop policy if exists households_select on public.households;
create policy households_select on public.households for select using (owner_id = auth.uid() or public.is_household_member(id));
drop policy if exists households_insert on public.households;
create policy households_insert on public.households for insert with check (owner_id = auth.uid());
drop policy if exists households_update on public.households;
create policy households_update on public.households for update using (public.is_household_manager(id)) with check (public.is_household_manager(id));
drop policy if exists households_delete on public.households;
create policy households_delete on public.households for delete using (owner_id = auth.uid());

drop policy if exists household_members_select on public.household_members;
create policy household_members_select on public.household_members for select using (public.is_household_member(household_id));
drop policy if exists household_members_write on public.household_members;
create policy household_members_write on public.household_members for all
  using (public.is_household_manager(household_id)) with check (public.is_household_manager(household_id));

drop policy if exists money_months_select on public.money_months;
create policy money_months_select on public.money_months for select using (public.is_household_member(household_id));
drop policy if exists money_months_insert on public.money_months;
-- أي فرد يبدأ شهراً جديداً، لكن الإقفال للمدير
create policy money_months_insert on public.money_months for insert
  with check (public.can_edit_household(household_id) and (status = 'open' or public.is_household_manager(household_id)));
drop policy if exists money_months_update on public.money_months;
create policy money_months_update on public.money_months for update
  using (public.is_household_manager(household_id)) with check (public.is_household_manager(household_id));
drop policy if exists money_months_delete on public.money_months;
create policy money_months_delete on public.money_months for delete using (public.is_household_manager(household_id));

drop policy if exists money_lines_select on public.money_lines;
create policy money_lines_select on public.money_lines for select
  using (public.is_household_member(household_id) and (not is_private or public.member_is_me(owner_id)));
drop policy if exists money_lines_write on public.money_lines;
create policy money_lines_write on public.money_lines for all
  using (
    public.can_edit_household(household_id)
    and (public.is_household_manager(household_id) or public.member_is_me(owner_id))
    and (not is_private or public.member_is_me(owner_id))
    and not public.money_month_closed(household_id, month_key)
  )
  with check (
    public.can_edit_household(household_id)
    and (public.is_household_manager(household_id) or public.member_is_me(owner_id))
    and (not is_private or public.member_is_me(owner_id))
    and not public.money_month_closed(household_id, month_key)
  );

drop policy if exists pockets_select on public.pockets;
create policy pockets_select on public.pockets for select
  using (public.is_household_member(household_id) and (owner_id is null or public.member_is_me(owner_id)));
drop policy if exists pockets_write on public.pockets;
create policy pockets_write on public.pockets for all
  using (
    (owner_id is null and public.is_household_manager(household_id))
    or (owner_id is not null and public.can_edit_household(household_id) and public.member_is_me(owner_id))
  )
  with check (
    (owner_id is null and public.is_household_manager(household_id))
    or (owner_id is not null and public.can_edit_household(household_id) and public.member_is_me(owner_id))
  );

drop policy if exists money_transfers_select on public.money_transfers;
create policy money_transfers_select on public.money_transfers for select
  using (public.is_household_member(household_id) and (private_to is null or public.member_is_me(private_to)));
drop policy if exists money_transfers_insert on public.money_transfers;
-- الفرد يطلب السحب من الجيوب المشتركة والمدير يوافق. الإقفال والترحيل للمدير
create policy money_transfers_insert on public.money_transfers for insert with check (
  public.can_edit_household(household_id)
  and created_by = auth.uid()
  and (private_to is null or public.member_is_me(private_to))
  and (
    public.is_household_manager(household_id)
    or (
      status in ('done', 'requested')
      and reason not in ('close', 'rollover')
      and (status = 'requested' or from_kind <> 'pocket' or not public.pocket_is_shared(household_id, from_ref))
    )
  )
);
drop policy if exists money_transfers_update on public.money_transfers;
create policy money_transfers_update on public.money_transfers for update
  using (public.is_household_manager(household_id) or (private_to is not null and public.member_is_me(private_to)))
  with check (public.is_household_manager(household_id) or (private_to is not null and public.member_is_me(private_to)));
drop policy if exists money_transfers_delete on public.money_transfers;
create policy money_transfers_delete on public.money_transfers for delete using (
  public.is_household_manager(household_id)
  or (private_to is not null and public.member_is_me(private_to))
  or (status = 'requested' and created_by = auth.uid())
);

drop policy if exists money_activity_select on public.money_activity;
create policy money_activity_select on public.money_activity for select using (public.is_household_member(household_id));

-- ------------------------------------------------------------
-- 7) دوال للتطبيق
-- ------------------------------------------------------------
-- إنشاء بيت جديد بمدير وجيوبه الأساسية (تعمل بصلاحيات المستخدم نفسه)
create or replace function public.create_household(p_name text, p_currency text, p_display_name text, p_settings jsonb default '{}'::jsonb)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare h uuid; me uuid := auth.uid(); my_phone text := public.auth_phone();
begin
  if me is null then raise exception 'لم يتم تسجيل الدخول'; end if;
  insert into public.households (name, owner_id, currency, settings)
  values (coalesce(nullif(trim(p_name), ''), 'بيتنا'), me, coalesce(nullif(p_currency, ''), 'SAR'), coalesce(p_settings, '{}'::jsonb))
  returning id into h;
  insert into public.household_members (household_id, profile_id, phone_normalized, display_name, role)
  values (h, me, my_phone, coalesce(nullif(trim(p_display_name), ''), 'أنا'), 'manager');
  insert into public.pockets (household_id, kind, name) values
    (h, 'treasury', 'الخزينة'),
    (h, 'emergency', 'الطوارئ'),
    (h, 'investment', 'الاستثمار');
  return h;
end $$;

-- مجاميع الأسطر الخاصة لغيرك: تدخل في أرقام البيت بلا أسماء ولا تفاصيل
create or replace function public.household_hidden_sums(h uuid)
returns table (month_key text, kind text, planned numeric, actual numeric)
language sql stable security definer set search_path = public as $$
  select l.month_key, l.kind, sum(l.planned), sum(coalesce(l.actual, 0))
  from public.money_lines l
  where l.household_id = h
    and public.is_household_member(h)
    and l.is_private
    and not public.member_is_me(l.owner_id)
  group by l.month_key, l.kind
$$;

-- ------------------------------------------------------------
-- 8) الصلاحيات: للمسجلين فقط
-- ------------------------------------------------------------
grant select, insert, update, delete on public.households, public.household_members, public.money_months,
  public.money_lines, public.pockets, public.money_transfers to authenticated;
grant select on public.money_activity to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.household_role(uuid)', 'public.is_household_member(uuid)', 'public.can_edit_household(uuid)',
    'public.is_household_manager(uuid)', 'public.member_is_me(uuid)', 'public.money_month_closed(uuid, text)',
    'public.pocket_is_shared(uuid, text)', 'public.create_household(text, text, text, jsonb)',
    'public.household_hidden_sums(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- دوال المشغّلات والسجل لا تُستدعى مباشرة
  foreach f in array array[
    'public.money_log(uuid, text, text, text)', 'public.money_lines_log()', 'public.money_months_log()',
    'public.money_transfers_log()', 'public.household_members_log()', 'public.link_household_member()',
    'public.link_household_members_to_profile()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- تنظيف تحذيرات أمان قديمة بلا تغيير في السلوك:
-- تثبيت search_path، ومنع غير المسجلين من البحث عن الحسابات، ودالة المشغّل لا تُستدعى مباشرة.
-- دوال رابط المشاركة (get_shared_event, shared_upsert_item, shared_delete_item) تبقى متاحة للضيوف عمداً.
alter function public.auth_phone() set search_path = public;
alter function public.touch_updated_at() set search_path = public;
revoke execute on function public.search_profiles(text) from public, anon;
grant execute on function public.search_profiles(text) to authenticated;
revoke execute on function public.link_participants_to_profile() from public, anon, authenticated;

-- القطة الشهرية: تغيير حصة الشخص يسري من شهر معيّن، والشهور السابقة تبقى بحصتها.
-- عمود جديد فقط: [{ "from": "YYYY-MM", "weight": 2 }, ...]. فارغ = نفس الحصة لكل الشهور.
alter table public.event_participants
  add column if not exists weight_history jsonb
  check (weight_history is null or jsonb_typeof(weight_history) = 'array');

-- الأرشيف (202612130004)
alter table public.events add column if not exists archived_at timestamptz;

-- المشاريع: المهام وأدوار الفريق (202612130005)

-- دور العضو في المشروع. فارغ = مدير (السلوك القديم قبل الأدوار)
alter table public.event_participants add column if not exists project_role text
  check (project_role is null or project_role in ('manager', 'supervisor', 'contractor', 'worker', 'viewer'));

create table if not exists public.project_tasks (
  id                      uuid primary key default gen_random_uuid(),
  event_id                uuid not null references public.events (id) on delete cascade,
  phase_id                text,
  section_id              text,
  title                   text not null check (length(title) between 1 and 200),
  status                  text not null default 'pending' check (status in ('pending', 'active', 'review', 'done', 'paused')),
  pause_reason            text,
  assignee_participant_id uuid references public.event_participants (id) on delete set null,
  start_date              date,
  due_date                date,
  done_at                 timestamptz,
  approved_by             text,
  checklist               jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  notes                   text,
  sort                    integer not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists project_tasks_event_idx on public.project_tasks (event_id);
create index if not exists project_tasks_assignee_idx on public.project_tasks (assignee_participant_id);
create trigger project_tasks_touch before update on public.project_tasks for each row execute function public.touch_updated_at();

-- دوري في المشروع: owner للمالك، ودور المشارك أو manager إن كان فارغاً، وnull لغير الأعضاء
create or replace function public.project_role(e uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    when exists (select 1 from public.events where id = e and owner_id = auth.uid()) then 'owner'
    else (
      select coalesce(p.project_role, 'manager') from public.event_participants p
      where p.event_id = e
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
      order by p.created_at limit 1
    )
  end
$$;

create or replace function public.project_can_manage(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.project_role(e) in ('owner', 'manager', 'supervisor'), false)
$$;

create or replace function public.project_can_lead(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.project_role(e) in ('owner', 'manager'), false)
$$;

-- هل المشارك هو أنا؟ (للمنفّذ يحدّث مهمته)
create or replace function public.participant_is_me(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.event_participants p
    where p.id = pid
      and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
  )
$$;

revoke execute on function public.project_role(uuid), public.project_can_manage(uuid), public.project_can_lead(uuid), public.participant_is_me(uuid) from public, anon;
grant execute on function public.project_role(uuid), public.project_can_manage(uuid), public.project_can_lead(uuid), public.participant_is_me(uuid) to authenticated;

alter table public.project_tasks enable row level security;

create policy project_tasks_select on public.project_tasks for select to authenticated
  using (public.is_event_member(event_id));
create policy project_tasks_insert on public.project_tasks for insert to authenticated
  with check (public.project_can_manage(event_id));
create policy project_tasks_update on public.project_tasks for update to authenticated
  using (public.project_can_manage(event_id) or (assignee_participant_id is not null and public.participant_is_me(assignee_participant_id) and public.project_role(event_id) <> 'viewer'))
  with check (public.project_can_manage(event_id) or (assignee_participant_id is not null and public.participant_is_me(assignee_participant_id) and public.project_role(event_id) <> 'viewer'));
create policy project_tasks_delete on public.project_tasks for delete to authenticated
  using (public.project_can_manage(event_id));

-- المنفّذ لا يعتمد مهمته بنفسه: «انتهت» يضعها المشرف فما فوق فقط
create or replace function public.guard_task_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done')
     and not public.project_can_manage(new.event_id) then
    raise exception 'الاعتماد للمشرف أو المدير' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger project_tasks_guard_done before insert or update on public.project_tasks
  for each row execute function public.guard_task_done();

-- تغيير الأدوار للمالك والمدير فقط
create or replace function public.guard_project_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (tg_op = 'INSERT' and new.project_role is not null and not public.project_can_lead(new.event_id))
     or (tg_op = 'UPDATE' and new.project_role is distinct from old.project_role and not public.project_can_lead(new.event_id)) then
    raise exception 'تغيير الأدوار للمالك أو مدير المشروع' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger event_participants_guard_role before insert or update on public.event_participants
  for each row execute function public.guard_project_role();

revoke execute on function public.guard_task_done(), public.guard_project_role() from public, anon, authenticated;

-- الصلاحيات على الجدول الجديد (والصفوف تحكمها السياسات أعلاه)
grant select, insert, update, delete on public.project_tasks to authenticated;


-- ===== المرحلة الرابعة: التواصل (المحادثة، الاقتراحات، الإشعارات) =====
-- ============================================================
-- المرحلة الرابعة: التواصل — المحادثة والتعليقات والاقتراحات والإشعارات
-- إضافة فقط: جداول ودوال جديدة. لا حذف ولا تعديل لبيانات موجودة.
-- ============================================================

-- هل أقدر أثبّت إعلاناً؟ مالك الحدث، أو من دوره «مدير» صراحة
create or replace function public.can_announce(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e and p.project_role = 'manager'
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$$;

-- حسابات أعضاء الحدث (المالك + المشاركون المرتبطون بحساب أو برقم جوال مسجّل)
create or replace function public.event_member_profiles(e uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select owner_id from public.events where id = e
  union
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized
   where p.event_id = e and coalesce(p.profile_id, pr.id) is not null
$$;

-- حساب مشارك معيّن (للإشارة @)
create or replace function public.participant_profile(pid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(p.profile_id, pr.id)
    from public.event_participants p
    left join public.profiles pr on pr.phone_normalized = p.phone_normalized
   where p.id = pid
$$;

-- ------------------------------------------------------------
-- الإشعارات داخل التطبيق
-- ------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('mention', 'announcement', 'comment', 'suggestion', 'suggestion_status', 'feedback_status')),
  title      text not null,
  body       text,
  event_id   uuid references public.events (id) on delete cascade,
  item_id    uuid,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ------------------------------------------------------------
-- المحادثة: عامة للحدث (item_id فارغ) أو تعليقات على بند أو مهمة
-- ------------------------------------------------------------
create table if not exists public.event_messages (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  item_id     uuid,
  author_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  body        text not null check (length(btrim(body)) between 1 and 2000),
  mentions    uuid[] not null default '{}',
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz
);
create index if not exists event_messages_event_idx on public.event_messages (event_id, created_at);
create index if not exists event_messages_item_idx on public.event_messages (item_id) where item_id is not null;

-- ------------------------------------------------------------
-- الاقتراحات داخل الحدث أو المشروع (تصل للمالك)
-- ------------------------------------------------------------
create table if not exists public.event_suggestions (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  author_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  title       text not null check (length(btrim(title)) between 1 and 120),
  body        text check (body is null or length(body) <= 2000),
  status      text not null default 'new' check (status in ('new', 'reviewing', 'approved', 'rejected')),
  reply       text check (reply is null or length(reply) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists event_suggestions_event_idx on public.event_suggestions (event_id, created_at desc);
create trigger event_suggestions_touch before update on public.event_suggestions for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- «اقترح علينا»: أفكار المستخدمين لتطوير حسبة، تصل للوحة الأدمن
-- ------------------------------------------------------------
create table if not exists public.app_feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  user_name   text not null default '',
  body        text not null check (length(btrim(body)) between 1 and 2000),
  status      text not null default 'new' check (status in ('new', 'reviewing', 'done')),
  admin_reply text check (admin_reply is null or length(admin_reply) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists app_feedback_created_idx on public.app_feedback (created_at desc);
create trigger app_feedback_touch before update on public.app_feedback for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- الحراسة: الكاتب والاسم يُؤخذان من الحساب دائماً، وما أحد ينتحل غيره
-- ------------------------------------------------------------
create or replace function public.talk_stamp_author() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  select display_name into nm from public.profiles where id = auth.uid();
  if tg_table_name = 'app_feedback' then
    new.user_id := auth.uid(); new.user_name := coalesce(nm, ''); new.status := 'new'; new.admin_reply := null;
  elsif tg_table_name = 'event_suggestions' then
    new.author_id := auth.uid(); new.author_name := coalesce(nm, ''); new.status := 'new'; new.reply := null;
  else
    new.author_id := auth.uid(); new.author_name := coalesce(nm, '');
    if new.pinned and not public.can_announce(new.event_id) then
      raise exception 'التثبيت للمالك أو المدير' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger event_messages_stamp before insert on public.event_messages for each row execute function public.talk_stamp_author();
create trigger event_suggestions_stamp before insert on public.event_suggestions for each row execute function public.talk_stamp_author();
create trigger app_feedback_stamp before insert on public.app_feedback for each row execute function public.talk_stamp_author();

create or replace function public.guard_message_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.author_id is distinct from old.author_id or new.author_name is distinct from old.author_name
     or new.event_id is distinct from old.event_id or new.item_id is distinct from old.item_id
     or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تغيير هذا' using errcode = '42501';
  end if;
  if new.pinned is distinct from old.pinned and not public.can_announce(new.event_id) then
    raise exception 'التثبيت للمالك أو المدير' using errcode = '42501';
  end if;
  if (new.body is distinct from old.body or new.mentions is distinct from old.mentions) then
    if old.author_id <> auth.uid() then
      raise exception 'تعديل الرسالة لكاتبها فقط' using errcode = '42501';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger event_messages_guard before update on public.event_messages for each row execute function public.guard_message_update();

create or replace function public.guard_suggestion_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare lead boolean := public.can_announce(old.event_id);
begin
  if new.author_id is distinct from old.author_id or new.author_name is distinct from old.author_name
     or new.event_id is distinct from old.event_id or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تغيير هذا' using errcode = '42501';
  end if;
  if (new.status is distinct from old.status or new.reply is distinct from old.reply) and not lead then
    raise exception 'الرد على الاقتراح للمالك أو المدير' using errcode = '42501';
  end if;
  if (new.title is distinct from old.title or new.body is distinct from old.body)
     and (old.author_id <> auth.uid() or old.status <> 'new') then
    raise exception 'تعديل الاقتراح لكاتبه قبل الرد عليه' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger event_suggestions_guard before update on public.event_suggestions for each row execute function public.guard_suggestion_update();

create or replace function public.guard_feedback_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'للأدمن فقط' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id or new.user_name is distinct from old.user_name
     or new.body is distinct from old.body or new.created_at is distinct from old.created_at then
    raise exception 'الأدمن يغيّر الحالة والرد فقط' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger app_feedback_guard before update on public.app_feedback for each row execute function public.guard_feedback_update();

-- ------------------------------------------------------------
-- الإشعارات تُكتب من هنا فقط (المستخدم ما يقدر يكتب إشعاراً لغيره)
-- ------------------------------------------------------------
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; snippet text;
begin
  select name into ev from public.events where id = new.event_id;
  snippet := left(new.body, 140);
  -- إعلان مثبت جديد: لكل الأعضاء
  if new.pinned and (tg_op = 'INSERT' or not old.pinned) then
    insert into public.notifications (user_id, kind, title, body, event_id, item_id)
    select m, 'announcement', 'إعلان في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
      from public.event_member_profiles(new.event_id) m
     where m <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  end if;
  if tg_op = 'INSERT' then
    -- الإشارة @: لمن أُشير له
    insert into public.notifications (user_id, kind, title, body, event_id, item_id)
    select distinct pp, 'mention', new.author_name || ' أشار لك في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
      from unnest(new.mentions) pid
      cross join lateral (select public.participant_profile(pid) as pp) x
     where pp is not null and pp <> new.author_id
       and pp in (select public.event_member_profiles(new.event_id));
  end if;
  return new;
end $$;
create trigger event_messages_notify after insert or update of pinned on public.event_messages for each row execute function public.notify_message();

create or replace function public.notify_suggestion() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; owner uuid;
begin
  select name, owner_id into ev, owner from public.events where id = new.event_id;
  if tg_op = 'INSERT' then
    if owner is not null and owner <> new.author_id then
      insert into public.notifications (user_id, kind, title, body, event_id)
      values (owner, 'suggestion', 'اقتراح جديد في ' || coalesce(ev, '') || ' من ' || new.author_name, left(new.title, 140), new.event_id);
    end if;
  elsif new.status is distinct from old.status and new.author_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into public.notifications (user_id, kind, title, body, event_id)
    values (new.author_id, 'suggestion_status',
            'اقتراحك «' || left(new.title, 60) || '» ' ||
              case new.status when 'reviewing' then 'قيد الدراسة' when 'approved' then 'اعتُمد' when 'rejected' then 'ما اعتُمد' else 'رجع جديد' end,
            left(new.reply, 140), new.event_id);
  end if;
  return new;
end $$;
create trigger event_suggestions_notify after insert or update of status on public.event_suggestions for each row execute function public.notify_suggestion();

create or replace function public.notify_feedback() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status or new.admin_reply is distinct from old.admin_reply then
    insert into public.notifications (user_id, kind, title, body)
    values (new.user_id, 'feedback_status',
            'اقتراحك لتطوير حسبة ' || case new.status when 'reviewing' then 'قيد الدراسة' when 'done' then 'نُفّذ، شكراً لك' else 'وصلنا' end,
            left(coalesce(new.admin_reply, new.body), 140));
  end if;
  return new;
end $$;
create trigger app_feedback_notify after update on public.app_feedback for each row execute function public.notify_feedback();

revoke execute on function public.talk_stamp_author(), public.guard_message_update(), public.guard_suggestion_update(), public.guard_feedback_update(),
  public.notify_message(), public.notify_suggestion(), public.notify_feedback() from public, anon, authenticated;
revoke execute on function public.can_announce(uuid), public.event_member_profiles(uuid), public.participant_profile(uuid) from public, anon;
grant execute on function public.can_announce(uuid) to authenticated;
revoke execute on function public.event_member_profiles(uuid), public.participant_profile(uuid) from authenticated;

-- ------------------------------------------------------------
-- سياسات الصفوف
-- ------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.event_messages enable row level security;
alter table public.event_suggestions enable row level security;
alter table public.app_feedback enable row level security;

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy event_messages_select on public.event_messages for select to authenticated using (public.is_event_member(event_id));
create policy event_messages_insert on public.event_messages for insert to authenticated with check (public.is_event_member(event_id));
create policy event_messages_update on public.event_messages for update to authenticated
  using (public.is_event_member(event_id) and (author_id = auth.uid() or public.can_announce(event_id)))
  with check (public.is_event_member(event_id));
create policy event_messages_delete on public.event_messages for delete to authenticated
  using (author_id = auth.uid() or public.is_event_owner(event_id));

create policy event_suggestions_select on public.event_suggestions for select to authenticated
  using (author_id = auth.uid() or (public.is_event_member(event_id) and public.can_announce(event_id)));
create policy event_suggestions_insert on public.event_suggestions for insert to authenticated with check (public.is_event_member(event_id));
create policy event_suggestions_update on public.event_suggestions for update to authenticated
  using (author_id = auth.uid() or public.can_announce(event_id)) with check (public.is_event_member(event_id));
create policy event_suggestions_delete on public.event_suggestions for delete to authenticated
  using ((author_id = auth.uid() and status = 'new') or public.is_event_owner(event_id));

create policy app_feedback_select on public.app_feedback for select to authenticated using (user_id = auth.uid() or public.is_app_admin());
create policy app_feedback_insert on public.app_feedback for insert to authenticated with check (user_id = auth.uid());
create policy app_feedback_update on public.app_feedback for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());

grant select, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.event_messages to authenticated;
grant select, insert, update, delete on public.event_suggestions to authenticated;
grant select, insert, update on public.app_feedback to authenticated;

-- الرسائل والإشعارات فورية (Realtime يحترم سياسات الصفوف)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.event_messages; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
  end if;
end $$;

-- ============================================================
-- صلاحية كل مشارك (تعديل أو مشاهدة فقط) + إشعار لكل رسالة في المحادثة
-- إضافة فقط: عمود جديد افتراضه «تعديل» فما يتغير شي على الموجودين.
-- ============================================================

alter table public.event_participants
  add column if not exists access text not null default 'edit' check (access in ('edit', 'view'));

-- هل أقدر أعدّل الحدث؟ المالك، أو مشارك صلاحيته «تعديل» (والمشاهد في المشاريع لا)
create or replace function public.can_edit_event(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.events where id = e and owner_id = auth.uid())
    or exists (
      select 1 from public.event_participants p
      where p.event_id = e and p.access = 'edit' and coalesce(p.project_role, 'manager') <> 'viewer'
        and (p.profile_id = auth.uid() or (p.phone_normalized is not null and p.phone_normalized = public.current_phone()))
    )
  )
$$;
revoke execute on function public.can_edit_event(uuid) from public, anon;
grant execute on function public.can_edit_event(uuid) to authenticated;

-- تغيير الصلاحية للمالك أو المدير فقط، وغيرهم يضيف المشارك بصلاحية التعديل الافتراضية
create or replace function public.guard_participant_access() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.can_announce(new.event_id) then return new; end if;
  if tg_op = 'INSERT' then
    new.access := 'edit';
  else
    -- غير صاحب الحدث ما يغيّر الصلاحية، نرجعها كما كانت بدون ما نوقف الحفظ
    new.access := old.access;
  end if;
  return new;
end $$;
revoke execute on function public.guard_participant_access() from public, anon, authenticated;
drop trigger if exists event_participants_access_guard on public.event_participants;
create trigger event_participants_access_guard before insert or update on public.event_participants
  for each row execute function public.guard_participant_access();

-- السياسات: القراءة لكل الأعضاء، والكتابة لمن صلاحيته تعديل
do $$
declare t text;
begin
  foreach t in array array['event_participants', 'expense_items', 'budget_categories', 'expense_splits', 'settlements'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_all', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_event_member(event_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_edit_event(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_edit_event(event_id)) with check (public.can_edit_event(event_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_edit_event(event_id))', t || '_delete', t);
  end loop;
end $$;

drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (owner_id = auth.uid() or public.can_edit_event(id));

-- ------------------------------------------------------------
-- المحادثة: كل رسالة جديدة توصل لكل الأعضاء ما عدا كاتبها
-- (المُشار له يوصله «أشار لك»، والإعلان «إعلان»، والباقي «رسالة جديدة»)
-- ------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'mention', 'announcement', 'comment', 'suggestion', 'suggestion_status', 'feedback_status'));

create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; snippet text; item text; mentioned uuid[];
begin
  select name into ev from public.events where id = new.event_id;
  snippet := left(new.body, 140);
  if new.item_id is not null then
    select title into item from public.expense_items where id = new.item_id;
  end if;

  if tg_op = 'UPDATE' then
    -- تثبيت رسالة قديمة كإعلان
    if new.pinned and not old.pinned then
      insert into public.notifications (user_id, kind, title, body, event_id, item_id)
      select m, 'announcement', 'إعلان في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
        from public.event_member_profiles(new.event_id) m
       where m <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
    end if;
    return new;
  end if;

  select coalesce(array_agg(distinct pp), '{}') into mentioned
    from unnest(new.mentions) pid cross join lateral (select public.participant_profile(pid) as pp) x
   where pp is not null;

  insert into public.notifications (user_id, kind, title, body, event_id, item_id)
  select m,
         case when new.pinned then 'announcement'
              when m = any (mentioned) then 'mention'
              when new.item_id is not null then 'comment'
              else 'message' end,
         case when new.pinned then 'إعلان في ' || coalesce(ev, '')
              when m = any (mentioned) then new.author_name || ' أشار لك في ' || coalesce(ev, '')
              when new.item_id is not null then new.author_name || ' علّق على «' || coalesce(item, 'بند') || '»'
              else new.author_name || ' في ' || coalesce(ev, '') end,
         snippet, new.event_id, new.item_id
    from public.event_member_profiles(new.event_id) m
   where m <> new.author_id;
  return new;
end $$;
revoke execute on function public.notify_message() from public, anon, authenticated;

-- المرحلة ٤ (تكملة): صور ورسائل صوتية في المحادثة
-- الملفات في مخزن خاص chat-media، مسار كل ملف يبدأ برقم الحدث، ويقرأها أعضاء الحدث فقط

alter table public.event_messages add column if not exists attachment_path text;
alter table public.event_messages add column if not exists attachment_kind text;
alter table public.event_messages add column if not exists attachment_meta jsonb not null default '{}'::jsonb;

alter table public.event_messages drop constraint if exists event_messages_attachment_kind_check;
alter table public.event_messages add constraint event_messages_attachment_kind_check
  check (attachment_kind is null or attachment_kind in ('image', 'audio'));
alter table public.event_messages drop constraint if exists event_messages_attachment_path_check;
alter table public.event_messages add constraint event_messages_attachment_path_check
  check ((attachment_path is null) = (attachment_kind is null)
         and (attachment_path is null or attachment_path like event_id::text || '/%'));
-- النص صار اختياري إذا فيه مرفق
alter table public.event_messages drop constraint if exists event_messages_body_check;
alter table public.event_messages add constraint event_messages_body_check
  check (length(body) <= 2000 and (length(btrim(body)) >= 1 or attachment_path is not null));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.chat_media_event(path text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-fA-F-]{36}$' then split_part(path, '/', 1)::uuid end
$$;

drop policy if exists chat_media_select on storage.objects;
create policy chat_media_select on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and public.is_event_member(public.chat_media_event(name)));
drop policy if exists chat_media_insert on storage.objects;
create policy chat_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and public.is_event_member(public.chat_media_event(name)));
drop policy if exists chat_media_delete on storage.objects;
create policy chat_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and (owner_id = (select auth.uid())::text or public.is_event_owner(public.chat_media_event(name))));

create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text; snippet text; item text; mentioned uuid[];
begin
  select name into ev from public.events where id = new.event_id;
  snippet := case
    when btrim(new.body) <> '' then left(new.body, 140)
    when new.attachment_kind = 'image' then '📷 صورة'
    when new.attachment_kind = 'audio' then '🎤 رسالة صوتية'
    else '' end;
  if new.item_id is not null then
    select title into item from public.expense_items where id = new.item_id;
  end if;

  if tg_op = 'UPDATE' then
    -- تثبيت رسالة قديمة كإعلان
    if new.pinned and not old.pinned then
      insert into public.notifications (user_id, kind, title, body, event_id, item_id)
      select m, 'announcement', 'إعلان في ' || coalesce(ev, ''), snippet, new.event_id, new.item_id
        from public.event_member_profiles(new.event_id) m
       where m <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
    end if;
    return new;
  end if;

  select coalesce(array_agg(distinct pp), '{}') into mentioned
    from unnest(new.mentions) pid cross join lateral (select public.participant_profile(pid) as pp) x
   where pp is not null;

  insert into public.notifications (user_id, kind, title, body, event_id, item_id)
  select m,
         case when new.pinned then 'announcement'
              when m = any (mentioned) then 'mention'
              when new.item_id is not null then 'comment'
              else 'message' end,
         case when new.pinned then 'إعلان في ' || coalesce(ev, '')
              when m = any (mentioned) then new.author_name || ' أشار لك في ' || coalesce(ev, '')
              when new.item_id is not null then new.author_name || ' علّق على «' || coalesce(item, 'بند') || '»'
              else new.author_name || ' في ' || coalesce(ev, '') end,
         snippet, new.event_id, new.item_id
    from public.event_member_profiles(new.event_id) m
   where m <> new.author_id;
  return new;
end $$;
revoke execute on function public.notify_message() from public, anon, authenticated;

-- ============================================================
-- أدمن: إعادة تعيين الرمز وحذف مستخدم (ترحيل 202612200002)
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
-- ============================================================
-- رابط انضمام للقروب: صاحب الحدث ينشئه ويوقفه، ومن يفتحه يكتب اسمه ورقمه فقط.
-- الرابط لا يضيف أحدًا ولا يفتح شيئًا: يصل الطلب لصاحب الحدث، وهو يضيفه أو يتجاهله.
-- ومن أُضيف يدخل بالقواعد الموجودة: رقمه مؤكد برسالة، أو يوافق عليه صاحب الحدث.
-- لا تغيير على أي بيانات موجودة، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================

create table if not exists public.event_invites (
  event_id   uuid primary key references public.events (id) on delete cascade,
  token      text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists public.event_join_requests (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 60),
  phone        text not null check (phone ~ '^\+[0-9]{8,15}$'),
  created_at   timestamptz not null default now(),
  unique (event_id, phone)
);
-- لا قراءة ولا كتابة مباشرة: كل شيء عبر الدوال التالية
alter table public.event_invites enable row level security;
alter table public.event_join_requests enable row level security;
revoke all on public.event_invites, public.event_join_requests from anon, authenticated;

-- 1) لصاحب الحدث وحده: act = get يعرض الرابط، new ينشئ رابطًا جديدًا (والقديم يتوقف)، off يوقفه
create or replace function public.event_invite(target uuid, act text default 'get') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r public.event_invites;
begin
  if auth.uid() is null or not exists (select 1 from public.events e where e.id = target and e.owner_id = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if act = 'off' then
    delete from public.event_invites i where i.event_id = target;
    return null;
  elsif act = 'new' then
    insert into public.event_invites (event_id, token, expires_at)
    values (target, replace(gen_random_uuid()::text, '-', ''), now() + interval '7 days')
    on conflict (event_id) do update set token = excluded.token, created_at = now(), expires_at = excluded.expires_at
    returning * into r;
  else
    select * into r from public.event_invites i where i.event_id = target and i.expires_at > now();
    if not found then return null; end if;
  end if;
  return jsonb_build_object('token', r.token, 'expires_at', r.expires_at);
end $$;
revoke all on function public.event_invite(uuid, text) from public, anon;
grant execute on function public.event_invite(uuid, text) to authenticated;

-- 2) ما يراه من يفتح الرابط: اسم الحدث واسم صاحبه، ولا شيء غيرهما
create or replace function public.join_info(invite text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('event', e.name, 'owner', p.display_name)
    from public.event_invites i
    join public.events e on e.id = i.event_id
    join public.profiles p on p.id = e.owner_id
   where i.token = invite and i.expires_at > now()
$$;
revoke all on function public.join_info(text) from public;
grant execute on function public.join_info(text) to anon, authenticated;

-- 3) إرسال الطلب. الجواب واحد لو كان الرقم مضافًا من قبل، فلا يُعرف من الرابط من في الحدث
create or replace function public.join_by_invite(invite text, person_name text, person_phone text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare ev public.events; nm text := left(btrim(regexp_replace(coalesce(person_name, ''), '\s+', ' ', 'g')), 60);
begin
  if nm = '' or person_phone is null or person_phone !~ '^\+[0-9]{8,15}$' then return 'invalid'; end if;
  select e.* into ev from public.event_invites i join public.events e on e.id = i.event_id
   where i.token = invite and i.expires_at > now() for update of i;
  if not found then return 'closed'; end if;
  delete from public.event_join_requests q where q.event_id = ev.id and q.created_at < now() - interval '30 days';
  if exists (select 1 from public.event_participants p where p.event_id = ev.id and p.phone_normalized = person_phone and p.removed_at is null) then
    return 'ok';
  end if;
  if exists (select 1 from public.event_join_requests q where q.event_id = ev.id and q.phone = person_phone) then
    return 'ok'; -- أول اسم يبقى: لا يغيّره من يعرف الرقم
  end if;
  if (select count(*) from public.event_join_requests q where q.event_id = ev.id) >= 50 then return 'full'; end if;
  insert into public.event_join_requests (event_id, display_name, phone) values (ev.id, nm, person_phone);
  -- تنبيه واحد كل 5 دقائق للحدث: قروب كامل لا يغرق صاحبه
  begin
    if not exists (select 1 from public.notifications n where n.user_id = ev.owner_id and n.event_id = ev.id and n.kind = 'join' and n.created_at > now() - interval '5 minutes') then
      insert into public.notifications (user_id, kind, title, body, event_id)
      values (ev.owner_id, 'join', nm || ' يبغى ينضم إلى ' || ev.name, 'افتح المشاركين وأضفه إذا تعرفه', ev.id);
    end if;
  exception when others then
    raise warning 'join notice: %', sqlerrm;
  end;
  return 'ok';
end $$;
revoke all on function public.join_by_invite(text, text, text) from public;
grant execute on function public.join_by_invite(text, text, text) to anon, authenticated;

-- 4) الطلبات لصاحب الحدث وحده، ومسحها بعد الإضافة أو التجاهل
create or replace function public.join_requests(target uuid)
returns table (id uuid, display_name text, phone text)
language sql stable security definer set search_path = '' as $$
  select q.id, q.display_name, q.phone
    from public.event_join_requests q join public.events e on e.id = q.event_id and e.owner_id = auth.uid()
   where q.event_id = target order by q.created_at
$$;
revoke all on function public.join_requests(uuid) from public, anon;
grant execute on function public.join_requests(uuid) to authenticated;

create or replace function public.clear_join_requests(ids uuid[]) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.event_join_requests q using public.events e
   where q.id = any (ids) and e.id = q.event_id and e.owner_id = auth.uid()
$$;
revoke all on function public.clear_join_requests(uuid[]) from public, anon;
grant execute on function public.clear_join_requests(uuid[]) to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- تنبيه أسبوعي لصاحب الحدث باللي ما دفعوا، في اليوم والساعة التي يختارها.
-- المسار: pg_cron كل ربع ساعة ← remind_tick ← /api/remind-hook بسرّ إشعارات الجهاز الموجود
-- ← الخادم يحسب الباقي بنفس محاسبة التطبيق ← remind_done يكتب التنبيه لصاحب الحدث فقط.
-- لا يُرسل شيء للمشاركين. لا تغيير على أي بيانات موجودة، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message','dm','mention','announcement','comment','suggestion','suggestion_status','feedback_status','join','remind'));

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

-- ===== 202612310003_feedback_reply_mail =====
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

-- ============================================================
-- قياس التكلفة الحقيقية لكل استخدام ذكي، قبل تثبيت أسعار النقاط (المرحلة الأولى من خطة النقاط).
-- لا يخصم شيئًا ولا يغيّر أي بيانات موجودة. لا يُحفظ محتوى: الميزة والنموذج والأعداد والتكلفة فقط.
-- يمكن تشغيل الملف أكثر من مرة.
-- ============================================================
create table if not exists public.ai_costs (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete set null,
  day        date not null,
  kind       text not null check (char_length(kind) between 1 and 40),
  model      text not null check (char_length(model) between 1 and 60),
  input      integer not null check (input >= 0),
  output     integer not null check (output >= 0),
  searches   integer not null default 0 check (searches >= 0),
  usd        numeric(10, 6) check (usd >= 0),
  ok         boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_costs_user_day_idx on public.ai_costs (user_id, day, kind);
create index if not exists ai_costs_created_idx on public.ai_costs (created_at);
alter table public.ai_costs enable row level security;
-- لا سياسات: الكتابة والقراءة من الدالتين أدناه فقط
revoke all on public.ai_costs from public, anon, authenticated;

-- يسجل استخدامًا واحدًا. لا يقبل أكثر من عدد الاستخدامات التي عدّها bump_ai_usage لصاحب الحساب،
-- فلا يستطيع أحد إغراق السجل بأرقام من عنده.
create or replace function public.log_ai_cost(
  p_kind text, p_model text, p_input integer, p_output integer, p_searches integer, p_usd numeric, p_ok boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  now_day date := (now() at time zone 'Asia/Riyadh')::date;
  d date;
  used integer;
begin
  if me is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  -- الاستخدام قد يبدأ قبل منتصف الليل وينتهي بعده
  foreach d in array array[now_day, now_day - 1] loop
    select count into used from public.ai_usage where user_id = me and day = d and kind = p_kind for update;
    if found and (select count(*) from public.ai_costs c where c.user_id = me and c.day = d and c.kind = p_kind) < used then
      insert into public.ai_costs (user_id, day, kind, model, input, output, searches, usd, ok)
      values (me, d, p_kind, p_model, p_input, p_output, coalesce(p_searches, 0), p_usd, coalesce(p_ok, false));
      return;
    end if;
  end loop;
end $$;
revoke all on function public.log_ai_cost(text, text, integer, integer, integer, numeric, boolean) from public, anon;
grant execute on function public.log_ai_cost(text, text, integer, integer, integer, numeric, boolean) to authenticated;

-- ملخص آخر 90 يومًا لكل ميزة، للأدمن فقط
create or replace function public.admin_ai_costs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_app_admin() is not true then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(r order by r.total desc nulls last) from (
      select kind, count(*) as uses, count(*) filter (where not ok) as failed,
             round(avg(usd), 6) as avg, min(usd) as min, max(usd) as max, sum(usd) as total
        from public.ai_costs where created_at > now() - interval '90 days' group by kind
    ) r), '[]'::jsonb);
end $$;
revoke all on function public.admin_ai_costs() from public, anon;
grant execute on function public.admin_ai_costs() to authenticated;

-- ============================================================
-- النقاط بدون بيع (المرحلة الثانية من خطة النقاط): رصيد، هدية ترحيب، خصم وإرجاع، وشحن من الأدمن.
-- تعمل على حساب الأدمن فقط (mode = pilot). بقية المستخدمين لا يُخصم منهم شيء ولا يرون شيئًا.
-- لا يغيّر أي حدث أو مشروع أو دفتر موجود، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================

-- mode: off لا أحد، pilot الأدمن فقط، on الكل. salt يخفي الأرقام في points_gifts
create table if not exists public.points_config (
  id      boolean primary key default true check (id),
  mode    text not null default 'pilot' check (mode in ('off', 'pilot', 'on')),
  welcome integer not null default 100 check (welcome >= 0),
  salt    text not null default gen_random_uuid()::text || gen_random_uuid()::text
);
insert into public.points_config (id) values (true) on conflict (id) do nothing;

create table if not exists public.points_prices (
  kind   text primary key,
  points integer not null check (points between 0 and 10000)
);
insert into public.points_prices (kind, points) values
  ('event', 10), ('project', 20), ('monthly', 10), ('home', 10),
  ('travel', 30), ('insights', 10), ('project-analysis', 1),
  ('receipt', 1), ('expense', 1), ('booking', 1), ('bill-question', 1)
on conflict (kind) do nothing;

create table if not exists public.points_accounts (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  balance    integer not null default 0 check (balance >= 0),
  gifted_at  timestamptz,
  created_at timestamptz not null default now()
);

-- كل حركة: held محجوزة لاستخدام جارٍ، done تمت، returned رجعت لأن الاستخدام ما نجح
create table if not exists public.points_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (char_length(kind) between 1 and 40),
  delta      integer not null,
  state      text not null default 'done' check (state in ('held', 'done', 'returned')),
  ref        uuid,
  note       text,
  key_hash   text,
  created_at timestamptz not null default now()
);
create index if not exists points_log_user_idx on public.points_log (user_id, created_at desc);
create index if not exists points_log_held_idx on public.points_log (user_id) where state = 'held';
-- الحدث الواحد (أو البيت الواحد) يُخصم مرة، والشحن الواحد من الأدمن لا يتكرر بضغطتين
create unique index if not exists points_log_ref_idx on public.points_log (user_id, kind, ref) where ref is not null;

-- من أخذ الهدية. بصمة لا يُعرف منها الرقم، وتبقى بعد حذف الحساب حتى لا تتكرر الهدية بحذف وتسجيل
create table if not exists public.points_gifts (
  who        text primary key,
  created_at timestamptz not null default now()
);

alter table public.points_config   enable row level security;
alter table public.points_prices   enable row level security;
alter table public.points_accounts enable row level security;
alter table public.points_log      enable row level security;
alter table public.points_gifts    enable row level security;
-- لا سياسات: القراءة والكتابة من الدوال أدناه فقط
revoke all on public.points_config, public.points_prices, public.points_accounts, public.points_log, public.points_gifts from public, anon, authenticated;

create or replace function public.points_on(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.mode = 'on' or (c.mode = 'pilot' and exists (
      select 1 from public.app_admins a join public.profiles p on p.phone_normalized = a.phone where p.id = who))
    from public.points_config c), false)
$$;

-- يجهّز الحساب ويقفل صفه: الهدية مرة واحدة، وإرجاع أي حجز علق أكثر من ربع ساعة. يرجع الرصيد
create or replace function public.points_ready(who uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  acc public.points_accounts;
  cfg public.points_config;
  tag text;
  back integer;
begin
  insert into public.points_accounts (user_id) values (who) on conflict (user_id) do nothing;
  select * into acc from public.points_accounts where user_id = who for update;

  with r as (
    update public.points_log set state = 'returned'
     where user_id = who and state = 'held' and created_at < now() - interval '15 minutes' returning delta)
  select coalesce(-sum(delta), 0) into back from r;

  if acc.gifted_at is null then
    select * into cfg from public.points_config;
    -- الرقم المؤكد برسالة، ولغير السعودي (لا تصله رسائل) البريد المؤكد
    if public.phone_proven(who) then
      select p.phone_normalized into tag from public.profiles p where p.id = who;
    else
      select lower(r.email) into tag from public.recovery_emails r join public.profiles p on p.id = r.user_id
       where r.user_id = who and r.verified_at is not null and p.phone_normalized not like '+966%';
    end if;
    if tag is not null then
      insert into public.points_gifts (who) values (encode(sha256(convert_to(cfg.salt || tag, 'UTF8')), 'hex')) on conflict do nothing;
      if found and cfg.welcome > 0 then
        insert into public.points_log (user_id, kind, delta) values (who, 'welcome', cfg.welcome);
        back := back + cfg.welcome;
      end if;
      update public.points_accounts set gifted_at = now() where user_id = who;
    end if;
  end if;

  update public.points_accounts set balance = balance + back where user_id = who returning balance into back;
  return back;
end $$;

-- يخصم ويسجل. الرصيد الناقص يوقف العملية كلها برسالة points_short:المطلوب:الموجود
create or replace function public.points_take(who uuid, what text, cost integer, p_state text, p_ref uuid, p_note text, p_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  have integer := public.points_ready(who);
  made uuid;
begin
  if cost is null then raise exception 'points: unknown kind %', what; end if;
  if p_ref is not null and exists (select 1 from public.points_log where user_id = who and kind = what and ref = p_ref) then return null; end if;
  if cost = 0 then return null; end if;
  if have < cost then raise exception 'points_short:%:%', cost, have using errcode = 'P0001'; end if;
  update public.points_accounts set balance = balance - cost where user_id = who;
  insert into public.points_log (user_id, kind, delta, state, ref, note, key_hash)
  values (who, what, -cost, p_state, p_ref, left(p_note, 80), p_hash) returning id into made;
  return made;
end $$;

-- رصيدي وأسعار الاستخدام. on = false يعني لا تعرض شيئًا
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.points_on(me) then return jsonb_build_object('on', false); end if;
  return jsonb_build_object('on', true, 'balance', public.points_ready(me),
    'prices', (select jsonb_object_agg(kind, points) from public.points_prices));
end $$;

create or replace function public.my_points_log(p_before timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from (
    select l.id, l.kind, l.delta, l.state, l.note, l.created_at from public.points_log l
     where l.user_id = auth.uid() and (p_before is null or l.created_at < p_before)
     order by l.created_at desc limit 30) r
$$;

-- الخادم يحجز قبل استدعاء الذكاء الاصطناعي، ثم يثبّت أو يرجّع.
-- p_hash بصمة مفتاح عشوائي لا يعرفه إلا الخادم، فلا يستطيع المستخدم إرجاع نقاطه بنفسه بعد ما أخذ النتيجة
create or replace function public.points_hold(p_kind text, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cost integer;
begin
  if me is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if not public.points_on(me) then return jsonb_build_object('on', false); end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad key'; end if;
  select points into cost from public.points_prices where kind = p_kind;
  return jsonb_build_object('on', true, 'id', public.points_take(me, p_kind, cost, 'held', null, null, p_hash), 'cost', cost);
end $$;

create or replace function public.points_settle(p_id uuid, p_key text, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  d integer;
begin
  perform 1 from public.points_accounts where user_id = me for update;
  update public.points_log set state = case when p_ok then 'done' else 'returned' end
   where id = p_id and user_id = me and state = 'held' and key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
   returning delta into d;
  if found and p_ok is not true then
    update public.points_accounts set balance = balance - d where user_id = me;
  end if;
end $$;

-- الإنشاء: الخصم مع الحفظ في عملية واحدة. تعديل حدث موجود لا يمر من هنا
create or replace function public.points_on_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  what text := case when new.type in ('project', 'monthly') then new.type else 'event' end;
  cost integer;
begin
  if me is null or new.owner_id is distinct from me or not public.points_on(me) then return null; end if;
  select points into cost from public.points_prices where kind = what;
  if tg_op = 'UPDATE' then
    -- تحويل حدث إلى مشروع يُحسب بفرق السعر، حتى لا يكون طريقًا لمشروع بسعر حدث
    if what <> 'project' or old.type = 'project' then return null; end if;
    cost := greatest(0, cost - (select points from public.points_prices where kind = case when old.type = 'monthly' then 'monthly' else 'event' end));
  end if;
  perform public.points_take(me, what, cost, 'done', new.id, new.name, null);
  return null;
end $$;
drop trigger if exists events_points on public.events;
create trigger events_points after insert or update of type on public.events for each row execute function public.points_on_event();

create or replace function public.points_on_household() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or new.owner_id is distinct from me or not public.points_on(me) then return null; end if;
  perform public.points_take(me, 'home', (select points from public.points_prices where kind = 'home'), 'done', new.id, new.name, null);
  return null;
end $$;
drop trigger if exists households_points on public.households;
create trigger households_points after insert on public.households for each row execute function public.points_on_household();

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message','dm','mention','announcement','comment','suggestion','suggestion_status','feedback_status','join','remind','points'));

-- شحن يدوي من الأدمن. p_ref من الشاشة: الضغط مرتين أو إعادة المحاولة لا يشحن مرتين. يرجع الرصيد
create or replace function public.admin_add_points(target_phone text, amount integer, reason text, p_ref uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  total integer;
begin
  if public.is_app_admin() is not true then raise exception 'not allowed' using errcode = '42501'; end if;
  if amount is null or amount not between 1 and 10000 then raise exception 'bad amount'; end if;
  if p_ref is null then raise exception 'missing ref'; end if;
  uid := public.admin_find_user(target_phone);
  if uid is null then raise exception 'user not found'; end if;
  total := public.points_ready(uid);
  if exists (select 1 from public.points_log where user_id = uid and kind = 'topup' and ref = p_ref) then return total; end if;
  insert into public.points_log (user_id, kind, delta, ref, note) values (uid, 'topup', amount, p_ref, nullif(left(trim(reason), 80), ''));
  update public.points_accounts set balance = balance + amount where user_id = uid returning balance into total;
  if public.points_on(uid) then
    insert into public.notifications (user_id, kind, title, body)
    values (uid, 'points', 'وصلتك ' || amount || ' نقطة', concat_ws(' · ', nullif(left(trim(reason), 80), ''), 'رصيدك الآن ' || total));
  end if;
  return total;
end $$;

create or replace function public.admin_points() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_app_admin() is not true then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'mode', (select mode from public.points_config),
    'balances', coalesce((select jsonb_object_agg(p.phone_normalized, a.balance)
                            from public.points_accounts a join public.profiles p on p.id = a.user_id), '{}'::jsonb));
end $$;

revoke all on function public.points_on(uuid), public.points_ready(uuid),
  public.points_take(uuid, text, integer, text, uuid, text, text),
  public.points_on_event(), public.points_on_household() from public, anon, authenticated;
revoke all on function public.my_points(), public.my_points_log(timestamptz), public.points_hold(text, text),
  public.points_settle(uuid, text, boolean), public.admin_add_points(text, integer, text, uuid), public.admin_points() from public, anon;
grant execute on function public.my_points(), public.my_points_log(timestamptz), public.points_hold(text, text),
  public.points_settle(uuid, text, boolean), public.admin_add_points(text, integer, text, uuid), public.admin_points() to authenticated;

-- ============================================================
-- فتح النقاط لكل المستخدمين (طلبها أحمد، 1 يناير 2027).
-- كل حساب موجود قبل الفتح يأخذ 100 نقطة مرة واحدة، حتى لو لم يؤكد رقمه. وما أنشأه قبلها مجاني.
-- الحساب الجديد يأخذها بعد تأكيد رقمه برسالة، أو بريده لغير السعودي.
-- يمكن تشغيل الملف أكثر من مرة. للإيقاف: update public.points_config set mode = 'pilot';
-- ============================================================

-- gift: كيف يأخذ الهدية من لم يأخذها بعد (phone أو email)
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  have integer;
begin
  if me is null or not public.points_on(me) then return jsonb_build_object('on', false); end if;
  have := public.points_ready(me);
  return jsonb_build_object('on', true, 'balance', have,
    'prices', (select jsonb_object_agg(kind, points) from public.points_prices),
    'welcome', (select welcome from public.points_config),
    'gift', (select case when p.phone_normalized like '+966%' then 'phone' else 'email' end
               from public.points_accounts a join public.profiles p on p.id = a.user_id
              where a.user_id = me and a.gifted_at is null));
end $$;

create or replace function public.admin_points() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_app_admin() is not true then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'mode', (select mode from public.points_config),
    'gifts', (select count(*) from public.points_log where kind = 'welcome' and created_at >= date_trunc('month', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh'),
    'balances', coalesce((select jsonb_object_agg(p.phone_normalized, a.balance)
                            from public.points_accounts a join public.profiles p on p.id = a.user_id), '{}'::jsonb));
end $$;

do $$
declare
  cfg public.points_config;
  p record;
begin
  select * into cfg from public.points_config;
  for p in select id, phone_normalized from public.profiles where created_at < timestamptz '2027-01-01 00:00:00+00' loop
    perform public.points_ready(p.id);
    if (select gifted_at from public.points_accounts where user_id = p.id) is null then
      insert into public.points_gifts (who) values (encode(sha256(convert_to(cfg.salt || p.phone_normalized, 'UTF8')), 'hex')) on conflict do nothing;
      if found then
        insert into public.points_log (user_id, kind, delta) values (p.id, 'welcome', cfg.welcome);
        update public.points_accounts set balance = balance + cfg.welcome where user_id = p.id;
      end if;
      update public.points_accounts set gifted_at = now() where user_id = p.id;
    end if;
  end loop;
end $$;

update public.points_config set mode = 'on';

notify pgrst, 'reload schema';
