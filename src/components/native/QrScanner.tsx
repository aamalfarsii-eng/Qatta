"use client";
// ماسح رموز QR بالكاميرا: رمز حدث من حسبة يفتحه مباشرة، ورمز الفاتورة الضريبية يعبّي فاتورة جديدة
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { classifyScan, type ScanResult } from "@/lib/scan";
import { deliverShare } from "@/lib/native";
import { afterBack, pushBack } from "@/lib/backStack";
import { t } from "@/lib/i18n";
import { copyText } from "../ui";
import { haptic } from "../motion";
import { Icon } from "../Icon";

export const SCAN_EVENT = "hasba:scan";

type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };

async function makeReader(): Promise<(c: HTMLCanvasElement) => Promise<string | null>> {
  const BD = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  if (BD) {
    try {
      const d = new BD({ formats: ["qr_code"] });
      return async (c) => (await d.detect(c))[0]?.rawValue ?? null;
    } catch {
      /* نرجع لـ jsQR */
    }
  }
  const jsqr = (await import("jsqr")).default;
  return async (c) => {
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    const img = g.getImageData(0, 0, c.width, c.height);
    return jsqr(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  };
}

export function QrScanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onEvent = () => setOpen(true);
    window.addEventListener(SCAN_EVENT, onEvent);
    const q = new URLSearchParams(window.location.search);
    if (q.get("scan") === "1") {
      q.delete("scan");
      const rest = q.toString();
      history.replaceState(history.state, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
      setOpen(true);
    }
    return () => window.removeEventListener(SCAN_EVENT, onEvent);
  }, []);
  if (!open || typeof document === "undefined") return null;
  return createPortal(<ScannerView onClose={() => setOpen(false)} />, document.body);
}

function ScannerView({ onClose }: { onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [torch, setTorch] = useState<MediaStreamTrack | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const release = pushBack(() => closeRef.current());
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      release();
    };
  }, []);

  const handle = async (raw: string) => {
    const r = classifyScan(raw, window.location.host);
    haptic("success");
    if (r.kind === "link" || r.kind === "invoice") {
      // نقفل الماسح وننتظر رجوع خطوته من التاريخ، وبعدها نفتح الوجهة (وإلا الرجوع يلغي الانتقال)
      onClose();
      await afterBack();
      if (r.kind === "link") window.location.assign(r.path);
      else deliverShare({ files: [], text: r.raw });
      return;
    }
    setResult(r);
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  useEffect(() => {
    if (result) return;
    let stream: MediaStream | null = null;
    let stop = false;
    let timer = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setError(t("الكاميرا غير متاحة هنا. اختر صورة فيها الرمز."));
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      } catch {
        return setError(t("ما قدرنا نفتح الكاميرا. اسمح لحسبة بالكاميرا من الإعدادات، أو اختر صورة فيها الرمز."));
      }
      if (stop) return stream.getTracks().forEach((x) => x.stop());
      const v = video.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => {});
      const track = stream.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (caps.torch) setTorch(track);
      const read = await makeReader();
      const cv = document.createElement("canvas");
      const tick = async () => {
        if (stop) return;
        if (v.videoWidth) {
          // نقرأ مربع الوسط فقط (مكان الإطار) بدقة مخففة: أسرع وأدق
          const side = Math.min(v.videoWidth, v.videoHeight) * 0.8;
          const out = Math.min(640, side);
          cv.width = cv.height = out;
          cv.getContext("2d", { willReadFrequently: true })?.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, out, out);
          const text = await read(cv).catch(() => null);
          if (text && !stop) return void handleRef.current(text);
        }
        timer = window.setTimeout(tick, 160);
      };
      tick();
    })();
    return () => {
      stop = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, [result]);

  const fromImage = async (f: File | undefined) => {
    if (!f) return;
    const bmp = await createImageBitmap(f).catch(() => null);
    if (!bmp) return setError(t("تعذّر فتح الصورة"));
    const cv = document.createElement("canvas");
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    cv.width = Math.round(bmp.width * k);
    cv.height = Math.round(bmp.height * k);
    cv.getContext("2d")?.drawImage(bmp, 0, 0, cv.width, cv.height);
    const text = await (await makeReader())(cv).catch(() => null);
    if (text) void handle(text);
    else setError(t("ما لقينا رمز QR في الصورة"));
  };

  const toggleTorch = async () => {
    if (!torch) return;
    const on = !torchOn;
    await torch.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => {});
    setTorchOn(on);
  };

  return (
    <div className="scan fixed inset-0 z-[90] bg-black text-white" role="dialog" aria-modal="true" aria-label={t("امسح رمز QR")}>
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} className="press grid h-11 w-11 place-items-center rounded-full bg-black/40 text-2xl" aria-label={t("إغلاق")}>×</button>
        {torch && (
          <button type="button" onClick={toggleTorch} aria-pressed={torchOn} className={`press grid h-11 w-11 place-items-center rounded-full text-xl ${torchOn ? "bg-amber-300 text-black" : "bg-black/40"}`} aria-label={t("الفلاش")}>
            <Icon name="bulb" size={20} />
          </button>
        )}
      </div>

      {!result && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-6">
          <div className="scan-frame relative h-64 w-64" aria-hidden>
            <i /><i /><i /><i />
            <span className="scan-laser" />
          </div>
          <div className="relative text-center">
            <b className="block text-lg">{t("وجّه الكاميرا للرمز")}</b>
            <span className="mt-1 block text-sm text-white/75">{t("رمز حدث من حسبة يفتحه لك، ورمز الفاتورة الضريبية يعبّي الفاتورة تلقائيًا")}</span>
          </div>
          {error && <p role="alert" className="relative max-w-xs rounded-2xl bg-black/60 px-4 py-3 text-center text-sm">{error}</p>}
        </div>
      )}

      {result && (
        <div className="absolute inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] rounded-3xl bg-white p-5 text-ink-900 shadow-2xl">
          <b className="block text-sm text-ink-500">{result.kind === "url" ? t("رابط") : t("نص")}</b>
          <p className="mt-1 break-all text-sm" dir="auto">{result.kind === "url" ? result.url : result.kind === "text" ? result.text : ""}</p>
          <div className="mt-4 flex gap-2">
            {result.kind === "url" && (
              <a href={result.url} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white">{t("افتح")}</a>
            )}
            <button type="button" className="press min-h-11 flex-1 rounded-xl bg-sand-100 px-4 text-sm font-semibold text-teal-800" onClick={() => void copyText(result.kind === "url" ? result.url : result.kind === "text" ? result.text : "")}>{t("نسخ")}</button>
            <button type="button" className="press min-h-11 flex-1 rounded-xl bg-sand-100 px-4 text-sm font-semibold text-teal-800" onClick={() => setResult(null)}>{t("امسح غيره")}</button>
          </div>
        </div>
      )}

      {!result && (
        <div className="absolute inset-x-0 bottom-0 flex justify-center p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => fileRef.current?.click()} className="press min-h-11 rounded-full bg-white/15 px-5 text-sm font-semibold backdrop-blur">{t("اختر صورة فيها الرمز")}</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void fromImage(e.target.files?.[0])} />
        </div>
      )}
    </div>
  );
}

