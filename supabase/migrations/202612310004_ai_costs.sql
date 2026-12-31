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

notify pgrst, 'reload schema';
