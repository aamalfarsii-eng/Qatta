begin;

alter table public.events
  add column if not exists project_phases jsonb not null default '[]'::jsonb,
  drop constraint if exists events_type_check,
  add constraint events_type_check check (type in ('trip', 'party', 'birthday', 'occasion', 'project'));

alter table public.budget_categories
  drop constraint if exists budget_categories_key_check,
  add constraint budget_categories_key_check check (
    key in ('transport', 'lodging', 'activities', 'food', 'supplies') or key ~ '^custom-[0-9a-f-]+$'
  );

alter table public.expense_items
  add column if not exists project_phase_id uuid,
  drop constraint if exists expense_items_category_key_check,
  add constraint expense_items_category_key_check check (
    category_key in ('transport', 'lodging', 'activities', 'food', 'supplies') or category_key ~ '^custom-[0-9a-f-]+$'
  );

commit;
