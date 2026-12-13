-- حد استخدام يومي لكل مستخدم لميزات الذكاء الاصطناعي (مساعد السفر)
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (char_length(kind) between 1 and 40),
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day, kind)
);

alter table public.ai_usage enable row level security;

drop policy if exists ai_usage_select_own on public.ai_usage;
create policy ai_usage_select_own on public.ai_usage
  for select to authenticated
  using (user_id = (select auth.uid()));

-- يزيد العداد ويرجع المتبقي اليوم، أو -1 إذا انتهى الحد (بتوقيت الرياض)
create or replace function public.bump_ai_usage(p_kind text, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Riyadh')::date;
  used integer;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'bad limit';
  end if;
  insert into public.ai_usage (user_id, day, kind, count)
  values (uid, today, p_kind, 1)
  on conflict (user_id, day, kind)
    do update set count = public.ai_usage.count + 1
    where public.ai_usage.count < p_limit
  returning count into used;
  if used is null then
    return -1;
  end if;
  return p_limit - used;
end;
$$;

revoke all on function public.bump_ai_usage(text, integer) from public, anon;
grant execute on function public.bump_ai_usage(text, integer) to authenticated;
