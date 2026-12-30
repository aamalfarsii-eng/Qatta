// يمنع أي زائر من رؤية صفحات التطبيق بدون رمز الوصول.
// المسموح بدون رمز: صفحة القفل نفسها، ملفات Next الثابتة، و(اختيارياً) روابط المشاركة /share/[token].

import { NextResponse, type NextRequest } from "next/server";
import { pathIndexable } from "./lib/seo";
import { ACCESS_COOKIE, gateDisabled, isValidAccessCookie, shareLinksPublic } from "./lib/accessGate";

const ALWAYS_OPEN = ["/privacy", "/delete-account", "/terms", "/unlock", "/api/unlock", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-icon.png", "/.well-known/assetlinks.json"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const res = await decide(request, pathname, search);
  if (!pathIndexable(pathname)) res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return res;
}

async function decide(request: NextRequest, pathname: string, search: string): Promise<NextResponse> {
  if (gateDisabled()) return NextResponse.next();
  if (ALWAYS_OPEN.includes(pathname)) return NextResponse.next();
  if (shareLinksPublic() && /^\/(share|join)\/[A-Za-z0-9]{6,64}\/?$/.test(pathname)) return NextResponse.next();

  if (await isValidAccessCookie(request.cookies.get(ACCESS_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = pathname === "/" && !search ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // كل شيء ما عدا ملفات Next الداخلية والأيقونات
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
