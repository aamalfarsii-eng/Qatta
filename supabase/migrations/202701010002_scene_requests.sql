-- ============================================================
-- سجل مدن الرحلات اللي ما لها رسمة خاصة (طلبه أحمد، 1 يناير 2027).
-- كل ما فتح أحد رحلة مدينتها ما لها مشهد، التطبيق يرسل اسم المدينة ودولتها فقط (بدون أي بيانات شخصية)،
-- وهنا ينجمع عددها، عشان نرسم كل شهر المدينة الأكثر طلبًا.
-- القراءة من لوحة Supabase وأدوات الخادم فقط، والتطبيق يكتب ولا يقرأ. يمكن تشغيل الملف أكثر من مرة.
-- ============================================================
begin;

create table if not exists public.scene_requests (
  city_key   text primary key,
  city       text not null,
  country    text,
  hits       integer not null default 1,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);

alter table public.scene_requests enable row level security;
revoke all on table public.scene_requests from anon, authenticated;

create or replace function public.log_missing_scene(p_city text, p_country text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c text := left(btrim(coalesce(p_city, '')), 60);
begin
  if auth.uid() is null or c = '' then return; end if;
  insert into public.scene_requests (city_key, city, country)
  values (lower(c), c, nullif(left(btrim(coalesce(p_country, '')), 40), ''))
  on conflict (city_key) do update
    set hits = public.scene_requests.hits + 1,
        last_seen = now(),
        country = coalesce(public.scene_requests.country, excluded.country);
end $$;

revoke all on function public.log_missing_scene(text, text) from public, anon;
grant execute on function public.log_missing_scene(text, text) to authenticated;

commit;
