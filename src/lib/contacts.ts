// اختيار المشاركين من جهات اتصال الجوال، ودعوتهم بواتساب أو رسالة نصية.
// الاختيار يستخدم Contact Picker API (كروم على أندرويد). الإرسال دائماً من جوال المستخدم نفسه.

import { homeCountry, isValidPhone, normalizePhone } from "./phone.ts";
import { t } from "./i18n.ts";

export interface PickedContact {
  name: string;
  /** أول رقم صالح بصيغة E.164، أو null إذا ما فيه رقم صالح */
  phoneNormalized: string | null;
}

interface RawContact {
  name?: unknown;
  tel?: unknown;
}

/** المتصفح يرجع مصفوفات، وأحياناً فيها قيم فاضية أو null */
function strings(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : v == null ? [] : [v];
  return arr.map((x) => (x == null ? "" : String(x).trim())).filter(Boolean);
}

interface ContactsNavigator {
  contacts?: { select: (props: string[], opts?: { multiple?: boolean }) => Promise<RawContact[]>; getProperties?: () => Promise<string[]> };
}

/** إضافة الجهات في تطبيق أندرويد (Capacitor)، تنحقن من التطبيق نفسه */
interface NativePhone {
  number?: string | null;
}
interface NativeContact {
  contactId?: string;
  name?: { display?: string | null; given?: string | null; family?: string | null } | null;
  phones?: NativePhone[] | null;
}
interface NativeContactsPlugin {
  requestPermissions(): Promise<{ contacts?: string }>;
  getContacts(o: { projection: { name: boolean; phones: boolean } }): Promise<{ contacts?: NativeContact[] }>;
}
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  registerPlugin?: (name: string) => unknown;
  Plugins?: Record<string, unknown>;
}

function capacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.isNativePlatform?.() ? cap : null;
}

let nativePlugin: NativeContactsPlugin | null = null;
function nativeContacts(): NativeContactsPlugin | null {
  if (nativePlugin) return nativePlugin;
  const cap = capacitor();
  if (!cap) return null;
  const p = (cap.Plugins?.Contacts ?? cap.registerPlugin?.("Contacts")) as NativeContactsPlugin | undefined;
  nativePlugin = p ?? null;
  return nativePlugin;
}

/** داخل تطبيق حسبة على أندرويد؟ */
export function isNativeApp(): boolean {
  return capacitor() != null;
}

/** هل الجهاز يدعم اختيار جهات الاتصال؟ */
export function contactsSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  if (nativeContacts() || isIOS()) return true;
  return "contacts" in navigator && "ContactsManager" in window;
}

/** جهة من جوال التطبيق، جاهزة للقائمة */
export interface PhoneBookEntry {
  id: string;
  name: string;
  tels: string[];
}

