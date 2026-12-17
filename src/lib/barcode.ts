// باركود المنتجات (EAN/UPC وغيرها): قراءة من صورة بأداة المتصفح، والتحقق من رقم التحقق.

export const PRODUCT_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"];

/** ينظف الرقم: أرقام لاتينية فقط للأنواع الرقمية، وإلا النص كما هو بلا مسافات */
export function cleanBarcode(raw: string): string {
  const latin = raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  const t = latin.trim().replace(/\s+/g, "");
  return /^[\d-]+$/.test(t) ? t.replace(/-/g, "") : t.slice(0, 64);
}

/** رقم GTIN (EAN-8 وUPC-A وEAN-13 وGTIN-14) صحيح حسب رقم التحقق */
export function validGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

type Detector = { detect: (src: ImageBitmapSource) => Promise<{ rawValue: string; format?: string }[]> };
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

export function barcodeSupported(): boolean {
  return typeof globalThis !== "undefined" && !!(globalThis as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
}

/** يقرأ باركود المنتجات من صورة. null = المتصفح ما يدعم القراءة، و[] = ما فيه باركود واضح */
export async function readProductBarcodes(file: Blob): Promise<string[] | null> {
  const BD = (globalThis as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!BD) return null;
  try {
    const supported = BD.getSupportedFormats ? await BD.getSupportedFormats() : PRODUCT_FORMATS;
    const formats = PRODUCT_FORMATS.filter((f) => supported.includes(f));
    if (!formats.length) return null;
    const bitmap = await createImageBitmap(file);
    try {
      const codes = await new BD({ formats }).detect(bitmap);
      return pickBarcodes(codes.map((c) => c.rawValue));
    } finally {
      bitmap.close?.();
    }
  } catch {
    return [];
  }
}

/** يرتب النتائج: الأرقام الصحيحة أولًا، بلا تكرار */
export function pickBarcodes(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const c = cleanBarcode(r);
    if (!c || seen.has(c)) continue;
    if (/^\d+$/.test(c) && c.length >= 8 && c.length <= 14 && !validGtin(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out.sort((a, b) => Number(validGtin(b)) - Number(validGtin(a)));
}
