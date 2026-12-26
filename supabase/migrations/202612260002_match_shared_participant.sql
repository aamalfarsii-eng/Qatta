-- ============================================================
-- رابط المشاركة لا يحمل شيئًا من أرقام جوالات المشاركين.
-- من يكتب رقمه في الصفحة يُطابَق داخل الخادم ويرجع معرّف المشارك فقط.
-- لا تغيير على أي بيانات.
-- ============================================================
create or replace function public.match_shared_participant(token text, phone text)
returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.event_participants p
    join public.events e on e.id = p.event_id
   where e.share_token = match_shared_participant.token
     and match_shared_participant.phone ~ '^\+[0-9]{8,15}$'
     and p.phone_normalized = match_shared_participant.phone
   order by p.created_at limit 1
$$;
revoke execute on function public.match_shared_participant(text, text) from public;
grant execute on function public.match_shared_participant(text, text) to anon, authenticated;
