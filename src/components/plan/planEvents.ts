// زر + في الشريط السفلي وهو على «مصروف البيت»: يطلب من صفحة الشهر فتح اختيار نوع السطر
export const PLAN_ADD_EVENT = "qatta-plan-add";

// طلب إضافة من قسم آخر (مثل النظرة العامة): قد يصل قبل أن ينرسم مصروف البيت، فيبقى معلّقًا حتى يأخذه
let pendingAdd = false;
export function requestPlanAdd(): void {
  pendingAdd = true;
  window.dispatchEvent(new Event(PLAN_ADD_EVENT));
}
export function takePlanAdd(): boolean {
  const was = pendingAdd;
  pendingAdd = false;
  return was;
}
