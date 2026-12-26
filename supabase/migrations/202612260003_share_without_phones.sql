-- يُطبَّق بعد نشر الواجهة التي تستخدم match_shared_participant (202612260002)
create or replace function public.get_shared_event(token text)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare ev public.events; result jsonb;
begin
  select * into ev from public.events where share_token = token;
  if not found then return null; end if;

  select jsonb_build_object(
    'event', to_jsonb(ev) - 'trip_bookings',
    -- لا رقم ولا بصمة ولا جزء من الرقم: صفحة المشاركة تسأل match_shared_participant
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
grant execute on function public.get_shared_event(text) to anon, authenticated;
