-- قطة: تقسيم مخصص (مبالغ/نسب)، عدة دافعين للبند، وتأكيد استلام التحويل مع إثبات.
-- إضافة أعمدة اختيارية فقط. البنود والتحويلات القديمة تبقى كما هي (null = السلوك السابق).
set local lock_timeout='2s';
set local statement_timeout='15s';

alter table public.expense_items
  add column if not exists split_rule jsonb,
  add column if not exists payers jsonb;

alter table public.expense_items
  add constraint expense_items_split_rule_shape check (
    split_rule is null or (
      jsonb_typeof(split_rule) = 'object'
      and split_rule->>'mode' in ('weight','amount','percent')
      and jsonb_typeof(split_rule->'shares') = 'object'
    )
  ) not valid,
  add constraint expense_items_payers_shape check (
    payers is null or (jsonb_typeof(payers) = 'array' and jsonb_array_length(payers) <= 50)
  ) not valid;

alter table public.settlements
  add column if not exists confirmation text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists proof_path text,
  add column if not exists note text;

alter table public.settlements
  add constraint settlements_confirmation_values check (confirmation is null or confirmation in ('pending','confirmed')) not valid,
  add constraint settlements_note_length check (note is null or char_length(note) <= 500) not valid,
  add constraint settlements_proof_path_shape check (proof_path is null or char_length(proof_path) <= 300) not valid;
