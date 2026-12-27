// إرسال إشعارات التطبيق عبر Firebase Cloud Messaging (HTTP v1). يعمل في الخادم فقط.
import { createSign } from "node:crypto";

interface ServiceAccount { project_id: string; client_email: string; private_key: string }

/** حساب الخدمة من متغير FIREBASE_SERVICE_ACCOUNT (محتوى ملف JSON كامل، أو بصيغة base64) */
export function serviceAccount(raw: string | undefined): ServiceAccount | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  for (const text of [v, (() => { try { return Buffer.from(v, "base64").toString("utf8"); } catch { return ""; } })()]) {
    try {
      const j = JSON.parse(text);
      if (j && typeof j.project_id === "string" && typeof j.client_email === "string" && typeof j.private_key === "string")
        return { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, "\n") };
    } catch { /* نجرب الصيغة الثانية */ }
  }
  return null;
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

let cached: { email: string; token: string; until: number } | null = null;

async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.email === sa.client_email && cached.until > now + 60) return cached.token;
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = createSign("RSA-SHA256").update(`${head}.${claim}`).sign(sa.private_key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error("fcm auth " + res.status);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { email: sa.client_email, token: j.access_token, until: now + (j.expires_in || 3600) };
  return j.access_token;
}

export interface FcmMessage { title: string; body: string; url: string; tag: string }

/** gone = الجهاز ألغى التطبيق أو تغيّر رمزه: نحذف اشتراكه */
export async function sendFcm(sa: ServiceAccount, token: string, m: FcmMessage, ttlSeconds = 86400): Promise<"ok" | "gone" | "error"> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await accessToken(sa)) },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: m.title, body: m.body },
        data: { url: m.url, tag: m.tag },
        android: { priority: "high", ttl: `${ttlSeconds}s`, notification: { tag: m.tag, default_sound: true } },
      },
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res) return "error";
  if (res.ok) return "ok";
  if (res.status === 404) return "gone";
  const text = await res.text().catch(() => "");
  return /UNREGISTERED|registration-token-not-registered/i.test(text) ? "gone" : "error";
}
