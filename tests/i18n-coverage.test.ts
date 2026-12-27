import { test } from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/lib/i18n.ts";
import { arabicTexts, tsxFiles } from "./support/arabicText.ts";

// نصوص لا تحتاج ترجمة، وسبب كل واحد. أضف هنا فقط ما لا يراه مستخدم الواجهة الإنجليزية نصًا مستقلًا.
const SKIP: Record<string, string[]> = {
  // وصف الموقع لمحركات البحث والمشاركة، عربي دائمًا
  "app/layout.tsx": ["خطط ميزانية سفرتك أو مناسبتك، قارن المخطط بالفعلي، وقسّم القطة بين المشاركين بأقل عدد من التحويلات.", "خطط الميزانية، قارن المخطط بالفعلي، وقسّم القطة بأقل عدد من التحويلات."],
  "app/share/[token]/page.tsx": ["ملخص الميزانية (المخطط مقابل الفعلي) والبنود وتسوية القطة."],
  // زر اللغة يعرض اللغتين معًا
  "components/LangSwitch.tsx": ["Language / اللغة"],
  // أجزاء من نص أكبر له ترجمة كاملة في القاموس
  "components/bills/BillReport.tsx": ["77 عن الشهر السابق"],
  "components/bills/Bills.tsx": ["تمت إضافة 7 وتجاوز 7 من الأرقام الموجودة.7", "أرقام أعيد تخصيصها: 7"],
  "components/events/EventSummaryPanel.tsx": ["· الفعلي 7", "· حوّل 7", "· استلم 7"],
  "components/participants/ParticipantsManager.tsx": ["، و7 موجودين من قبل"],
  "components/projects/ProjectBoard.tsx": ["· المدفوع تجاوزها بـ 7"],
  // حروف وأسماء ملفات ومقارنات داخلية
  "components/events/EventsDashboard.tsx": ["ح"],
  "components/projects/ContractPanel.tsx": ["لمالك"],
  "components/projects/ProjectAttachment.tsx": ["مرفق-7"],
  "components/projects/ProjectExtras.tsx": ["حسبة-7.xlsx"],
  "components/projects/ProjectRecords.tsx": ["ا"],
  "components/talk/ChatThread.tsx": ["ا"],
  // حروف أسماء المشاركين في رسوم جولة الافتتاح
  "components/native/IntroTour.tsx": ["أ", "س", "م", "ن"],
};

test("كل نص عربي في الواجهة له ترجمة إنجليزية", () => {
  const missing: string[] = [];
  let seen = 0;
  for (const file of tsxFiles("src")) {
    const name = file.replace(/\\/g, "/").replace("src/", "");
    for (const { text, line } of arabicTexts(file)) {
      seen++;
      if (translate(text, "en") == null && !SKIP[name]?.includes(text)) missing.push(`${name}:${line}  ${text}`);
    }
  }
  assert.ok(seen > 2000, `استُخرج ${seen} نصًا فقط، تحقق من المستخرج`);
  assert.deepEqual(missing, [], "أضف الترجمة في src/lib/i18n-en.ts");
});

test("النصوص المركبة تُترجم كاملة", () => {
  const cases: Record<string, string> = {
    "تكلفته 10 · دفع 20 · حوّل 5": "Cost 10 · paid 20 · sent 5",
    "زيادة 40 عن الشهر السابق": "40 more than last month",
    "أُضيف 2، و1 موجودين من قبل": "Added 2; 1 were already there",
    "باقي للتخطيط 10 · المدفوع تجاوزها بـ 3": "10 left to plan · paid is over it by 3",
    "تمت إضافة 3 وتجاوز 1 من الأرقام الموجودة. أرقام أعيد تخصيصها: 9": "Added 3, skipped 1 existing numbers. Renumbered: 9",
    "المستلم: Sara": "Received by: Sara",
    "المبلغ المسترجع (SAR)": "Refund amount (SAR)",
  };
  for (const [ar, en] of Object.entries(cases)) assert.equal(translate(ar, "en"), en);
});
