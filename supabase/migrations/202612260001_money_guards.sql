-- ============================================================
-- قواعد حماية المبالغ (وافق عليها أحمد 26 ديسمبر 2026).
-- الواجهة تعيد القراءة قبل الحفظ، وهذي القواعد تمنع الحالة نفسها لو ضغط جهازان في نفس اللحظة
-- أو جاء الطلب من خارج الواجهة. إضافة فقط: لا تغيّر أي بيانات موجودة، ويمكن تشغيله أكثر من مرة.
-- ============================================================

-- 1) لا يُسحب من فائض أكثر من رصيده
create or replace function public.guard_pocket_balance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bal numeric;
begin
  if new.status <> 'done' or new.from_kind <> 'pocket' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'done' and old.from_kind = 'pocket' and old.from_ref = new.from_ref and new.amount <= old.amount then
    return new;
  end if;
  -- قفل صف الفائض: السحب الثاني ينتظر الأول ثم يرى رصيده الجديد
  perform 1 from public.pockets p where p.id::text = new.from_ref and p.household_id = new.household_id for update;
  select coalesce(sum(case when t.to_kind = 'pocket' and t.to_ref = new.from_ref then t.amount else 0 end), 0)
       - coalesce(sum(case when t.from_kind = 'pocket' and t.from_ref = new.from_ref then t.amount else 0 end), 0)
    into bal
    from public.money_transfers t
   where t.household_id = new.household_id and t.status = 'done' and t.id <> new.id;
  if new.amount > bal then
    raise exception 'المبلغ أكبر من رصيد الفائض' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function public.guard_pocket_balance() from public, anon, authenticated;
drop trigger if exists guard_pocket_balance on public.money_transfers;
create trigger guard_pocket_balance before insert or update on public.money_transfers
  for each row execute function public.guard_pocket_balance();

-- 2) مستخلص واحد فقط بانتظار الاعتماد لكل عقد، 3) أمر التغيير يعتمده مالك المشروع
create or replace function public.guard_record_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  approved constant text := '(^|\n)(حالة الموافقة|Approval status)[ \t]*[—:][ \t]*معتمد[ \t]*(\n|$)';
begin
  if new.kind = 'claim' and new.claim_status = 'submitted' and (tg_op = 'INSERT' or old.claim_status is distinct from 'submitted') then
    perform 1 from public.project_records c where c.id = new.contract_id for update;
    if exists (select 1 from public.project_records r where r.contract_id = new.contract_id and r.kind = 'claim' and r.claim_status = 'submitted' and r.id <> new.id) then
      raise exception 'يوجد مستخلص مرفوع للاعتماد لنفس العقد' using errcode = '23514';
    end if;
  end if;
  if new.kind = 'proof' and new.title like 'عمل إضافي%' and new.body ~ approved
     and not exists (select 1 from public.events e where e.id = new.event_id and e.owner_id = auth.uid())
     and auth.uid() is not null
     and (tg_op = 'INSERT' or old.body !~ approved or old.title not like 'عمل إضافي%'
          or new.amount is distinct from old.amount or new.contractor is distinct from old.contractor) then
    raise exception 'اعتماد أمر التغيير لمالك المشروع' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.guard_record_approval() from public, anon, authenticated;
drop trigger if exists guard_record_approval on public.project_records;
create trigger guard_record_approval before insert or update on public.project_records
  for each row execute function public.guard_record_approval();
