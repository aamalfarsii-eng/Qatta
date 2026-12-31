"use client";
// رمز QR لرابط الحدث: يعرضه صاحب الحدث على الطاولة، والباقين يمسحونه بكاميرا جوالهم
import { useMemo, useState } from "react";
import { inFinder, qrMatrix } from "@/lib/qr";
import { safeFileName, shareFile } from "@/lib/native";
import { t } from "@/lib/i18n";
import { Sheet } from "../ui";
import { Icon } from "../Icon";

const INK = "#112e52";

export function QrCode({ text, size = 248 }: { text: string; size?: number }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  if (!m) return null;
  const n = m.length, pad = 3, view = n + pad * 2;
  const logo = Math.round(n * 0.22) | 1; // مربع الشعار في الوسط (فردي ليتوسّط)
  const lo = (n - logo) / 2;
  const underLogo = (r: number, c: number) => r >= lo - 0.5 && r < lo + logo + 0.5 && c >= lo - 0.5 && c < lo + logo + 0.5;
  const dots: string[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!m[r][c] || inFinder(r, c, n) || underLogo(r, c)) continue;
    dots.push(`M${c + pad + 0.3},${r + pad + 0.02}h0.4a0.28,0.28 0 0 1 0.28,0.28v0.4a0.28,0.28 0 0 1-0.28,0.28h-0.4a0.28,0.28 0 0 1-0.28-0.28v-0.4a0.28,0.28 0 0 1 0.28-0.28z`);
  }
  const finder = (r: number, c: number, k: string) => (
    <g key={k}>
      <rect x={c + pad + 0.5} y={r + pad + 0.5} width={6} height={6} rx={1.8} fill="none" stroke={INK} strokeWidth={1} />
      <rect x={c + pad + 2} y={r + pad + 2} width={3} height={3} rx={0.9} fill={INK} />
    </g>
  );
  return (
    <svg viewBox={`0 0 ${view} ${view}`} width={size} height={size} role="img" aria-label={t("رمز QR للرابط")} className="qr-pop rounded-[18px] bg-white">
      <path d={dots.join("")} fill={INK} />
      {finder(0, 0, "a")}
      {finder(0, n - 7, "b")}
      {finder(n - 7, 0, "c")}
      <rect x={lo + pad - 0.3} y={lo + pad - 0.3} width={logo + 0.6} height={logo + 0.6} rx={logo * 0.28} fill="#fff" />
      <image href="/icon-192.png?v=6" x={lo + pad + 0.4} y={lo + pad + 0.4} width={logo - 0.8} height={logo - 0.8} />
    </svg>
  );
}

/** صورة PNG للرمز مع اسم الحدث، للمشاركة في القروب */
async function qrImage(text: string, title: string): Promise<Blob | null> {
  const m = qrMatrix(text);
  if (!m) return null;
  const W = 1080, H = 1350, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1f5fa8"); bg.addColorStop(1, "#0b1d36");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.direction = "rtl"; g.textAlign = "center"; g.fillStyle = "#fff";
  g.font = "700 64px system-ui, sans-serif";
  g.fillText(title.slice(0, 28), W / 2, 190);
  g.font = "400 38px system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,.75)";
  g.fillText(t("امسح الرمز بكاميرا جوالك وتابع المصاريف"), W / 2, 260);
  const box = 760, x0 = (W - box) / 2, y0 = 340;
  g.fillStyle = "#fff";
  g.beginPath(); g.roundRect(x0, y0, box, box, 56); g.fill();
  const n = m.length, cell = (box - 96) / n, ox = x0 + 48, oy = y0 + 48;
  g.fillStyle = INK;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) g.fillRect(ox + c * cell, oy + r * cell, cell + 0.5, cell + 0.5);
  g.font = "600 40px system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,.8)";
  g.fillText(t("حسبة · قسّم بالعدل"), W / 2, H - 110);
  return new Promise((res) => cv.toBlob((b) => res(b), "image/png"));
}

export function ShareQrButton({ link, title, notify }: { link: string; title: string; notify: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const fits = useMemo(() => link.length <= 1200 && !!qrMatrix(link), [link]);
  if (!fits) return null;
  const share = async () => {
    const blob = await qrImage(link, title);
    if (!blob) return;
    const name = safeFileName(`${t("رمز")} ${title}`) + ".png";
    if (await shareFile(blob, name)) return;
    const file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file], title }).catch(() => {});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    notify(t("تم تنزيل صورة الرمز"));
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="press mt-3 flex w-full items-center gap-3 rounded-2xl border border-sand-200 bg-sand-50 px-3 py-2.5 text-start">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-teal-800 shadow-sm"><Icon name="qr" size={20} /></span>
        <span className="min-w-0 flex-1">
          <b className="block text-sm text-ink-900">{t("اعرض رمز QR")}</b>
          <span className="block text-xs text-ink-500">{t("أصحابك يمسحونه بالكاميرا ويفتح لهم الحدث")}</span>
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("رمز الحدث")}>
        <div className="flex flex-col items-center gap-3 pb-2 text-center">
          <div className="qr-frame rounded-[28px] p-3">
            <QrCode text={link} />
          </div>
          <b className="text-lg text-ink-900">{title}</b>
          <p className="max-w-xs text-sm text-ink-500">{t("وجّه كاميرا أي جوال للرمز. اللي عنده حسبة ينفتح له التطبيق مباشرة.")}</p>
          <button type="button" onClick={share} className="press mt-1 min-h-11 w-full rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white">{t("شارك صورة الرمز")}</button>
        </div>
      </Sheet>
    </>
  );
}
