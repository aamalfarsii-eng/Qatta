-- تنظيف تحذيرات أمان قديمة بلا تغيير في السلوك:
-- تثبيت search_path، ومنع غير المسجلين من البحث عن الحسابات، ودالة المشغّل لا تُستدعى مباشرة.
-- دوال رابط المشاركة (get_shared_event, shared_upsert_item, shared_delete_item) تبقى متاحة للضيوف عمداً.
alter function public.auth_phone() set search_path = public;
alter function public.touch_updated_at() set search_path = public;
revoke execute on function public.search_profiles(text) from public, anon;
grant execute on function public.search_profiles(text) to authenticated;
revoke execute on function public.link_participants_to_profile() from public, anon, authenticated;
