// من سجّل برقم أضفته ولم يؤكده برسالة (الأرقام غير السعودية): لا يدخل قبل موافقة صاحب الحدث أو مدير البيت
import { getSupabase } from "./supabase";

export interface PendingPerson { rowId: string; person: string; name: string }

/** target: معرّف الحدث أو البيت. قائمة فارغة إذا لم تُفعّل الميزة في قاعدة البيانات أو انقطع الاتصال */
export async function pendingPeople(target: string): Promise<PendingPerson[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.rpc("pending_people", { target });
  if (error || !Array.isArray(data)) return [];
  return data.map((r: { row_id: string; person: string; display_name: string }) => ({ rowId: r.row_id, person: r.person, name: r.display_name }));
}

export async function approvePerson(p: PendingPerson): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("تعذّرت الموافقة. حاول مرة ثانية.");
  const { data, error } = await sb.rpc("approve_person", { row_id: p.rowId, person: p.person });
  if (error || data !== true) throw new Error("تعذّرت الموافقة. حاول مرة ثانية.");
}
