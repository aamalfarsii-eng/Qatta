-- ============================================================
-- النقاط بدون بيع (المرحلة الثانية من خطة النقاط): رصيد، هدية ترحيب، خصم وإرجاع، وشحن من الأدمن.
-- تعمل على حساب الأدمن فقط (mode = pilot). بقية المستخدمين لا يُخصم منهم شيء ولا يرون شيئًا.
-- لا يغيّر أي حدث أو مشروع أو دفتر موجود، ويمكن تشغيل الملف أكثر من مرة.
-- ============================================================
begin;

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

commit;
notify pgrst, 'reload schema';
