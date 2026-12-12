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
