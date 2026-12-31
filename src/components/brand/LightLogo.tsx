import { BrandSignature } from "./BrandMark";

/** الشعار ينكتب بالنور عند ظهوره، ثم يبقى الضوء يمشي على حروفه. الحركة في globals.css وتقف مع «تقليل الحركة» */
export function LightLogo() {
  return (
    <span className="ink" dir="ltr">
      <span className="ink-word"><BrandSignature width={132} priority /></span>
      <span aria-hidden className="ink-shine"><i /></span>
      <span aria-hidden className="ink-box"><i className="ink-pen" /></span>
    </span>
  );
}
