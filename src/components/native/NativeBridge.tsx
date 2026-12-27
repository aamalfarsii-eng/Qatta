"use client";

// يشغّل جسر التطبيق (التنزيل كمشاركة، الاهتزاز، منع النوافذ الفاضية) داخل تطبيق الجوال فقط
import { useEffect } from "react";
import { installNativeBridge } from "@/lib/native";

export function NativeBridge() {
  useEffect(() => installNativeBridge(), []);
  return null;
}
