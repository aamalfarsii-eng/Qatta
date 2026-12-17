-- M10: حذف الحساب من داخل التطبيق (مطلوب لمتجر Apple).
-- يحذف مستخدم Auth الحالي فقط، وتتولى قيود ON DELETE CASCADE الباقي:
-- الملف الشخصي، والأحداث والمشاريع والبيوت التي يملكها (تُحذف للجميع)، ورسائله وإشعاراته وفواتيره المتزامنة.
-- مشاركته في أحداث الآخرين تبقى كمشارك بلا حساب (profile_id = null).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
