import type { MetadataRoute } from "next";
import { appManifest } from "@/lib/manifestData";

// يجعل التطبيق قابلاً للتثبيت على الشاشة الرئيسية (PWA) بأيقونة ويفتح بملء الشاشة
export default function manifest(): MetadataRoute.Manifest {
  return appManifest("ar");
}
