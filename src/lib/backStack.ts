// زر الرجوع في الجوال (وزر الرجوع في المتصفح) يقفل آخر نافذة مفتوحة داخل التطبيق
// بدل ما يطلع من التطبيق. كل نافذة تسجّل خطوة في التاريخ، والرجوع يقفل آخر خطوة فقط.

type Entry = { id: string; close: () => void };
const stack: Entry[] = [];
let listening = false;
// خطوات انقفلت نوافذها وفوقها خطوة أحدث: تبقى في تاريخ المتصفح فنتخطاها عند الوصول إليها
const dead = new Set<string>();

function onPop() {
  // الخطوة الحالية بعد الرجوع: كل نافذة فوقها انقفلت
  const here = (history.state as { hasbaBack?: string } | null)?.hasbaBack;
  if (here && dead.delete(here)) return history.back();
  while (stack.length && stack[stack.length - 1].id !== here) {
    const top = stack.pop()!;
    try { top.close(); } catch { /* النافذة انقفلت أصلًا */ }
  }
}

/** يسجّل نافذة مفتوحة. يرجّع دالة تُستدعى لما تنقفل النافذة من زرها (تشيل خطوتها من التاريخ) */
export function pushBack(close: () => void, eventPage = false): () => void {
  if (typeof window === "undefined") return () => {};
  if (!listening) {
    window.addEventListener("popstate", onPop);
    listening = true;
  }
  const entry: Entry = { id: Math.random().toString(36).slice(2), close };
  // التسجيل بعد لحظة: لو انقفلت النافذة فورًا (أو تكرر التركيب في وضع التطوير) ما نلمس التاريخ
  let pushed = false;
  const timer = setTimeout(() => {
    pushed = true;
    stack.push(entry);
    const current = eventPage ? window.location.href : undefined;
    if (current) {
      const list = new URL(current);
      list.searchParams.delete("event");
      history.replaceState(history.state, "", list.href);
    }
    history.pushState({ ...(history.state ?? {}), hasbaBack: entry.id }, "", current);
  }, 0);
  return () => {
    if (!pushed) return clearTimeout(timer);
    const i = stack.indexOf(entry);
    if (i < 0) return; // انقفلت بزر الرجوع
    stack.splice(i, 1);
    if ((history.state as { hasbaBack?: string } | null)?.hasbaBack === entry.id) history.back();
    else dead.add(entry.id);
  };
}

/** ينتظر حتى يهدأ رجوع النوافذ التي انقفلت للتو، قبل فتح صفحة تسجّل خطوة جديدة */
export const afterBack = () => new Promise<void>((resolve) => {
  const finish = () => { window.removeEventListener("popstate", again); resolve(); };
  let timer = setTimeout(finish, 200);
  const again = () => { clearTimeout(timer); timer = setTimeout(finish, 50); };
  window.addEventListener("popstate", again);
});

/** عدد النوافذ المسجّلة (للاختبار) */
export const backDepth = () => stack.length;
