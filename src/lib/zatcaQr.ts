// رمز QR في الفواتير الضريبية السعودية (هيئة الزكاة والضريبة والجمارك): نص Base64 لحقول TLV.
// 1 اسم البائع، 2 الرقم الضريبي، 3 وقت الفاتورة، 4 الإجمالي شامل الضريبة، 5 الضريبة. (6 وما بعدها توقيعات المرحلة الثانية)
// قراءته تعطي اسم المتجر والتاريخ والإجمالي بدقة بدل تخمينها من صورة الفاتورة.

export interface ZatcaInvoice { seller: string; vatNumber: string; timestamp: string; date: string | null; total: number; vat: number | null }

function b64(text: string): Uint8Array | null {
  const clean = text.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+=*$/.test(clean) || clean.length < 16) return null;
  try {
    const bin = atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, "="));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch { return null; }
}

/** يرجّع حقول الفاتورة أو null إذا لم يكن الرمز فاتورة ضريبية صالحة */
export function decodeZatcaQr(text: string): ZatcaInvoice | null {
  const bytes = b64(text);
  if (!bytes) return null;
  const fields = new Map<number, string>();
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  let i = 0;
  while (i + 2 <= bytes.length) {
    const tag = bytes[i++];
    let len = bytes[i++];
    if (len & 0x80) { // طول بالصيغة الطويلة (توقيعات المرحلة الثانية)
      const n = len & 0x7f;
      if (n < 1 || n > 2 || i + n > bytes.length) return null;
      len = 0;
      for (let k = 0; k < n; k++) len = (len << 8) | bytes[i++];
    }
    if (i + len > bytes.length) return null;
    if (tag >= 1 && tag <= 5) {
      try { fields.set(tag, utf8.decode(bytes.subarray(i, i + len)).trim()); } catch { return null; }
    }
    i += len;
    if (tag === 5 && fields.size === 5) break;
  }
  const seller = fields.get(1), vatNumber = fields.get(2), timestamp = fields.get(3), totalText = fields.get(4);
  if (!seller || !vatNumber || !timestamp || !totalText) return null;
  if (!/^3\d{13}3$/.test(vatNumber.replace(/\D/g, "")) && !/^\d{15}$/.test(vatNumber)) return null;
  const total = Number(totalText.replace(/,/g, ""));
  if (!Number.isFinite(total) || total < 0) return null;
  const vatRaw = fields.get(5);
  const vat = vatRaw != null && Number.isFinite(Number(vatRaw.replace(/,/g, ""))) ? Number(vatRaw.replace(/,/g, "")) : null;
  const m = timestamp.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return { seller, vatNumber, timestamp, date: m ? `${m[1]}-${m[2]}-${m[3]}` : null, total, vat };
}

/** يبحث عن رمز QR في الصورة بأداة المتصفح (أندرويد كروم وغيره). يرجّع null إذا الأداة غير متاحة أو لا يوجد رمز */
export async function readZatcaQr(file: Blob): Promise<ZatcaInvoice | null> {
  type Detector = { detect: (src: ImageBitmapSource) => Promise<{ rawValue: string }[]> };
  const BD = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  if (!BD || !file.type.startsWith("image/")) return null;
  try {
    if (BD.getSupportedFormats && !(await BD.getSupportedFormats()).includes("qr_code")) return null;
    const bitmap = await createImageBitmap(file);
    try {
      const codes = await new BD({ formats: ["qr_code"] }).detect(bitmap);
      for (const c of codes) { const inv = decodeZatcaQr(c.rawValue); if (inv) return inv; }
    } finally { bitmap.close?.(); }
  } catch {}
  return null;
}
