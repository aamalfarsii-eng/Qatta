// توليد ملخص نصي منسق وجاهز للإرسال عبر واتساب

import type { EventBundle } from "../types/budget.ts";
import { CATEGORY_ICONS, EVENT_TYPE_ICONS, EVENT_TYPE_LABELS } from "../types/budget.ts";
import { invalidSettlementItems, computeBalances, computeCategoryBreakdown, computeTotals, computeTransfers, participantSummary } from "./accounting.ts";
import { formatDate, formatMoney, formatNumber } from "./format.ts";
import { formatMonth, isMonthly, latestMonthKey, monthView } from "./monthly.ts";
import { netTotals } from "./income.ts";
import { t as tr } from "./i18n.ts";

export function buildWhatsAppSummary(full: EventBundle, opts: { shareUrl?: string; participantId?: string } = {}): string {
  // القطة الشهرية: الملخص لآخر شهر مع الرصيد المنقول (إلا إذا وصلنا عرض شهر جاهز)
  const monthKey = isMonthly(full) ? latestMonthKey(full) : null;
  const bundle = monthKey && !full.carry ? monthView(full, monthKey) : full;
  const { event, participants } = bundle;
  const cur = event.baseCurrency;
  const t = computeTotals(bundle);
  const name = (id: string) => participants.find((p) => p.id === id)?.displayName ?? "؟";
  const lines: string[] = [];

  lines.push(`${EVENT_TYPE_ICONS[event.type]} *${event.name}* (${tr(EVENT_TYPE_LABELS[event.type])})`);
  if (monthKey) lines.push(`🗓️ ${formatMonth(monthKey)}`);
  if (event.startDate) lines.push(`📅 ${formatDate(event.startDate)}${event.endDate ? " ← " + formatDate(event.endDate) : ""}`);
  lines.push(tr("👥 {n} مشارك · {w} حصة", { n: participants.length, w: t.totalWeight }));
  lines.push("");
  const running = bundle.income ? netTotals(bundle) : null;
  if (running) {
    lines.push(tr("💰 *الدخل والمصاريف*"));
    lines.push(tr("• الدخل: {v}", { v: formatMoney(running.income, cur) }));
    lines.push(tr("• المصاريف: {v}", { v: formatMoney(running.expenses, cur) }));
    lines.push(tr("• الصافي: {v}", { v: formatMoney(running.net, cur) }));
    if (running.build) lines.push(tr("• كلفة البناء: {v}", { v: formatMoney(running.build, cur) }));
  } else {
  lines.push(tr("💰 *الميزانية*"));
  lines.push(tr("• المخطط (شامل احتياطي {p}%): {v}", { p: event.contingencyPercent, v: formatMoney(t.plannedWithContingency, cur) }));
  lines.push(tr("• الفعلي: {v}", { v: formatMoney(t.actualTotal, cur) }));
  const diff = Math.abs(t.variance);
  const pct = t.variancePercent == null ? "" : ` (${formatNumber(Math.abs(t.variancePercent), 1)}%)`;
  lines.push(
    t.variance > 0
      ? tr("• الفرق عن الخطة: 🔴 أكثر بـ {v}{p}", { v: formatMoney(diff, cur), p: pct })
      : t.variance < 0
        ? tr("• الفرق عن الخطة: 🟢 أقل بـ {v}{p}", { v: formatMoney(diff, cur), p: pct })
        : tr("• الفرق عن الخطة: على الخطة تماماً"),
  );
  lines.push(tr("• نصيب الحصة الواحدة: {v}", { v: formatMoney(t.perShareActual, cur) }));
  }

  const cats = computeCategoryBreakdown(bundle).filter((c) => c.planned || c.actual);
  if (cats.length) {
    lines.push("");
    lines.push(tr("📊 *حسب التصنيف* (فعلي / مخطط)"));
    for (const c of cats) lines.push(`${CATEGORY_ICONS[c.key]} ${tr(c.name)}: ${formatMoney(c.actual, cur)} / ${formatMoney(c.planned, cur)}`);
  }

  if(invalidSettlementItems(bundle).length){
    lines.push(tr("التسوية معلّقة حتى مراجعة الدافع والمشاركين في البنود."));
  } else if (opts.participantId) {
    const s = participantSummary(bundle, opts.participantId);
    if (s) {
      lines.push("");
      lines.push(tr("🙋 *حصة {name}*", { name: s.participant.displayName }));
      if (running) lines.push(tr(running.build ? "• نصيبك بعد كلفة البناء: {v}" : "• نصيبك من الصافي: {v}", { v: formatMoney(-s.actualShare, cur) }));
      else lines.push(tr("• المستحق عليك: {v} · دفعت: {p}", { v: formatMoney(s.actualShare, cur), p: formatMoney(s.paid, cur) }));
      for (const x of s.toPay) lines.push(tr("• حوّل {v} إلى {name}", { v: formatMoney(x.amount, cur), name: name(x.toParticipantId) }));
      for (const x of s.toReceive) lines.push(tr("• تستلم {v} من {name}", { v: formatMoney(x.amount, cur), name: name(x.fromParticipantId) }));
    }
  } else {
    const transfers = computeTransfers(bundle);
    lines.push("");
    lines.push(tr("🔁 *تسوية القطة*"));
    if (transfers.length === 0) {
      const anyPaid = computeBalances(bundle).some((b) => b.paid > 0);
      lines.push(tr(anyPaid ? "✅ الحسابات مصفّاة" : "لا توجد مدفوعات مسجلة بعد"));
    } else {
      for (const x of transfers) lines.push(tr("• من {from} إلى {to}: {v}", { from: name(x.fromParticipantId), v: formatMoney(x.amount, cur), to: name(x.toParticipantId) }));
    }
  }

  if (opts.shareUrl) {
    lines.push("");
    lines.push(tr("🔗 التفاصيل: {url}", { url: opts.shareUrl }));
  }
  return lines.join("\n");
}

export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
