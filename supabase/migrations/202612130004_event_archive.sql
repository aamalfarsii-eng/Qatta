-- الأرشيف: إخفاء حدث من القائمة وإرجاعه لاحقاً. إضافة عمود فقط، بلا حذف بيانات
alter table public.events add column if not exists archived_at timestamptz;
