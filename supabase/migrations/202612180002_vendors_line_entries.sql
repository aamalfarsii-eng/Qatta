-- H6: كيان "جهة" (مقاول/مورد) لكل مشروع، و M8: سجل حركات المصروف المتغير.
-- ترحيل إضافي فقط: جداول جديدة، لا يغيّر ولا يحذف أي بيانات موجودة.

-- ===== H6 جهات المشروع =====
create table if not exists public.project_vendors(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 120),
  kind text not null default 'contractor' check(kind in ('contractor','supplier','other')),
  phone text check(phone is null or phone ~ '^\+?[0-9]{6,16}$'),
  cr_number text check(cr_number is null or length(cr_number)<=40),
  note text not null default '' check(length(note)<=2000),
  rating smallint check(rating is null or rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_vendors_event on public.project_vendors(event_id,name);
alter table public.project_vendors enable row level security;
revoke all on public.project_vendors from public,anon,authenticated;
grant select,insert,update,delete on public.project_vendors to authenticated;
drop policy if exists lead_vendors on public.project_vendors;
create policy lead_vendors on public.project_vendors for all to authenticated
  using(public.project_docs_allowed(event_id)) with check(public.project_docs_allowed(event_id));
drop trigger if exists project_vendors_touch on public.project_vendors;
create trigger project_vendors_touch before update on public.project_vendors
  for each row execute function public.touch_updated_at();

-- ===== M8 حركات سطر المصروف =====
create table if not exists public.money_line_entries(
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  line_id uuid not null references public.money_lines(id) on delete cascade,
  amount numeric(14,2) not null check(amount>0),
  spent_on date not null default current_date,
  note text check(note is null or length(note)<=300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists money_line_entries_line on public.money_line_entries(line_id,spent_on desc);
create index if not exists money_line_entries_household on public.money_line_entries(household_id);
alter table public.money_line_entries enable row level security;
revoke all on public.money_line_entries from public,anon,authenticated;
grant select,insert,delete on public.money_line_entries to authenticated;

-- القراءة: من يرى السطر نفسه (سياسة money_lines تُطبّق داخل الاستعلام الفرعي)
drop policy if exists money_line_entries_select on public.money_line_entries;
create policy money_line_entries_select on public.money_line_entries for select to authenticated
  using(exists(select 1 from public.money_lines l where l.id=line_id and l.household_id=money_line_entries.household_id));

-- الكتابة: نفس شروط تعديل السطر (عضو يحق له التعديل، صاحب السطر أو المدير، والشهر غير مقفل)
drop policy if exists money_line_entries_insert on public.money_line_entries;
create policy money_line_entries_insert on public.money_line_entries for insert to authenticated
  with check(exists(select 1 from public.money_lines l where l.id=line_id and l.household_id=money_line_entries.household_id
    and public.can_edit_household(l.household_id)
    and (public.is_household_manager(l.household_id) or public.member_is_me(l.owner_id))
    and (not l.is_private or public.member_is_me(l.owner_id))
    and not public.money_month_closed(l.household_id,l.month_key)));
drop policy if exists money_line_entries_delete on public.money_line_entries;
create policy money_line_entries_delete on public.money_line_entries for delete to authenticated
  using(exists(select 1 from public.money_lines l where l.id=line_id and l.household_id=money_line_entries.household_id
    and public.can_edit_household(l.household_id)
    and (public.is_household_manager(l.household_id) or public.member_is_me(l.owner_id))
    and (not l.is_private or public.member_is_me(l.owner_id))
    and not public.money_month_closed(l.household_id,l.month_key)));
