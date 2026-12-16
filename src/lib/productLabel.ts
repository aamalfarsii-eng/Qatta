// Keep the printed model and technical identifiers available for search and comparison.
export function productLabel(name:string,sku=""){
 const input=name.trim();
 if(/[\u0600-\u06ff]/.test(input))return name;
 const product=input.match(/^(?:(APPLE|SAMSUNG)\s+)?(CABLE|ADAPTER POWER|POWER ADAPTER|CHARGER|HEADSET|HEADPHONES|KEYBOARD|MOUSE|PRINTER|MONITOR|LAPTOP|TABLET|WATCH)\b\s*(.*)$/i);
 if(!product)return name;
 const types:Record<string,string>={CABLE:"كيبل","ADAPTER POWER":"شاحن","POWER ADAPTER":"شاحن",CHARGER:"شاحن",HEADSET:"سماعة رأس",HEADPHONES:"سماعات رأس",KEYBOARD:"لوحة مفاتيح",MOUSE:"فأرة",PRINTER:"طابعة",MONITOR:"شاشة",LAPTOP:"حاسب محمول",TABLET:"جهاز لوحي",WATCH:"ساعة"};
 const applePart=/^(?:25-)?(?:MYQT3ZEA|MUVT3ZEA)$/i.test(sku.trim());
 const brand=product[1]?.toUpperCase()==="APPLE"?"آبل":product[1]?"سامسونج":applePart?"آبل":"";
 const details=product[3].replace(/USB-C TO (?:USB-)?C\b/gi,"USB-C إلى USB-C")
  .replace(/\b(\d+)W\b/gi,"$1 واط").replace(/\b(\d+)M\b/gi,"$1 متر")
  .replace(/\b(?:WH|WHITE)$/i,"أبيض").replace(/\b(?:BK|BLACK)$/i,"أسود");
 return [types[product[2].toUpperCase()],brand,details].filter(Boolean).join(" ");
}
