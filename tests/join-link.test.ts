import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/migrations/202612310001_join_links.sql", "utf8");

test("رابط الانضمام: من يفتحه لا يرى إلا اسم الحدث وصاحبه، ولا يضيف نفسه مباشرة", () => {
  const info = sql.slice(sql.indexOf("function public.join_info"), sql.indexOf("function public.join_by_invite"));
  assert.match(info, /jsonb_build_object\('event', e\.name, 'owner', p\.display_name\)/);
  assert.doesNotMatch(sql, /insert into public\.event_participants/);
});

test("رابط الانضمام: الإنشاء والإيقاف والطلبات ليست للزوار", () => {
  for (const f of ["event_invite(uuid, text)", "join_requests(uuid)", "clear_join_requests(uuid[])"]) {
    assert.ok(sql.includes(`revoke all on function public.${f} from public, anon;`), f);
    assert.ok(sql.includes(`grant execute on function public.${f} to authenticated;`), f);
  }
});
