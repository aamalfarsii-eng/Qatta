import { parseAmountInput } from "./format.ts";

/**
 * آلة حاسبة صغيرة داخل حقول المبالغ: "120+35×2" أو "٣٠٠/٤".
 * تقبل + − × ÷ والأقواس والأرقام العربية، وترجع null لأي شيء غير مفهوم.
 * لا تستخدم eval: محلل تنازلي بسيط.
 */
const OPS = /[+\-*/×÷x()]/;

function normalize(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/[×xX]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/[٬,\s]/g, "");
}

/** هل النص عملية حسابية (فيه عامل بعد أول رقم)؟ */
export function isAmountExpr(raw: string): boolean {
  const s = normalize(raw);
  return /\d/.test(s) && OPS.test(s.replace(/^-/, ""));
}

export function evalAmountExpr(raw: string): number | null {
  const s = normalize(raw);
  if (!s || s.length > 80 || /[^0-9.+\-*/()]/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  function num(): number | null {
    const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  }
  function factor(): number | null {
    if (peek() === "-") { i++; const v = factor(); return v == null ? null : -v; }
    if (peek() === "+") { i++; return factor(); }
    if (peek() === "(") {
      i++;
      const v = expr();
      if (v == null || peek() !== ")") return null;
      i++;
      return v;
    }
    return num();
  }
  function term(): number | null {
    let v = factor();
    while (v != null && (peek() === "*" || peek() === "/")) {
      const op = s[i++];
      const r = factor();
      if (r == null) return null;
      if (op === "/" && r === 0) return null;
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function expr(): number | null {
    let v = term();
    while (v != null && (peek() === "+" || peek() === "-")) {
      const op = s[i++];
      const r = term();
      if (r == null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  const v = expr();
  if (v == null || i !== s.length || !Number.isFinite(v)) return null;
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/** يقرأ الحقل: رقم عادي بقواعد parseAmountInput، أو عملية حسابية */
export function readAmount(raw: string): number | null {
  return isAmountExpr(raw) ? evalAmountExpr(raw) : parseAmountInput(raw);
}
