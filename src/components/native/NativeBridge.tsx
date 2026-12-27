"use client";

// يشغّل جسر التطبيق (التنزيل كمشاركة، الاهتزاز، منع النوافذ الفاضية) داخل تطبيق الجوال فقط
import { useEffect } from "react";
import { installNativeBridge } from "@/lib/native";
import { listenNativePushTaps } from "@/lib/nativePush";

export function NativeBridge() {
  useEffect(() => { installNativeBridge(); listenNativePushTaps(); }, []);
  return null;
}
