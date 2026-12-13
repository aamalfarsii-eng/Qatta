// تعديلات على إضافة الجهات بعد كل تثبيت:
// 1) ملف proguard قديم يرفضه Gradle الجديد (AGP 9)، نبدله.
// 2) الإضافة تطلب إذن القراءة والكتابة معاً، وحسبة تقرأ فقط. نخليها تطلب القراءة بس،
//    وإلا يرفض Capacitor الطلب لأن WRITE_CONTACTS مو في AndroidManifest.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const base = "node_modules/@capacitor-community/contacts/android";
function patch(file, from, to) {
  if (!existsSync(file)) throw new Error(`missing ${file}`);
  const before = readFileSync(file, "utf8");
  if (before.includes(to) && !before.includes(from)) return;
  if (!before.includes(from)) throw new Error(`pattern not found in ${file}: ${from}`);
  writeFileSync(file, before.replace(from, to));
}

patch(`${base}/build.gradle`,
  "getDefaultProguardFile('proguard-android.txt')",
  "getDefaultProguardFile('proguard-android-optimize.txt')");
patch(`${base}/src/main/java/getcapacitor/community/contacts/ContactsPlugin.java`,
  "strings = { Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS }",
  "strings = { Manifest.permission.READ_CONTACTS }");
