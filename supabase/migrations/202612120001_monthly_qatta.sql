-- القطة الشهرية: قطة واحدة تمتد بالشهور، لكل شهر بنوده وتسويته.
-- يحتاج تشغيل 202612110001_projects.sql قبله.
begin;

-- الحدث: نوع جديد «monthly» وقائمة الشهور (المفتاح YYYY-MM، الحالة، الإقفال وإعادة الفتح)
alter table public.events
  add column if not exists qatta_months jsonb not null default '[]'::jsonb,
  drop constraint if exists events_type_check,
  add constraint events_type_check check (type in ('trip', 'party', 'birthday', 'occasion', 'project', 'monthly'));

-- الأشخاص يبقون على مستوى القطة، ولكل شخص شهر البداية وشهر الخروج
alter table public.event_participants
  add column if not exists active_from text check (active_from is null or active_from ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  add column if not exists active_to   text check (active_to   is null or active_to   ~ '^\d{4}-(0[1-9]|1[0-2])$');

-- البنود والتسويات تُربط بالشهر
alter table public.expense_items
  add column if not exists month_key text check (month_key is null or month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  add column if not exists recurring boolean not null default false;

alter table public.settlements
  add column if not exists month_key text check (month_key is null or month_key ~ '^\d{4}-(0[1-9]|1[0-2])$');

create index if not exists expense_items_event_month_idx on public.expense_items (event_id, month_key);

-- رابط المشاركة: البند الجديد يحفظ شهره، والتعديل لا يغيّر شهر بند موجود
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

commit;
