"use client";
import { ask } from "@/lib/dialog";

import { useEffect, useState } from "react";
import type { EventBundle, SharePermission } from "@/types/budget";
import { shareToken } from "@/lib/ids";
import { toPublicBundle } from "@/lib/privacy";
import { encodeBundle } from "@/lib/shareCodec";
import { siteUrl } from "@/lib/supabase";
import { buildWhatsAppSummary, whatsappLink } from "@/lib/whatsapp";
import { Button, Card, Field, SectionTitle, Segmented, copyText } from "../ui";
import { Icon } from "../Icon";
import { ShareQrButton } from "./ShareQr";

export function SharePanel({
  bundle,
  mode,
  onChange,
  notify,
}: {
  bundle: EventBundle;
  mode: "cloud" | "local";
  onChange: (b: EventBundle) => void;
  notify: (msg: string) => void;
}) {
  const { event } = bundle;
  const baseLink = `${siteUrl()}/share/${event.shareToken}`;
  const [snapshot, setSnapshot] = useState<{ source: EventBundle; url: string } | null>(null);
  const link = mode === "cloud" ? baseLink : snapshot?.source === bundle ? snapshot.url : null;

  // في الوضع المحلي نضمّن نسخة عامة مضغوطة من البيانات داخل الرابط ليفتح على أي جهاز
  useEffect(() => {
    let cancelled = false;
    if (mode === "cloud") {

      return;
    }
    (async () => {
      const code = await encodeBundle(await toPublicBundle(bundle));
      if (!cancelled) setSnapshot({ source: bundle, url: `${baseLink}#d=${code}` });
    })().catch(() => { if (!cancelled) setSnapshot({ source: bundle, url: "" }); });
    return () => {
      cancelled = true;
    };
  }, [bundle, baseLink, mode]);

  if (!link) return <Card className="p-4"><p role="status">{link === null ? "جارٍ تجهيز رابط المشاركة…" : "تعذّر تجهيز الرابط. أعد فتح المشاركة للمحاولة مجددًا."}</p></Card>;

  const summary = buildWhatsAppSummary(bundle, { shareUrl: link });

  return (
    <Card className="p-4">
      <SectionTitle hint="يفتح في أي متصفح مباشرة بدون تسجيل دخول أو تحميل التطبيق">رابط المشاركة</SectionTitle>
      <div className="flex items-center gap-2 rounded-xl border border-sand-200 bg-sand-50 p-2">
        <code className="num min-w-0 flex-1 truncate text-xs text-ink-700" dir="ltr">
          {baseLink}
        </code>
        <Button size="sm" onClick={async () => notify((await copyText(link)) ? "تم نسخ الرابط" : "تعذّر النسخ")}>
          نسخ
        </Button>
      </div>
      <ShareQrButton link={link} title={event.name} notify={notify} />
      {mode === "local" && (
        <p className="mt-1.5 text-xs text-ink-500">
          هذا الرابط نسخة ثابتة للقراءة فقط. من يملكه يستطيع عرضها، ولا يمكنك سحب النسخ المرسلة. راجع الملخص قبل المشاركة.
        </p>
      )}

      {mode === "cloud" && <Field group label="صلاحية الضيوف" className="mt-4">
        <Segmented<SharePermission>
          value={event.sharePermission}
          onChange={(v) => onChange({ ...bundle, event: { ...event, sharePermission: v } })}
          options={[
            { value: "read", label: "للقراءة فقط" },
            { value: "edit", label: "السماح بإضافة وتعديل المصاريف" },
          ]}
        />
      </Field>}

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button variant="secondary" onClick={async () => notify((await copyText(summary)) ? "تم نسخ الملخص" : "تعذّر النسخ")}>
          <Icon name="clipboard" size={16} /> نسخ الملخص
        </Button>
        <a href={whatsappLink(summary)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#137442] px-4 text-sm font-semibold text-white hover:brightness-105">
          إرسال عبر واتساب
        </a>
      </div>

      <details className="mt-3 rounded-xl bg-sand-50 p-3 text-xs">
        <summary className="cursor-pointer font-semibold text-ink-700">معاينة الملخص</summary>
        <pre className="mt-2 whitespace-pre-wrap font-sans leading-relaxed text-ink-700">{summary}</pre>
      </details>

      {mode === "cloud" && <button
        className="mt-3 text-xs font-semibold text-over-600 hover:underline"
        onClick={async () => {
          if ((await ask("إلغاء الرابط الحالي وإنشاء رابط جديد؟ لن يعمل الرابط القديم بعد الآن."))) {
            onChange({ ...bundle, event: { ...event, shareToken: shareToken() } });
            notify("تم إنشاء رابط جديد");
          }
        }}
      >
        إلغاء الرابط وإنشاء رابط جديد
      </button>}
    </Card>
  );
}
