// اللغة: العربية هي الأصل، والإنجليزية ترجمة فوقها.
// يُحفظ الاختيار في الجهاز ويُطبّق قبل أول رسم (LANG_BOOT) حتى ينقلب الاتجاه بلا وميض.
// النصوص العربية نفسها هي المفاتيح: t("حفظ") ترجع "Save" بالإنجليزي، وترجع النص كما هو بالعربي
// أو إن لم توجد ترجمة، فلا ينكسر شيء لو نسينا نصًا.

import { EN, EN_PATTERNS } from "./i18n-en.ts";

export type Lang = "ar" | "en";
export const LANGS: { id: Lang; name: string; dir: "rtl" | "ltr" }[] = [
  { id: "ar", name: "العربية", dir: "rtl" },
  { id: "en", name: "English", dir: "ltr" },
];
export const LANG_KEY = "qatta:lang";

/** يُنفّذ في <head> قبل الرسم. للإنجليزي يربط ملف التثبيت الإنجليزي (اسم التطبيق Hasba) */
export const LANG_BOOT = `(function(){try{var l=localStorage.getItem("${LANG_KEY}");if(l==="en"){var h=document.documentElement;h.lang="en";h.dir="ltr";var m=function(){var k=document.querySelector('link[rel="manifest"]');if(k)k.setAttribute("href","/manifest-en.webmanifest");};m();document.addEventListener("DOMContentLoaded",m);}}catch(e){}})();`;

export function getLang(): Lang {
  if (typeof document === "undefined") return "ar";
  return document.documentElement.lang === "en" ? "en" : "ar";
}

/** يخبر مسارات الذكاء الاصطناعي أن الواجهة إنجليزية، فترجع النصوص بالإنجليزي */
export const LANG_HEADER = "x-hasba-lang";
export function langHeaders(): Record<string, string> {
  return getLang() === "en" ? { [LANG_HEADER]: "en" } : {};
}

export function setLang(lang: Lang): void {
  try {
    if (lang === "ar") localStorage.removeItem(LANG_KEY);
    else localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* وضع التصفح الخاص */
  }
  window.location.reload();
}

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;

/** ترجمة نص ثابت. المتغيرات تُكتب {n} في النصين */
export function t(ar: string, vars?: Record<string, string | number>, lang: Lang = getLang()): string {
  if (lang !== "en") return fill(ar, vars);
  return fill(translate(ar, "en") ?? ar, vars);
}

/**
 * ترجمة نص كامل كما يظهر في الصفحة، مع الحفاظ على المسافات حوله.
 * ترجع null إذا ما له ترجمة (يبقى كما هو).
 */
export function translate(text: string, lang: Lang = getLang()): string | null {
  if (lang !== "en") return null;
  const core = text.trim();
  if (!core || !/[\u0600-\u06FF]/.test(core)) return null;
  const cached = memo.get(core);
  if (cached !== undefined) return cached === null ? null : wrap(text, cached);
  const res = lookup(core);
  if (memo.size > 5000) memo.clear();
  memo.set(core, res ?? null);
  return res == null ? null : wrap(text, res);
}

const memo = new Map<string, string | null>();
function wrap(text: string, out: string): string {
  const lead = text.slice(0, text.length - text.trimStart().length);
  const tail = text.slice(text.trimEnd().length);
  return lead + out + tail;
}

function lookup(core: string): string | undefined {
  const hit = EN[core] ?? EN[core.replace(/\s+/g, " ")];
  let out: string | undefined = hit;
  if (out == null) out = fromTemplate(core);
  if (out == null) {
    for (const [re, to] of EN_PATTERNS) {
      const m = core.match(re);
      if (m) {
        out = typeof to === "string" ? core.replace(re, to) : to(m);
        break;
      }
    }
  }
  // علامات الترقيم العربية وحدها (بلا حروف): «، » ← «, »
  if (out == null && !/[\u0621-\u064A]/.test(core)) out = core.replace(/،/g, ",").replace(/؟/g, "?").replace(/؛/g, ";").replace(/٪/g, "%");
  return out;
}

/** لغة تنسيق التواريخ: ميلادي بأرقام لاتينية في الحالتين */
export function dateLocale(lang: Lang = getLang()): string {
  return lang === "en" ? "en-GB" : "ar-SA-u-ca-gregory-nu-latn";
}

// مفاتيح فيها {0} {1} تصير قوالب: «باقي للتخطيط {0}» تطابق «باقي للتخطيط 690 ر.س»
// وما يُلتقط بينها يُترجم هو بعد (أسماء التصنيفات مثلًا) أو يبقى كما هو.
let templates: { re: RegExp; slots: number[]; to: string }[] | null = null;
function fromTemplate(core: string): string | undefined {
  templates ??= Object.entries(EN)
    .filter(([k]) => /\{\d\}/.test(k))
    .map(([k, to]) => {
      const slots: number[] = [];
      const body = k
        .split(/(\{\d\})/)
        .map((part) => {
          const m = part.match(/^\{(\d)\}$/);
          if (m) {
            slots.push(+m[1]);
            return "(.+?)";
          }
          return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        })
        .join("");
      return { re: new RegExp("^" + body + "$", "s"), slots, to };
    })
    // الأطول أولًا حتى يغلب القالب الأدق
    .sort((a, b) => b.re.source.length - a.re.source.length);
  for (const { re, slots, to } of templates) {
    const m = core.match(re);
    if (!m) continue;
    const vals: Record<number, string> = {};
    slots.forEach((n, i) => {
      const v = m[i + 1];
      vals[n] = /[\u0600-\u06FF]/.test(v) ? (translate(v, "en") ?? v) : v;
    });
    return to.replace(/\{(\d)\}/g, (x, n: string) => vals[+n] ?? x);
  }
  return undefined;
}
