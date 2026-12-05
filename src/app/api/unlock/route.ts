// التحقق من رمز الوصول وإصدار كوكي موقّع

import { NextResponse } from "next/server";
import { ACCESS_COOKIE, ACCESS_MAX_AGE, accessCode, accessToken, safeEqual } from "@/lib/accessGate";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const code = accessCode();
  const body = (await req.json().catch(() => ({}))) as { code?: string };
  const given = String(body.code ?? "").trim();

  // تأخير بسيط يبطئ محاولات التخمين
  await new Promise((r) => setTimeout(r, 600));

  if (!code) {
    return NextResponse.json({ error: "الموقع مقفل: لم يُضبط رمز الوصول على الخادم" }, { status: 503 });
  }
  if (!given || !safeEqual(await accessToken(given), await accessToken(code))) {
    return NextResponse.json({ error: "الرمز غير صحيح" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ACCESS_COOKIE, await accessToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ACCESS_MAX_AGE,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ACCESS_COOKIE);
  return res;
}
