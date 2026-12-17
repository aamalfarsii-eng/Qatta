-- ============================================================
-- حجوزات الرحلة (طيران، فنادق، تذاكر، سيارات) مع المدن ومستندات الحجز
-- تُحفظ داخل الحدث نفسه مثل مراحل المشروع، فتتبع صلاحيات الحدث الحالية كما هي.
-- إضافة فقط: عمود جديد بقيمة فارغة، والأحداث الحالية لا تتغير.
-- ============================================================
alter table public.events add column if not exists trip_bookings jsonb not null default '[]'::jsonb;

alter table public.events drop constraint if exists events_trip_bookings_check;
alter table public.events add constraint events_trip_bookings_check check (
  jsonb_typeof(trip_bookings) = 'array'
  and jsonb_array_length(trip_bookings) <= 60
  and pg_column_size(trip_bookings) <= 400000
);

-- رابط المشاركة العام لا يكشف الحجوزات (أرقام التأكيد ومستنداتها): نفس الدالة الحالية مع حذف العمود
create or replace function public.get_shared_event(token text)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare ev public.events; result jsonb;
begin
  select * into ev from public.events where share_token = token;
  if not found then return null; end if;

  select jsonb_build_object(
    'event', to_jsonb(ev) - 'trip_bookings',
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
grant execute on function public.get_shared_event(text) to anon, authenticated;