/** يحوّل جهات التطبيق إلى قائمة مرتبة بالاسم، ويشيل اللي بدون رقم */
export function toPhoneBook(list: NativeContact[]): PhoneBookEntry[] {
  const out: PhoneBookEntry[] = [];
  list.forEach((c, i) => {
    const tels = strings((c.phones ?? []).map((p) => p?.number ?? null));
    if (!tels.length) return;
    const n = c.name;
    const name = (n?.display ?? [n?.given, n?.family].filter(Boolean).join(" ")).trim() || tels[0];
    out.push({ id: c.contactId ?? String(i), name, tels });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** القائمة اللي تختار منها داخل التطبيق: تنفتح من NativeContactPicker */
export const NATIVE_PICK_EVENT = "qatta:native-pick";
export interface NativePickRequest {
  book: PhoneBookEntry[];
  done: (chosen: PhoneBookEntry[]) => void;
}

/** يفتح قائمة أسماء داخل الصفحة، ويرجع اللي حددهم المستخدم */
export function chooseFromBook(book: PhoneBookEntry[]): Promise<PhoneBookEntry[]> {
  return new Promise((done) => {
    window.dispatchEvent(new CustomEvent<NativePickRequest>(NATIVE_PICK_EVENT, { detail: { book, done } }));
  });
}

/** متصفح الآيفون ما يفتح جهات الجوال للمواقع، فنفتح شاشة إضافة تستخدم تعبئة الآيفون نفسه (IosContactAdd) */
export const IOS_PICK_EVENT = "qatta:ios-pick";
export interface IosPickRequest {
  done: (chosen: PickedContact[]) => void;
}

/** الاختيار يصير داخل الصفحة نفسها (التطبيق أو الآيفون)، مو في قائمة النظام */
export function picksInPage(): boolean {
  return isNativeApp() || (isIOS() && !hasBrowserPicker());
}
function hasBrowserPicker(): boolean {
  return "contacts" in navigator && "ContactsManager" in window;
}

/**
 * يقرأ ملف جهات (‎.vcf) من «تصدير» في تطبيق جهات الاتصال: اسم وأرقام كل جهة، والباقي (الصور والعناوين) يُهمل.
 * الملف يُقرأ على الجهاز فقط.
 */
export function parseVCards(text: string): PhoneBookEntry[] {
  const list: NativeContact[] = [];
  let name = "", parts = "", phones: NativePhone[] = [], inside = false;
  const plain = (v: string) => v.replace(/\\n/gi, " ").replace(/\\([,;:\\])/g, "$1").trim();
  for (const line of text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n")) {
    const at = line.indexOf(":");
    if (at < 0) continue;
    const key = line.slice(0, at).split(";")[0].replace(/^[^.]*\./, "").toUpperCase();
    const value = line.slice(at + 1);
    if (key === "BEGIN") { name = parts = ""; phones = []; inside = true; }
    else if (!inside) continue;
    else if (key === "FN") name = plain(value);
    else if (key === "N") {
      const [family = "", given = "", middle = ""] = value.split(/(?<!\\);/).map(plain);
      parts = [given, middle, family].filter(Boolean).join(" ");
    } else if (key === "TEL") phones.push({ number: plain(value.replace(/^tel:/i, "")) });
    else if (key === "END") { list.push({ contactId: String(list.length), name: { display: name || parts || null }, phones }); inside = false; }
  }
  return toPhoneBook(list);
}

async function pickNative(plugin: NativeContactsPlugin): Promise<PickResult> {
  try {
    const perm = await plugin.requestPermissions();
    if (perm?.contacts && perm.contacts !== "granted" && perm.contacts !== "limited") {
      return { contacts: [], chosen: 0, error: "denied" };
    }
    const res = await plugin.getContacts({ projection: { name: true, phones: true } });
    const book = toPhoneBook(res?.contacts ?? []);
    if (!book.length) return { contacts: [], chosen: 0, error: "empty" };
    const chosen = await chooseFromBook(book);
    const raw = chosen.map((c) => ({ name: [c.name], tel: c.tels }));
    return { contacts: toPickedContacts(raw), chosen: chosen.length, native: true };
  } catch (e) {
    return { contacts: [], chosen: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

/** يحوّل نتيجة المتصفح إلى قائمة مرتبة: أول رقم صالح لكل جهة، بدون تكرار الأرقام */
export function toPickedContacts(raw: RawContact[], cc: string = homeCountry()): PickedContact[] {
  const seen = new Set<string>();
  const out: PickedContact[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const name = strings(c.name)[0] ?? "";
    let phone: string | null = null;
    for (const t of strings(c.tel)) {
      const n = normalizePhone(t, cc);
      if (isValidPhone(n)) {
        phone = n;
        break;
      }
    }
    if (!name && !phone) continue;
    if (phone) {
      if (seen.has(phone)) continue;
      seen.add(phone);
    }
    out.push({ name, phoneNormalized: phone });
  }
  return out;
}

export interface PickResult {
  contacts: PickedContact[];
  /** عدد اللي اختارهم المستخدم في القائمة (0 = ألغى) */
  chosen: number;
  /** سبب الفشل إن صار */
  error?: string;
  /** القائمة رجعت فاضية فوراً والصفحة مخفية: خلل كروم على أندرويد 17 (يصلحه كروم 159) */
  early?: boolean;
  /** سطر فحص: وش رجّع المتصفح بالضبط */
  debug?: string;
  /** القائمة رجعت فاضية بسبب خلل كروم قبل 159 على أندرويد 17 وأحدث */
  knownBug?: boolean;
  /** من قائمة التطبيق: الإلغاء هنا مقصود وما يحتاج رسالة */
  native?: boolean;
}

/** يفتح قائمة الجهات ويرجع اللي اختاره المستخدم */
export async function pickContacts(): Promise<PickResult> {
  const plugin = nativeContacts();
  if (plugin) return pickNative(plugin);
  if (picksInPage()) {
    const contacts = await new Promise<PickedContact[]>((done) => {
      window.dispatchEvent(new CustomEvent<IosPickRequest>(IOS_PICK_EVENT, { detail: { done } }));
    });
    return { contacts, chosen: contacts.length, native: true };
  }
  if (!contactsSupported()) return { contacts: [], chosen: 0, error: "unsupported", debug: await pickDebug({ note: "unsupported" }) };
  const nav = navigator as unknown as ContactsNavigator;
  const t0 = Date.now();
  let hid = false;
  const onVis = () => {
    if (document.visibilityState === "hidden") hid = true;
  };
  document.addEventListener("visibilitychange", onVis);
  try {
    const raw: unknown = await nav.contacts!.select(["name", "tel"], { multiple: true });
    const ms = Date.now() - t0;
    const vis = document.visibilityState;
    document.removeEventListener("visibilitychange", onVis);
    const list = Array.isArray(raw) ? raw : [];
    const early = list.length === 0 && (ms < 1500 || (ms < 4000 && vis === "hidden"));
    const first = list[0] && typeof list[0] === "object" ? Object.keys(list[0] as object).join(",") : "-";
    const debug = await pickDebug({ ms, vis, hid, raw: `${Array.isArray(raw) ? "array" : typeof raw}:${Array.isArray(raw) ? raw.length : "?"}`, first });
    const knownBug = early && isBuggyChrome(chromeMajor(), await androidMajor());
    return { contacts: toPickedContacts(list), chosen: list.length, early, debug, knownBug };
  } catch (e) {
    document.removeEventListener("visibilitychange", onVis);
    const err = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    return { contacts: [], chosen: 0, error: err, debug: await pickDebug({ ms: Date.now() - t0, hid, err }) };
  }
}

/** كروم قبل 159 على أندرويد 17 وأحدث يلغي اختيار الجهات أول ما تختفي الصفحة (crbug 577199632) */
export function isBuggyChrome(chrome: number | null, android: number | null): boolean {
  return chrome != null && android != null && chrome < 159 && android >= 17;
}

/** رقم أندرويد الحقيقي (النص العادي للمتصفح يقول 10 دائماً) */
async function androidMajor(): Promise<number | null> {
  try {
    const uad = (navigator as unknown as { userAgentData?: { platform?: string; getHighEntropyValues(h: string[]): Promise<Record<string, string>> } }).userAgentData;
    if (!uad || uad.platform !== "Android") return null;
    const h = await uad.getHighEntropyValues(["platformVersion"]);
    const n = parseInt(h.platformVersion ?? "", 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** يجمع معلومات الجهاز والنتيجة في سطر واحد قصير للفحص */
async function pickDebug(info: Record<string, unknown>): Promise<string> {
  const parts = Object.entries(info).map(([k, v]) => `${k}=${String(v)}`);
  try {
    parts.push(`chrome=${chromeMajor() ?? "?"}`);
    const uad = (navigator as unknown as { userAgentData?: { getHighEntropyValues(h: string[]): Promise<Record<string, string>> } }).userAgentData;
    if (uad) {
      const h = await uad.getHighEntropyValues(["platformVersion", "fullVersionList"]);
      parts.push(`os=${h.platform ?? ""}${h.platformVersion ?? ""}`);
      const full = (h.fullVersionList as unknown as { brand: string; version: string }[] | undefined)?.find((b) => /Chrome/.test(b.brand));
      if (full) parts.push(`cv=${full.version}`);
    }
    const props = await (navigator as unknown as ContactsNavigator).contacts?.getProperties?.();
    if (props) parts.push(`props=${props.join(",")}`);
  } catch {
    /* لا شيء */
  }
  return parts.join(" ");
}

/** القائمة رجعت بدون أحد: غالباً انضغط الرجوع بدل «تم» */
export const EMPTY_PICK = "ما وصلتني أي أسماء. في قائمة الجهات اضغط على كل اسم لين تطلع علامة ✓ مكان الحرف، وبعدها اضغط Done (تم) فوق.";
/** القائمة رجعت فاضية بسرعة، قبل ما يمديه يختار */
export const CHROME_BUG = "القائمة رجعت فاضية قبل ما توصل الأسماء. جرّب مرة ثانية، أو اكتبهم بـ«أضف مشاركين».";
/** خلل كروم 158 وأقدم على أندرويد 17 */
export const CHROME_OLD =
  "نسخة كروم اللي عندك (158) فيها خلل في اختيار الجهات على أندرويد 17، وانصلح في نسخة 159 اللي توصل الجوالات على دفعات. لين توصلك، افتح حسبة من تطبيق Chrome Beta (نسخته أحدث) أو اكتب الأسماء بـ«أضف مشاركين».";

/** رقم إصدار كروم من المتصفح، أو null */
export function chromeMajor(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): number | null {
  const m = /Chrome\/(\d+)/.exec(ua);
  return m ? Number(m[1]) : null;
}

/** القائمة ما رجّعت شي للصفحة بعد ما رجعت لها */
export const STUCK_PICK = "القائمة ما رجّعت الأسماء للصفحة. جرّب مرة ثانية، أو اكتبهم بـ«أضف مشاركين».";

/** رسالة للمستخدم إذا ما انضاف أحد */
export function pickProblem(r: PickResult): string | null {
  if (r.error === "denied") return "حسبة ما عندها إذن تشوف جهاتك. افتح إعدادات الجوال، ثم التطبيقات، ثم حسبة، وفعّل جهات الاتصال.";
  if (r.error === "empty") return "ما لقيت في جوالك جهات فيها أرقام.";
  if (r.native && r.chosen === 0 && !r.error) return null;
  if (r.error) return `ما قدرت أقرأ الجهات (${r.error})`;
  if (r.chosen > 0 && r.contacts.length === 0) return "اللي اخترتهم ما فيهم اسم ولا رقم";
  if (r.chosen === 0) return r.knownBug ? CHROME_OLD : r.early ? CHROME_BUG : EMPTY_PICK;
  return null;
}

/** نص الدعوة، بصوت المرسل نفسه */
export function inviteText(opts: { name: string; eventName: string; url: string }): string {
  const vars = { name: opts.name.trim(), event: opts.eventName, url: opts.url };
  return vars.name
    ? t("هلا {name}، ضفتك في «{event}» على حسبة عشان نقسم المصاريف. سجّل برقمك هذا وتلقاه عندك:\n{url}", vars)
    : t("هلا، ضفتك في «{event}» على حسبة عشان نقسم المصاريف. سجّل برقمك هذا وتلقاه عندك:\n{url}", vars);
}

/** رابط واتساب لرقم محدد مع نص جاهز */
export function whatsappTo(phoneNormalized: string, text: string): string {
  return `https://wa.me/${phoneNormalized.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/** رابط رسالة نصية. آيفون يستخدم & وغيره ? قبل body */
export function smsTo(phoneNormalized: string, text: string, ios = false): string {
  return `sms:${phoneNormalized}${ios ? "&" : "?"}body=${encodeURIComponent(text)}`;
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  // الآيباد يعرّف نفسه كأنه ماك، ويفرقه اللمس
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/**
 * سفاري نفسه على الآيفون؟ «تعبئة جهة الاتصال» من جهات الجوال ميزة فيه وحده.
 * كروم وغيره يعبّون من بياناتهم المحفوظة، فما نوعد فيهم باقتراح من الجهات.
 */
export function isIosSafari(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /Version\/[\d.]+.*Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|OPX\/|GSA\/|DuckDuckGo|Ddg\/|YaBrowser/.test(ua);
}

/** أول سطر من رسالة واتساب منسوخة مع غيرها: «[التاريخ، الوقت] المرسل: النص» */
const CHAT_RE = /^\[[^\]]*\d[^\]]*\]\s*([^:]+):\s*(.*)$/;
const PHONE_RE = /(\+?[\d\u0660-\u0669\u06F0-\u06F9][\d\u0660-\u0669\u06F0-\u06F9\s\-().]{7,}[\d\u0660-\u0669\u06F0-\u06F9])/;

/**
 * يقرأ أسماء وأرقام ملصوقة: «خالد 0551234567» في سطر، أو الاسم في سطر ورقمه في اللي بعده.
 * يرجع [] إذا ما فيه أي رقم صالح، عشان يبقى اللصق العادي يشتغل.
 */
export function parsePastedPeople(text: string, cc: string = homeCountry()): PickedContact[] {
  const lines = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: PickedContact[] = [];
  const seen = new Set<string>();
  let pendingName = "";
  for (const full of lines) {
    const chat = CHAT_RE.exec(full);
    const line = chat ? chat[2] : full;
    // رسالة جديدة: اسم مرسلها عندك يكفي إذا ما كتب اسمه
    if (chat) pendingName = PHONE_RE.test(chat[1]) ? "" : chat[1].replace(/^~\s*/, "").trim();
    if (!line) continue;
    const m = PHONE_RE.exec(line);
    const n = m ? normalizePhone(m[1], cc) : null;
    if (!m || !isValidPhone(n)) {
      // سطر فيه اسم بس: نحفظه لرقم السطر اللي بعده
      pendingName = line.replace(/^(name|الاسم)\s*[:：]\s*/i, "").replace(/[:：,،\-–]+$/, "").trim();
      continue;
    }
    const rest = line.replace(m[1], " ").replace(/^(tel|phone|mobile|جوال|رقم)\s*[:：]\s*/i, "").replace(/[:：,،\-–|]+/g, " ").replace(/\s+/g, " ").trim();
    const name = rest || pendingName;
    pendingName = "";
    if (seen.has(n!)) continue;
    seen.add(n!);
    out.push({ name, phoneNormalized: n });
  }
  return out;
}
