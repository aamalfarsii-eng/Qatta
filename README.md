# حسبة — ميزانية السفرات والمناسبات والقطة

تطبيق عربي (RTL) للجوال أولاً مبني بـ **Next.js 16 (App Router) + TypeScript + Tailwind CSS 4**:
إدارة ميزانية الأحداث (المخطط مقابل الفعلي)، تعدد العملات، المدفوعات القادمة، قسمة القطة بالأوزان والاستبعاد،
تقليل التحويلات، الاستيراد الذكي للفواتير، مساعد التخطيط، ورابط مشاركة يفتح في أي متصفح بدون تطبيق.

## التشغيل

```bash
npm install
cp .env.example .env.local   # اختياري — بدون مفاتيح يعمل التطبيق محلياً
npm run dev                  # http://localhost:3000
npm test                     # اختبارات المحرك المحاسبي والجوال والمستخرج
npm run typecheck            # فحص TypeScript
npm run build
```

## الظهور والخصوصية
- التطبيق على نطاق فرعي مستقل (`gethisba.com`، والعنوان السابق qatta.allinlingo.com يبقى شغالًا) ولا يوجد له أي رابط من موقع AllinLingo، فزوار الموقع الأساسي لا يرونه.
- محركات البحث ممنوعة من فهرسته (`robots.txt` + `X-Robots-Tag: noindex`) حتى لا يظهر بجانب AllinLingo في نتائج البحث.
- **قفل اختياري:** ضع `APP_ACCESS_CODE` لقفل التطبيق كله برمز؛ عندها يرى الزائر صفحة «صفحة خاصة» محايدة فقط، وتبقى روابط `/share/[token]` مفتوحة للضيوف (أو اقفلها بـ `SHARE_LINKS_PUBLIC=false`).

## النشر على نطاق فرعي (qatta.allinlingo.com) دون المساس بموقع AllinLingo
1. **Vercel** → Add New Project → استورد هذا المستودع (Framework: Next.js، بدون أي إعداد إضافي).
2. **Environment Variables** في Vercel:
   - `APP_ACCESS_CODE` = (اختياري) فقط إذا أردت قفل التطبيق برمز
   - `NEXT_PUBLIC_SITE_URL` = `https://gethisba.com` (اختياري، هذا هو الافتراضي)
   - `NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_ANON_KEY` (اختياري — بدونها يعمل محلياً على كل جهاز)
   - `ANTHROPIC_API_KEY` (اختياري — لقراءة الصور والفواتير بالذكاء الاصطناعي)
3. Vercel → Settings → **Domains** → أضف `qatta.allinlingo.com`.
4. **Cloudflare** → DNS لنطاق allinlingo.com → سجل جديد:
   `CNAME` · الاسم `qatta` · القيمة `cname.vercel-dns.com` · **Proxy: DNS only (السحابة رمادية)**.
5. (عند استخدام Supabase) Authentication → URL Configuration → `Site URL` = `https://gethisba.com`.

موقع `www.allinlingo.com` الحالي لا يتأثر إطلاقاً: لا تعديل على مستودعه ولا على `_worker.js`.

## أوضاع التخزين

| الوضع | متى | ملاحظات |
|---|---|---|
| **سحابي (Supabase)** | عند ضبط `NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_ANON_KEY` | دخول برقم الجوال ورمز سري، مزامنة بين الأجهزة، رابط مشاركة حي، تعديل الضيوف عبر RPC |
| **محلي (localStorage)** | بدون مفاتيح | دخول برقم الجوال ورمز سري (بصمة PBKDF2 على الجهاز)؛ رابط المشاركة يحمل نسخة مضغوطة للقراءة فقط (`#d=…`) |

### إعداد Supabase
1. أنشئ مشروعاً ونفّذ `supabase/schema.sql` في SQL Editor.
   **قاعدة موجودة من قبل:** نفّذ ملفات `supabase/migrations/` بالترتيب بدل schema.sql:
   `202612110001_projects.sql` ثم `202612120001_monthly_qatta.sql` (أعمدة القطة الشهرية) ثم `202612130001_monthly_plan.sql` (ميزانية البيت) ثم `202612130002_tidy_advisors.sql` ثم `202612130003_participant_weight_history.sql` (الحصة من شهر معيّن) ثم `202612130004_event_archive.sql` (الأرشيف) ثم `202612130005_project_tasks.sql` (مهام المشاريع والأدوار).
   القطة الشهرية لا تُحفظ في الوضع السحابي قبل تنفيذ الملف الثاني، وميزانية البيت تحتاج الملف الثالث، وباقي الأحداث تعمل بدونهما.
