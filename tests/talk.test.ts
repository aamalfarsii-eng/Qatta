import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSeconds, latestPinned, nearestMessage, notificationFocus, parseMentions, splitMentions, timeAgo, unreadCount, upsertMessage } from "../src/lib/talkCore.ts";

const people = [
  { id: "a", displayName: "أحمد" },
  { id: "b", displayName: "أحمد علي" },
  { id: "c", displayName: "سارة" },
];

test("الإشارة تطابق أطول اسم أولاً وبلا تكرار", () => {
  assert.deepEqual(parseMentions("@أحمد علي جهّز السيارة و @سارة الحجز", people).sort(), ["b", "c"]);
  assert.deepEqual(parseMentions("@أحمد و@أحمد", people), ["a"]);
  assert.deepEqual(parseMentions("بدون إشارة", people), []);
});

test("تقسيم النص للعرض يميّز الإشارات", () => {
  const parts = splitMentions("يا @سارة شوفي", ["سارة", "أحمد"]);
  assert.deepEqual(parts, [
    { text: "يا ", mention: false },
    { text: "@سارة", mention: true },
    { text: " شوفي", mention: false },
  ]);
  assert.deepEqual(splitMentions("@ لا شيء", ["سارة"]), [{ text: "@ لا شيء", mention: false }]);
});

test("عدّ غير المقروء وآخر إعلان", () => {
  assert.equal(unreadCount([{ readAt: null }, { readAt: "x" }, { readAt: null }]), 2);
  const pinned = latestPinned([
    { pinned: true, createdAt: "2026-01-01" },
    { pinned: false, createdAt: "2026-03-01" },
    { pinned: true, createdAt: "2026-02-01" },
  ]);
  assert.equal(pinned?.createdAt, "2026-02-01");
  assert.equal(latestPinned([{ pinned: false, createdAt: "x" }]), null);
});

test("الوقت النسبي", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  assert.equal(timeAgo("2026-12-12T11:59:40Z", now), "الآن");
  assert.equal(timeAgo("2026-12-12T11:55:00Z", now), "قبل 5 د");
  assert.equal(timeAgo("2026-12-12T09:00:00Z", now), "قبل 3 س");
  assert.equal(timeAgo("2026-12-11T09:00:00Z", now), "أمس");
});

test("إدراج الرسالة مرتب وبلا تكرار", () => {
  let list = [{ id: "1", createdAt: "2026-01-02", body: "x" }];
  list = upsertMessage(list, { id: "0", createdAt: "2026-01-01", body: "y" });
  list = upsertMessage(list, { id: "1", createdAt: "2026-01-02", body: "z" });
  assert.deepEqual(list.map((m) => m.id + m.body), ["0y", "1z"]);
});

test("formatSeconds: مدة الرسالة الصوتية", () => {
  assert.equal(formatSeconds(0), "0:00");
  assert.equal(formatSeconds(7.4), "0:07");
  assert.equal(formatSeconds(85), "1:25");
  assert.equal(formatSeconds(-3), "0:00");
});

test("notificationFocus: كل نوع إشعار يفتح مكانه", () => {
  const at = "2026-12-13T10:00:00Z";
  assert.deepEqual(notificationFocus({ kind: "message", itemId: null, createdAt: at }), { view: "chat", at });
  assert.deepEqual(notificationFocus({ kind: "mention", itemId: null, createdAt: at }), { view: "chat", at });
  assert.deepEqual(notificationFocus({ kind: "announcement", itemId: null, createdAt: at }), { view: "chat", at });
  assert.deepEqual(notificationFocus({ kind: "comment", itemId: "i1", createdAt: at }), { view: "comments", itemId: "i1", at });
  assert.deepEqual(notificationFocus({ kind: "mention", itemId: "i1", createdAt: at }), { view: "comments", itemId: "i1", at });
  assert.deepEqual(notificationFocus({ kind: "suggestion", itemId: null, createdAt: at }), { view: "ideas" });
  assert.deepEqual(notificationFocus({ kind: "suggestion_status", itemId: null, createdAt: at }), { view: "ideas" });
  assert.equal(notificationFocus({ kind: "feedback_status", itemId: null, createdAt: at }), null);
});

test("nearestMessage: أقرب رسالة لوقت الإشعار", () => {
  const list = [
    { id: "a", createdAt: "2026-12-13T09:00:00Z" },
    { id: "b", createdAt: "2026-12-13T09:59:59.500Z" },
    { id: "c", createdAt: "2026-12-13T10:03:00Z" },
  ];
  assert.equal(nearestMessage(list, "2026-12-13T10:00:00Z")?.id, "b");
  assert.equal(nearestMessage(list, "2026-12-13T12:00:00Z"), null);
  assert.equal(nearestMessage([], "2026-12-13T10:00:00Z"), null);
});

test("inThread: العامة ما تخلط الخاص، والخاص بين الطرفين فقط", async () => {
  const { inThread } = await import("../src/lib/talkCore.ts");
  const me = "me", peer = "p", other = "o";
  const pub = { itemId: null, authorId: other, recipientId: null };
  const dmIn = { itemId: null, authorId: peer, recipientId: me };
  const dmOut = { itemId: null, authorId: me, recipientId: peer };
  const dmOther = { itemId: null, authorId: other, recipientId: me };
  const comment = { itemId: "i1", authorId: other, recipientId: null };
  assert.equal(inThread(pub, { itemId: null, me }), true);
  assert.equal(inThread(dmIn, { itemId: null, me }), false);
  assert.equal(inThread(comment, { itemId: null, me }), false);
  assert.equal(inThread(comment, { itemId: "i1", me }), true);
  assert.equal(inThread(dmIn, { itemId: null, peerId: peer, me }), true);
  assert.equal(inThread(dmOut, { itemId: null, peerId: peer, me }), true);
  assert.equal(inThread(dmOther, { itemId: null, peerId: peer, me }), false);
  assert.equal(inThread(pub, { itemId: null, peerId: peer, me }), false);
  // رسالة قديمة بلا الحقل (قبل الترحيل) تُعامل عامة
  assert.equal(inThread({ itemId: null, authorId: other }, { itemId: null, me }), true);
});

test("notificationFocus: الخاص يفتح المحادثة مع المرسل", () => {
  const at = "2026-12-13T10:00:00Z";
  assert.deepEqual(notificationFocus({ kind: "dm", itemId: null, createdAt: at, actorId: "u1" }), { view: "dm", peerId: "u1", at });
  assert.deepEqual(notificationFocus({ kind: "dm", itemId: null, createdAt: at }), { view: "dm" });
});
