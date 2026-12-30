// حسبة مثبتة على شاشة الآيفون (من سفاري): سفاري يتجاهل download ويفتح الملف مكان التطبيق بملء الشاشة
// بلا زر رجوع، فلا يبقى إلا إغلاق التطبيق (WebKit 236943). نفتح قائمة المشاركة بدلها: حفظ في الملفات أو إرسال.
import { ask, tell } from "./dialog.ts";
import { isIOS } from "./contacts.ts";
import { downloadTarget, isNative, safeFileName } from "./native.ts";

export function installedOnIOS(): boolean {
  return typeof window !== "undefined" && !isNative() && isIOS() && (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export async function shareDownload(href: string, name: string): Promise<void> {
  let file: File;
  try {
    const blob = await (await fetch(href)).blob();
    file = new File([blob], safeFileName(name), { type: blob.type.split(";")[0] || "application/octet-stream" });
  } catch {
    return void tell("تعذّر تجهيز الملف. أعد المحاولة.");
  }
  if (!navigator.canShare?.({ files: [file] })) return void tell("جوالك ما يقدر يحفظ هذا النوع من هنا. افتح حسبة من سفاري ونزّل الملف منه.");
  const share = async (): Promise<"done" | "tap"> => {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // الآيفون يفتح القائمة بعد لمسة قريبة فقط، وتجهيز ملف كبير قد يتجاوزها
      if (e instanceof Error && e.name === "NotAllowedError") return "tap";
    }
    return "done";
  };
  if ((await share()) === "tap" && (await ask("الملف جاهز.", { ok: "حفظ أو إرسال", danger: false }))) await share();
}

let installed = false;
export function installIosFiles(): void {
  if (installed || !installedOnIOS()) return;
  installed = true;
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    const t = downloadTarget(this);
    if (!t) return click.call(this);
    void shareDownload(t.href, t.name);
  };
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a");
    if (!(a instanceof HTMLAnchorElement)) return;
    const t = downloadTarget(a);
    if (!t) return;
    e.preventDefault();
    void shareDownload(t.href, t.name);
  }, true);
}
