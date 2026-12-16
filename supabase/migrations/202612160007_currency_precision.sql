set local lock_timeout='2s';
set local statement_timeout='15s';
alter table public.events alter column total_budget type numeric(15,3);
alter table public.expense_items alter column planned_amount type numeric(15,3), alter column actual_amount type numeric(15,3), alter column exchange_rate type numeric(16,8);
alter table public.budget_categories alter column allocated_amount type numeric(15,3);
alter table public.settlements alter column amount type numeric(15,3);
