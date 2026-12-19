-- المشارك المحذوف اللي له مبالغ مسجلة يختفي من القائمة ويبقى في الحسابات
alter table public.event_participants add column if not exists removed_at timestamptz;
