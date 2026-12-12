-- القطة الشهرية: تغيير حصة الشخص يسري من شهر معيّن، والشهور السابقة تبقى بحصتها.
-- عمود جديد فقط: [{ "from": "YYYY-MM", "weight": 2 }, ...]. فارغ = نفس الحصة لكل الشهور.
alter table public.event_participants
  add column if not exists weight_history jsonb
  check (weight_history is null or jsonb_typeof(weight_history) = 'array');
