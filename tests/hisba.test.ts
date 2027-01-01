import test from 'node:test';
import assert from 'node:assert/strict';
import { explicitDraft, startQuickAdd, takeQuickAdd } from '../src/lib/quickAdd.ts';

test("اختيار المصروف والمخطط والاسترجاع مستقل عن تاريخ الرحلة", () => {
  for (const intent of ["paid","planned","refund"] as const) {
    startQuickAdd({ eventId: "abha", kind: "manual", amount: 100, intent });
    const q = takeQuickAdd("abha");
    assert.ok(q?.kind==="manual" && q.intent===intent);
    const d = explicitDraft(q.amount, q.intent);
    assert.equal(d.status, intent==="planned" ? "planned" : "paid");
    assert.equal(d.actualAmount, intent==="planned" ? undefined : intent==="refund" ? -100 : 100);
    assert.equal(d.plannedAmount, intent==="refund" ? 0 : 100);
    assert.equal(takeQuickAdd("abha"),null);
  }
  assert.equal(explicitDraft(null,"paid").status,"paid");
  assert.equal(explicitDraft(null,"refund").refundIntent,true);
});
