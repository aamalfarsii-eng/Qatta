# حسبة — ميزانية السفرات والمناسبات والقطة

تطبيق عربي (RTL) للجوال أولاً مبني بـ **Next.js 16 (App Router) + TypeScript + Tailwind CSS 4**:
إدارة ميزانية الأحداث (المخطط مقابل الفعلي)، تعدد العملات، جدولة الدفعات، قسمة القطة بالأوزان والاستبعاد،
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

## أوضاع التخزين

| الوضع | متى | ملاحظات |
|---|---|---|
| **سحابي (Supabase)** | عند ضبط `NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_ANON_KEY` | تسجيل برمز SMS، مزامنة بين الأجهزة، رابط مشاركة حي، تعديل الضيوف عبر RPC |
| **محلي (localStorage)** | بدون مفاتيح | كل شيء يعمل على الجهاز؛ رابط المشاركة يحمل نسخة مضغوطة للقراءة فقط (`#d=…`) |

### إعداد Supabase
1. أنشئ مشروعاً ونفّذ `supabase/schema.sql` في SQL Editor.
2. فعّل **Phone Auth** واربط مزود SMS (Twilio / MessageBird / Vonage).
3. في Authentication → URL Configuration اضبط `Site URL` على `https://www.allinlingo.com`.
4. ضع المفاتيح في `.env.local` أو في إعدادات الاستضافة.

**نقل الدومين لاحقاً:** البيانات في Supabase وليست مرتبطة بالدومين. أضف `301 Redirect` في Cloudflare من الدومين القديم للجديد،
وحدّث `Site URL` و `NEXT_PUBLIC_SITE_URL` — روابط `/share/[token]` القديمة تبقى تعمل عبر التحويل.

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
src/types/budget.ts                 أنواع البيانات
src/lib/phone.ts                    تطبيع والتحقق من أرقام الجوال (E.164)
src/lib/accounting.ts               العملات، الإجماليات، الانحراف، الحصص، الاستبعاد، الدفعات، تقليل التحويلات
src/lib/supabase.ts, storage.ts     عميل Supabase وطبقة التخزين الموحدة (سحابي + محلي)
src/lib/parseExpense.ts, pdfText.ts المستخرج المحلي للفواتير و PDF
src/lib/planner.ts                  سيناريوهات اقتصادي / متوازن / مريح
src/lib/whatsapp.ts                 ملخص نصي للواتساب
src/app/api/parse-expense/route.ts  تحليل الفواتير والحجوزات
src/app/share/[token]/page.tsx      صفحة المشاركة العامة
src/app/page.tsx                    التطبيق الرئيسي
src/components/…                    الشاشات (الأحداث، السجل، المشاركون، القطة، الدفعات، الاستيراد، المساعد، المشاركة)
```
