import { BrandWord } from "./BrandMark";

/** الشعار ينكتب بالنور مرة عند ظهوره، ثم لمعة هادئة كل حين. الحركة في globals.css وتقف مع «تقليل الحركة» */
export function LightLogo() {
  return (
    <span className="ink">
      <span className="ink-word"><BrandWord /></span>
      <span aria-hidden translate="no" dir="rtl" className="ink-shine brand-word" style={{ fontSize: 32 }}>حسبة</span>
      <i aria-hidden className="ink-pen" />
    </span>
  );
}
