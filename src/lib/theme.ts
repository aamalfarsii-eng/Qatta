// الثيمات: تُحفظ في الجهاز وتُطبّق قبل أول رسم (انظر THEME_BOOT في layout)

export const THEMES = [
  { id: "dawn", name: "صبح", mood: "سماء ملوّنة ونور دافئ", meta: "#17213d" },
  { id: "obsidian", name: "ليل", mood: "أسود دافئ بلمسة نحاس ومرجان", meta: "#0b0d12" },
  { id: "oasis", name: "واحة", mood: "فيروزي وزعفران، هدوء الواحة", meta: "#0c3a37" },
  { id: "night", name: "ليل الصحراء", mood: "داكن ومريح للعين في الليل", meta: "#0b1a20" },
  { id: "lavender", name: "خزامى", mood: "بنفسجي ناعم مع لمسة عسل", meta: "#34245c" },
  { id: "sea", name: "بحر", mood: "كحلي عميق ومرجان", meta: "#112e52" },
  { id: "coffee", name: "قهوة", mood: "بُنّ القهوة العربية وأخضر الهيل", meta: "#42291c" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

// مفتاح جديد مع هوية «سبج ونحاس»: يبدأ الجميع بها، ومن أراد مظهره السابق يختاره من حسابي
export const THEME_KEY = "qatta:theme2";

/** الثيم الافتراضي لمن لم يختر ثيماً */
export const DEFAULT_THEME: ThemeId = "dawn";

/** «تلقائي»: يتبع إعداد الجهاز، ليل في الوضع الداكن وصبح في الفاتح */
export const AUTO_THEME = "auto";
export const AUTO_DARK: ThemeId = "obsidian";
export const AUTO_LIGHT: ThemeId = "dawn";

/** «صبح» هو «ليل» نفسه بسماء وألوان أفتح: نفس data-theme مع data-sky (آخر identity.css) */
export const themeAttrs = (id: ThemeId) => (id === "dawn" ? { "data-theme": "obsidian", "data-sky": "dawn" } : { "data-theme": id });

/** يُنفّذ في <head> قبل الرسم حتى لا يومض الثيم الافتراضي */
export const THEME_BOOT = `(function(){var d=document.documentElement.dataset;function s(t){if(t==="dawn"){d.theme="obsidian";d.sky=t;}else{d.theme=t;delete d.sky;}}s("${DEFAULT_THEME}");try{var t=localStorage.getItem("${THEME_KEY}");var m=${JSON.stringify(
  Object.fromEntries(THEMES.map((t) => [t.id, t.meta])),
)};if(t==="${AUTO_THEME}"){t=matchMedia("(prefers-color-scheme: dark)").matches?"${AUTO_DARK}":"${AUTO_LIGHT}";}if(!m[t])t="${DEFAULT_THEME}";s(t);var x=document.querySelector('meta[name="theme-color"]');if(x)x.setAttribute("content",m[t]);}catch(e){}})();`;

/** الاختيار المحفوظ كما اختاره المستخدم، ومنه «تلقائي» */
export function storedTheme(): ThemeId | typeof AUTO_THEME {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === AUTO_THEME) return AUTO_THEME;
    if (THEMES.some((x) => x.id === t)) return t as ThemeId;
  } catch {
    /* وضع التصفح الخاص */
  }
  return currentTheme();
}

/** تفعيل «تلقائي»: يطبّق الثيم المناسب الآن ويتابع تغيّر إعداد الجهاز */
export function applyAutoTheme(origin?: { x: number; y: number }): void {
  const pick = () => (window.matchMedia("(prefers-color-scheme: dark)").matches ? AUTO_DARK : AUTO_LIGHT);
  applyTheme(pick(), origin, AUTO_THEME);
}

/** يُستدعى مرة عند بدء التطبيق: إذا كان الاختيار «تلقائي» نتابع تغيّر الوضع الداكن في الجهاز */
export function watchAutoTheme(): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const on = () => {
    if (storedTheme() === AUTO_THEME) applyAutoTheme();
  };
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
}

export function currentTheme(): ThemeId {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const { theme, sky } = document.documentElement.dataset;
  const t = sky ?? theme;
  return (THEMES.some((x) => x.id === t) ? t : DEFAULT_THEME) as ThemeId;
}

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };

/** تطبيق الثيم؛ مع origin تنتشر الألوان الجديدة كدائرة من نقطة اللمس */
export function applyTheme(id: ThemeId, origin?: { x: number; y: number }, persist: ThemeId | typeof AUTO_THEME = id): void {
  const root = document.documentElement;
  const theme = THEMES.find((t) => t.id === id)!;
  const set = () => {
    delete root.dataset.sky;
    for (const [k, v] of Object.entries(themeAttrs(id))) root.setAttribute(k, v);
    try {
      localStorage.setItem(THEME_KEY, persist);
    } catch {
      /* وضع التصفح الخاص */
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.meta);
  };
  const doc = document as VTDocument;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduce || !origin) return set();
  const { x, y } = origin;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  doc
    .startViewTransition(set)
    .ready.then(() =>
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 720, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => undefined);
}
