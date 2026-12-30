import { test } from "node:test";
import assert from "node:assert/strict";
import { debtors, groupReminderText, reminderText } from "../src/lib/reminders.ts";
import type { EventBundle } from "../src/types/budget.ts";

const person = (id: string, displayName: string, phoneNormalized: string | null = null) => ({ id, eventId: "e", profileId: null, displayName, phoneNormalized, weight: 1, createdAt: "" });
const paid = (id: string, by: string, amount: number) => ({ id, eventId: "e", categoryKey: "food", title: id, status: "paid", currency: "SAR", exchangeRate: 1, plannedAmount: amount, actualAmount: amount, paidByParticipantId: by, excludedParticipantIds: [], dueDate: null, createdAt: "" });
const make = (items: unknown[], settlements: unknown[] = []) => ({
  event: { id: "e", name: "سفرة أبها", type: "trip", baseCurrency: "SAR", contingencyPercent: 0, ownerId: "o" },
  participants: [person("a", "أحمد"), person("b", "سارة", "+966500000002"), person("c", "ماجد")],
  categories: [], items, settlements,
}) as unknown as EventBundle;
const o = { title: "سفرة أبها", currency: "SAR" };

test("كل من عليه مبلغ مرة واحدة، وصاحب الجهاز لا يذكّر نفسه", () => {
  const b = make([paid("عشاء", "a", 300)]);
  assert.deepEqual(debtors(b, "a").map((d) => [d.id, d.total]).sort(), [["b", 100], ["c", 100]]);
  assert.deepEqual(debtors(b, "b").map((d) => d.id), ["c"]);
});

test("من يحوّل لشخصين تصله رسالة واحدة بالمبلغين", () => {
  const list = debtors(make([paid("عشاء", "a", 300), paid("فندق", "b", 300)]), "a");
  assert.equal(list.length, 1);
  assert.equal(list[0].owes.length, 2);
  assert.equal(list[0].total, 200);
  const text = reminderText(list[0], o);
  assert.match(text, /هلا ماجد/);
  assert.match(text, /إلى أحمد/);
  assert.match(text, /إلى سارة/);
});

test("التحويل المسجل ينقص من التذكير، ومن خلّص لا يُذكّر", () => {
  const s = (from: string, amount: number) => ({ id: from, eventId: "e", fromParticipantId: from, toParticipantId: "a", amount, completedAt: "" });
  const list = debtors(make([paid("عشاء", "a", 300)], [s("b", 100), s("c", 40)]), "a");
  assert.deepEqual(list.map((d) => [d.id, d.total]), [["c", 60]]);
});

test("الكلمة الإضافية والرابط يظهران فقط إذا طُلبا، ورسالة القروب فيها الكل", () => {
  const list = debtors(make([paid("عشاء", "a", 300)]), "a");
  assert.doesNotMatch(reminderText(list[0], o), /التفاصيل/);
  const full = reminderText(list[0], { ...o, note: " قبل الخميس ", url: "https://x/share/t" });
  assert.match(full, /\nقبل الخميس\n/);
  assert.match(full, /https:\/\/x\/share\/t/);
  const group = groupReminderText(list, o);
  assert.match(group, /سارة/);
  assert.match(group, /ماجد/);
});
