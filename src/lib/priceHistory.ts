import { invoiceQuery, normalize, type Bill } from "./bills.ts";
import { cleanQty, unitPrice } from "./quantity.ts";

/** لا نخلط بين الباركودات أو العملات. الاسم المطابق وسيلة احتياطية عند غياب المعرّف. */
export function priceHistory(rows:Bill[],query:string) {
  const match = invoiceQuery(query);
  const groups=new Map<string,{label:string;currency:string;entries:{bill:Bill;price:number}[]}>();
  if(!normalize(query)) return [];
  for(const bill of rows) {
    if(!bill.currency || !bill.date) continue;
    for(const p of bill.products) {
      const total=Number(p.price), qty=p.qty?cleanQty(p.qty):1;
      if(!qty || !Number.isFinite(total) || total<=0 || !p.name.trim()) continue;
      if(!match([p.name,p.printed||"",p.sku||"",p.barcode||""])) continue;
      const product=p.barcode?.trim() ? ["barcode",p.barcode.trim()] : p.sku?.trim() ?
        ["sku",normalize(bill.vendor),p.sku.trim()] : ["name",normalize(p.name)];
      const key=JSON.stringify([bill.currency,...product]);
      const group=groups.get(key)??{label:p.name,currency:bill.currency,entries:[]};
      group.entries.push({bill,price:unitPrice(total,qty,bill.currency)});
      groups.set(key,group);
    }
  }
  return [...groups.values()].filter(g=>new Set(g.entries.map(e=>e.bill.id)).size>1).map(g=>({
    ...g,entries:g.entries.sort((a,b)=>b.bill.date.localeCompare(a.bill.date)).slice(0,6),
  }));
}
