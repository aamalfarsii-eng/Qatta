-- ============================================================
-- اعتماد المستخلص رسميًا
-- المستخلص يُحفظ سجلًا في project_records (kind = 'claim') مربوطًا بعقده.
-- دورته: مسودة ← مرفوع للاعتماد ← معتمد أو مرفوض.
-- الاعتماد والرفض لمالك المشروع وحده، ويُختم باسمه ووقته من الخادم،
-- والمستخلص المعتمد يُقفل فلا يتغير شيء فيه. كل خطوة تنكتب في سجل المشروع.
-- إضافة فقط: أعمدة جديدة، والسجلات الحالية لا تتغير.
-- ============================================================

alter table public.project_records drop constraint if exists project_records_kind_check;
alter table public.project_records add constraint project_records_kind_check
  check (kind in ('contract', 'plan', 'proof', 'claim'));

alter table public.project_records add column if not exists contract_id uuid references public.project_records (id) on delete set null;
alter table public.project_records add column if not exists claim_status text;
alter table public.project_records add column if not exists decided_by uuid references public.profiles (id) on delete set null;
alter table public.project_records add column if not exists decided_by_name text;
alter table public.project_records add column if not exists decided_at timestamptz;
alter table public.project_records add column if not exists decision_note text;

alter table public.project_records drop constraint if exists project_records_claim_check;
alter table public.project_records add constraint project_records_claim_check check (
  (kind = 'claim' and claim_status in ('draft', 'submitted', 'approved', 'rejected') and contract_id is not null)
  or (kind <> 'claim' and claim_status is null and contract_id is null and decided_by is null and decided_at is null)
);
alter table public.project_records drop constraint if exists project_records_note_check;
alter table public.project_records add constraint project_records_note_check check (decision_note is null or length(decision_note) <= 1000);

create index if not exists project_records_contract_idx on public.project_records (contract_id) where contract_id is not null;

create or replace function public.guard_claim() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  is_owner boolean;
  nm text;
begin
  if new.kind <> 'claim' then return new; end if;
  is_owner := exists (select 1 from public.events where id = new.event_id and owner_id = auth.uid());

  -- العقد لازم يكون عقدًا في نفس المشروع
  if not exists (select 1 from public.project_records c where c.id = new.contract_id and c.event_id = new.event_id and c.kind = 'contract') then
    raise exception 'المستخلص لازم يرتبط بعقد في نفس المشروع' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.claim_status not in ('draft', 'submitted') then
      raise exception 'المستخلص يبدأ مسودة أو مرفوعًا للاعتماد' using errcode = '42501';
    end if;
    new.decided_by := null; new.decided_by_name := null; new.decided_at := null; new.decision_note := null;
    return new;
  end if;

  -- بعد القرار: المعتمد مقفل تمامًا، والمرفوض يرجع مسودة للتعديل فقط
  if old.claim_status = 'approved' then
    raise exception 'المستخلص معتمد ولا يمكن تعديله' using errcode = '42501';
  end if;
  if new.contract_id is distinct from old.contract_id then
    raise exception 'لا يمكن نقل المستخلص لعقد آخر' using errcode = '42501';
  end if;

  if new.claim_status in ('approved', 'rejected') and new.claim_status is distinct from old.claim_status then
    if not is_owner then
      raise exception 'الاعتماد والرفض لمالك المشروع' using errcode = '42501';
    end if;
    if old.claim_status <> 'submitted' then
      raise exception 'يُعتمد المستخلص بعد رفعه للاعتماد' using errcode = '42501';
    end if;
    -- الاعتماد على نفس الأرقام اللي رُفعت: ما يتغير معه شيء غير القرار
    if new.title is distinct from old.title or new.body is distinct from old.body or new.amount is distinct from old.amount then
      raise exception 'اعتمد المستخلص كما رُفع، أو ارفضه ليُعدّل' using errcode = '42501';
    end if;
    select display_name into nm from public.profiles where id = auth.uid();
    new.decided_by := auth.uid();
    new.decided_by_name := coalesce(nm, '');
    new.decided_at := now();
    return new;
  end if;

  if new.claim_status = 'approved' then
    raise exception 'الاعتماد لمالك المشروع' using errcode = '42501';
  end if;
  -- أي تعديل آخر (مسودة، رفع، إرجاع المرفوض مسودة) يمسح القرار السابق ما عدا ملاحظة الرفض
  if new.claim_status = 'rejected' then
    if new.title is distinct from old.title or new.body is distinct from old.body or new.amount is distinct from old.amount then
      raise exception 'المرفوض يرجع مسودة قبل تعديله' using errcode = '42501';
    end if;
    new.decided_by := old.decided_by; new.decided_by_name := old.decided_by_name; new.decided_at := old.decided_at;
    new.decision_note := old.decision_note;
    return new;
  end if;
  new.decided_by := null; new.decided_by_name := null; new.decided_at := null;
  if new.claim_status = 'submitted' then new.decision_note := null; end if;
  return new;
end $$;
revoke execute on function public.guard_claim() from public, anon, authenticated;
drop trigger if exists guard_claim on public.project_records;
create trigger guard_claim before insert or update on public.project_records
  for each row execute function public.guard_claim();

-- سجل المشروع: نكتب حالة المستخلص مع عنوانه حتى يظهر «اعتمد» و«رفض» بوضوح
create or replace function public.project_activity_log() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; eid uuid; lbl text;
begin
 if tg_op='UPDATE' and (to_jsonb(old)-'updated_at')=(to_jsonb(new)-'updated_at') then return null; end if;
 item:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 eid:=(item->>'event_id')::uuid;
 lbl:=left(item->>'title',180);
 if item->>'kind'='claim' then
  lbl:=left(lbl||' · '||case item->>'claim_status' when 'draft' then 'مسودة' when 'submitted' then 'مرفوع للاعتماد' when 'approved' then 'معتمد' when 'rejected' then 'مرفوض' else '' end,180);
 end if;
 if exists(select 1 from public.events where id=eid and type='project') then
 insert into public.project_history(event_id,actor,actor_name,source,action,label)
 values(eid,auth.uid(),(select display_name from public.profiles where id=auth.uid()),coalesce(item->>'kind',tg_table_name),tg_op,lbl);
 end if;
 return null;
end $$;
revoke all on function public.project_activity_log() from public,anon,authenticated;
