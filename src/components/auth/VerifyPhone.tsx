"use client";
// تأكيد رقم الجوال برسالة للحسابات الجديدة قبل دخول التطبيق (طلب المالك 17 ديسمبر).
// مع خيار تخطٍّ مؤقت: خدمة الرسائل قيد المراجعة عند المزوّد، فالرسالة قد لا تصل
// المشتركين الجدد بعد؛ التخطي يدخلهم بالرمز السري ويؤجل التأكيد دون حذف الخطوة.
import type { OtpAuth } from "@/lib/storage";
import type { Profile } from "@/types/budget";
import { BrandMark } from "../brand/BrandMark";
import { Button, Card } from "../ui";
import { SmsCode } from "./SmsCode";

export function VerifyPhone({ otp, profile, onVerified, onSkip, onSignOut }: { otp: OtpAuth; profile: Profile; onVerified: () => void; onSkip: () => void; onSignOut: () => void }) {
  return (
    <main className="hero-bg grid min-h-dvh place-items-center px-4 py-8 safe-top">
      <Card className="w-full max-w-md space-y-4 p-5">
        <div className="flex items-center gap-3">
          <BrandMark size={40} className="rounded-xl" />
          <div>
            <h1 className="title-md">أكّد رقم جوالك</h1>
            <p className="text-sm text-ink-500">خطوة أخيرة لتفعيل حسابك يا {profile.displayName}</p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-ink-700">نرسل رمزًا إلى الرقم الذي سجّلت به للتأكد أنه لك. بعدها تدخل التطبيق، وتقدر تدخل لاحقًا بالرمز السري أو برسالة.</p>
        <SmsCode otp={otp} purpose="link" initialPhone={profile.phoneNormalized} onLinked={onVerified} />
        <Button variant="secondary" className="w-full" onClick={onSkip}>تخطّي التأكيد الآن</Button>
        <p className="text-center text-xs leading-relaxed text-ink-500">إذا لم تصلك الرسالة، تخطَّ التأكيد وادخل بالرمز السري، وتقدر تأكد رقمك لاحقًا.</p>
        <Button variant="ghost" className="w-full" onClick={onSignOut}>تسجيل الخروج</Button>
      </Card>
    </main>
  );
}
