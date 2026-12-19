// نسخة مطابقة لطريقة billReader.ts (الأسطر 61-104) في إعادة بناء الصفوف من طبقة نص PDF، لتشغيلها في Node
import {readFileSync} from "node:fs";
export async function pdfText(path:string){
  const pdf:any=await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc=await pdf.getDocument({data:new Uint8Array(readFileSync(path)),isEvalSupported:false,useSystemFonts:false,verbosity:0}).promise;
  let text="";
  for(let i=1;i<=Math.min(8,doc.numPages);i++){
    const page=await doc.getPage(i);
    const rows=new Map<number,{x:number;s:string}[]>();
    for(const item of (await page.getTextContent()).items as any[]){
      if(!("str" in item)||!item.str.trim())continue;
      const y=Math.round(item.transform[5]),key=[y,y-1,y+1,y-2,y+2].find(k=>rows.has(k))??y;
      if(!rows.has(key))rows.set(key,[]);
      rows.get(key)!.push({x:item.transform[4],s:item.str.trim()});
    }
    text+="\n"+Array.from(rows).sort((a,b)=>b[0]-a[0]).map(([,r])=>r.sort((a,b)=>a.x-b.x).map(a=>a.s).join(" ")).join("\n");
  }
  await doc.destroy();
  return text;
}
