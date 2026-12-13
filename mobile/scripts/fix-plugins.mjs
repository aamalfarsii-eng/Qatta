// إضافة الجهات تستخدم ملف proguard قديم يرفضه Gradle الجديد (AGP 9)، نبدله بعد كل تثبيت
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const file = "node_modules/@capacitor-community/contacts/android/build.gradle";
if (existsSync(file)) {
  const before = readFileSync(file, "utf8");
  const after = before.replace("getDefaultProguardFile('proguard-android.txt')", "getDefaultProguardFile('proguard-android-optimize.txt')");
  if (after !== before) writeFileSync(file, after);
}
