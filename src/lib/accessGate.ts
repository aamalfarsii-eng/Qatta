// بوابة وصول اختيارية: إذا ضُبط APP_ACCESS_CODE يُقفل التطبيق برمز، وإلا يبقى مفتوحاً للجميع.
// الكوكي يحمل توقيع HMAC للرمز (وليس الرمز نفسه)، وتغيير APP_ACCESS_CODE يُبطل كل الجلسات السابقة.
// يعمل في proxy (Edge) وفي مسارات Node لأنه يستخدم WebCrypto فقط.

export const ACCESS_COOKIE = "app_access";
export const ACCESS_MAX_AGE = 60 * 60 * 24 * 180; // 180 يوماً

export function accessCode(): string | null {
  const c = process.env.APP_ACCESS_CODE?.trim();
  return c ? c : null;
}

/** البوابة معطلة (التطبيق مفتوح للجميع) ما لم يُضبط رمز وصول */
export function gateDisabled(): boolean {
  return !accessCode();
}

export function shareLinksPublic(): boolean {
  return process.env.SHARE_LINKS_PUBLIC !== "false";
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function accessToken(code: string): Promise<string> {
  return hmacHex(code, "private-app-access-v1");
}

/** مقارنة بزمن ثابت */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isValidAccessCookie(value: string | undefined): Promise<boolean> {
  const code = accessCode();
  if (!code || !value) return false;
  return safeEqual(value, await accessToken(code));
}
