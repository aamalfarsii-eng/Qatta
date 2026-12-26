import { BUILD } from "@/lib/appVersion";

// ثابت مع كل نشر: الصفحة المفتوحة من قبل تقارنه بنسختها
export const dynamic = "force-static";
export const GET = () => Response.json({ build: BUILD });