2. **الدخول برقم الجوال ورمز سري (مجاني، بدون SMS):** Authentication ← Sign In / Providers ← **Email**: مفعّل، و **Confirm email: مطفأ**.
   التطبيق يحوّل رقم الجوال إلى إيميل داخلي `qatta+966…@allinlingo.com` لا يُرسل له شيء، والرمز السري يحفظه Supabase مشفّراً.
   قاعدة البيانات تمنع أي حساب من ادعاء رقم غير رقمه (`auth_phone()` في السياسات).
3. في Authentication → URL Configuration اضبط `Site URL` على `https://gethisba.com`.
4. ضع المفاتيح في `.env.local` أو في إعدادات الاستضافة.

**نقل الدومين لاحقاً:** البيانات في Supabase وليست مرتبطة بالدومين. أضف `301 Redirect` في Cloudflare من الدومين القديم للجديد،
وحدّث `Site URL` و `NEXT_PUBLIC_SITE_URL` — روابط `/share/[token]` القديمة تبقى تعمل عبر التحويل.

## لوحة الأدمن (`/admin`)
منفصلة عن حسابات AllinLingo، وتعمل في الوضع السحابي. أضف رقمك مرة واحدة من Supabase → SQL Editor:
```sql
insert into public.app_admins (phone) values ('+9665XXXXXXXX');
```
بعدها يظهر رابط «لوحة الأدمن» في صفحة أحداثك: عدد المستخدمين والمناسبات، وقائمة المستخدمين بأسمائهم وأرقامهم.

## الاستيراد الذكي (`/api/parse-expense`)
- مع `ANTHROPIC_API_KEY`: يقرأ Claude ملفات PDF والصور والنصوص ويعيد JSON منظماً (الجهة، التاريخ، العملة، المبلغ، التصنيف).
- بدونه: مستخرج محلي فوري للنصوص ورسائل البنوك وملفات PDF النصية (الصور تتطلب الذكاء الاصطناعي).

## الخصوصية في رابط المشاركة
صفحة `/share/[token]` لا تستلم أرقام الجوالات أبداً: تُرسل بصمة SHA-256 ورقماً مُقنّعاً فقط،
وأداة «اختر رقم جوالك» تطابق بصمة الرقم المُدخل. يمكن إلغاء الرابط وإنشاء رابط جديد من الإعدادات.

## التغليف كتطبيق جوال (Capacitor)
لأن التطبيق يستخدم مسارات API وصفحات ديناميكية، يُغلّف كتطبيق يحمّل الدومين المنشور (`capacitor.config.json`):

```bash
npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/ios @capacitor/android
npx cap add ios && npx cap add android
npx cap sync
```

## البنية

```
supabase/schema.sql                 جداول + RLS + RPC (search_profiles, get_shared_event, shared_upsert_item, shared_delete_item)
                                    + ميزانية البيت: households, household_members, money_months, money_lines, pockets, money_transfers, money_activity
src/types/budget.ts                 أنواع البيانات
src/lib/phone.ts                    تطبيع والتحقق من أرقام الجوال (E.164)
src/lib/accounting.ts               العملات، الإجماليات، الفرق عن الخطة، الحصص، الاستبعاد، المدفوعات القادمة، تقليل التحويلات
src/lib/supabase.ts, storage.ts     عميل Supabase وطبقة التخزين الموحدة (سحابي + محلي)
src/lib/parseExpense.ts, pdfText.ts المستخرج المحلي للفواتير و PDF
src/lib/planner.ts                  سيناريوهات اقتصادي / متوازن / مريح
src/lib/whatsapp.ts                 ملخص نصي للواتساب
src/app/api/parse-expense/route.ts  تحليل الفواتير والحجوزات
src/app/share/[token]/page.tsx      صفحة المشاركة العامة
src/app/page.tsx                    التطبيق الرئيسي
src/components/…                    الشاشات (الأحداث، السجل والمدفوعات القادمة، المشاركون، القطة، الاستيراد، المساعد، المشاركة)
```
