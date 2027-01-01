// تقرير الفواتير المقسّم: كل مشروع (أو حدث أو مرحلة أو شهر) بفواتيره ومجموعه، ثم الإجمالي.
import type { EventSummary } from "../types/budget.ts";
import { money } from "./accounting.ts";
import type { Bill } from "./bills.ts";
import { getLang, t } from "./i18n.ts";
import { sectionsPrintHtml, tableCsv } from "./tableExport.ts";

export interface ReportBill { original?:number; id: string; vendor: string; date: string | null; what: string; amount: number; ref?: string; folder?: string; until?: string }
export interface ReportGroup { title: string; currency: string; rows: ReportBill[] }

const extra = (b: Pick<Bill, "ref" | "folder" | "products"> | undefined, today: string) =>
  b ? { ref: b.ref, folder: b.folder, until: b.products.map((p) => p.until).filter((d) => d && d >= today).sort()[0] ?? "" } : {};

/** فواتير كل وجهة كما سُجّلت فيها، حتى ما ليس محفوظًا على هذا الجهاز. المبلغ نصيب الوجهة من الفاتورة بعملتها */
export function placeGroups(places: Pick<EventSummary, "name" | "baseCurrency" | "bills">[], mine: Bill[], today: string): ReportGroup[] {
  const byId = new Map(mine.map((b) => [b.id, b]));
  return places.filter((p) => p.bills?.length).map((p) => ({
    title: p.name,
    currency: p.baseCurrency,
    rows: p.bills!.map((b) => ({ id: b.id, vendor: b.vendor, date: b.date, what: b.what, amount: b.total, ...extra(byId.get(b.id), today),
      ...(byId.get(b.id)?.currency===p.baseCurrency && Number(byId.get(b.id)?.amount)>0 ? {original:Number(byId.get(b.id)?.amount)} : {}) })),
  }));
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const sumOf = (g: ReportGroup) => money(g.currency).sum(g.rows.map((r) => r.amount));

/** الإجمالي لكل عملة على حدة */
export function reportTotals(groups: ReportGroup[]): [string, number][] {
  const by = new Map<string, number[]>();
  // Each destination still shows its share. Only cap repeated links when their original is verifiable in this currency.
  const linked = new Map<string,{amount:number;face:number;currency:string;count:number}>();
  for (const g of groups) {
    if(!by.has(g.currency)) by.set(g.currency,[]);
    for (const r of g.rows) {
      if (!r.original || !r.id || r.amount < 0) { by.get(g.currency)!.push(r.amount); continue; }
      const key=JSON.stringify([r.id,g.currency]);
      const group=linked.get(key)??{amount:0,face:r.original,currency:g.currency,count:0};
      group.amount=money(g.currency).sum([group.amount,r.amount]);
      group.count++;
      linked.set(key,group);
    }
  }
  for(const g of linked.values()) by.get(g.currency)!.push(g.count>1 ? Math.min(g.amount,g.face) : g.amount);
  return [...by].map(([c, xs]) => [c, money(c).sum(xs)]);
}

function totalLabel(groups: ReportGroup[]) {
  const ids=groups.flatMap(g=>g.rows.filter(r=>r.original).map(r=>JSON.stringify([r.id,g.currency])));
  return new Set(ids).size<ids.length ? t("الإجمالي بعد تقييد المكرر بقيمة الفاتورة الأصلية") : t("الإجمالي");
}

const countOf = (groups: ReportGroup[]) => new Set(groups.flatMap((g) => g.rows.map((r) => r.id))).size;

/** جدول واحد يقبل الفلترة في Excel، والمجاميع في آخره */
export function billGroupsCsv(groups: ReportGroup[], groupHead: string): string {
  const head = [groupHead, "المتجر", "التاريخ", "المبلغ", "العملة", "البنود", "أقرب ضمان", "رقم الفاتورة", "مكان الورقة"].map((h) => t(h));
  const rows = groups.flatMap((g) => g.rows.map((r) => [g.title, r.vendor, r.date ?? "", r.amount, g.currency, r.what, r.until ?? "", r.ref ?? "", r.folder ?? ""]));
  const sums = groups.map((g) => [`${t("مجموع")} ${g.title}`, "", "", sumOf(g), g.currency]);
  return tableCsv(head, [...rows, [], ...sums, ...reportTotals(groups).map(([c, n]) => [totalLabel(groups), "", "", n, c])]);
}

export function billGroupsPrintHtml(groups: ReportGroup[], title: string, today: string): string {
  return sectionsPrintHtml({
    title,
    subtitle: t("عدد الفواتير: {n} · صادر {d}", { n: countOf(groups), d: today }),
    head: ["المتجر", "التاريخ", "البنود", "المبلغ"].map((h) => t(h)),
    sections: groups.map((g) => ({
      title: g.title,
      rows: g.rows.map((r) => [r.vendor || t("بدون اسم"), r.date ?? "", r.what, `${fmt(r.amount)} ${g.currency}`]),
      foot: [t("المجموع"), "", "", `${fmt(sumOf(g))} ${g.currency}`],
    })),
    total: groups.length > 1 ? `${totalLabel(groups)}: ${reportTotals(groups).map(([c, n]) => `${fmt(n)} ${c}`).join(" · ")}` : undefined,
    lang: getLang() === "en" ? "en" : "ar",
  });
}
