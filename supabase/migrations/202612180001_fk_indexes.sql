-- فهارس تسرّع القراءة والحذف المرتبط (إضافة فقط، لا تغيّر أي بيانات)
create index if not exists app_feedback_user_id_idx on public.app_feedback (user_id);
create index if not exists event_messages_author_id_idx on public.event_messages (author_id);
create index if not exists event_suggestions_author_id_idx on public.event_suggestions (author_id);
create index if not exists expense_items_paid_by_participant_id_idx on public.expense_items (paid_by_participant_id);
create index if not exists expense_splits_participant_id_idx on public.expense_splits (participant_id);
create index if not exists money_activity_actor_id_idx on public.money_activity (actor_id);
create index if not exists money_lines_owner_id_idx on public.money_lines (owner_id);
create index if not exists money_months_closed_by_idx on public.money_months (closed_by);
create index if not exists money_months_reopened_by_idx on public.money_months (reopened_by);
create index if not exists money_transfers_created_by_idx on public.money_transfers (created_by);
create index if not exists money_transfers_decided_by_idx on public.money_transfers (decided_by);
create index if not exists money_transfers_private_to_idx on public.money_transfers (private_to);
create index if not exists notifications_event_id_idx on public.notifications (event_id);
create index if not exists pockets_owner_id_idx on public.pockets (owner_id);
create index if not exists settlements_from_participant_id_idx on public.settlements (from_participant_id);
create index if not exists settlements_to_participant_id_idx on public.settlements (to_participant_id);
