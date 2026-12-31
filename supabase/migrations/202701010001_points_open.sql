-- ============================================================
-- فتح النقاط لكل المستخدمين (طلبها أحمد، 1 يناير 2027).
-- كل حساب موجود قبل الفتح يأخذ 100 نقطة مرة واحدة، حتى لو لم يؤكد رقمه. وما أنشأه قبلها مجاني.
-- الحساب الجديد يأخذها بعد تأكيد رقمه برسالة، أو بريده لغير السعودي.
-- يمكن تشغيل الملف أكثر من مرة. للإيقاف: update public.points_config set mode = 'pilot';
-- ============================================================
begin;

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

commit;
notify pgrst, 'reload schema';
