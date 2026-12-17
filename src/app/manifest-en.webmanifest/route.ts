import { appManifest } from "@/lib/manifestData";

// نسخة إنجليزية من ملف التثبيت، تُربط بدل العربية لمن اختار English
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(appManifest("en")), {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
