import { decodeZatcaQr, type ZatcaInvoice } from "./zatcaQr.ts";
import { OLD_HOST } from "./supabase.ts";

export type ScanResult =
  | { kind: "link"; path: string }
  | { kind: "invoice"; invoice: ZatcaInvoice; raw: string }
  | { kind: "url"; url: string }
  | { kind: "text"; text: string };

/** يصنّف نص رمز ممسوح: رابط من حسبة، فاتورة ضريبية، رابط خارجي، أو نص */
export function classifyScan(raw: string, host: string): ScanResult {
  const text = raw.trim();
  try {
    const u = new URL(text);
    if (u.protocol === "https:" && (u.host === host || u.host === "gethisba.com" || u.host === OLD_HOST)) return { kind: "link", path: u.pathname + u.search + u.hash };
    if (u.protocol === "https:" || u.protocol === "http:") return { kind: "url", url: u.href };
  } catch {
    /* مو رابط */
  }
  const invoice = decodeZatcaQr(text);
  if (invoice) return { kind: "invoice", invoice, raw: text };
  return { kind: "text", text };
}
