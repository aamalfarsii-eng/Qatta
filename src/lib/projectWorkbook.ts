import {strToU8,zipSync} from "fflate";
import type {EventBundle} from "../types/budget.ts";
import type {projectReport} from "./projectReport.ts";
import {itemActualBase} from "./accounting.ts";
import {entryDate,isBuildCost,netTotals} from "./income.ts";
import {WORK_STATUS,projectProgress} from "./project.ts";

type Row=(string|number)[];
const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const mime="application/vnd.openxmlformats-officedocument.spreadsheetml.";
function escapeXml(s:string){
 return s.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,"")
  .replace(/_x([0-9a-f]{4})_/gi,"_x005F_x$1_").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
function sheet(rows:Row[]){
 const last=String.fromCharCode(64+rows[0].length)+rows.length;
 const body=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
  const ref=String.fromCharCode(65+j)+(i+1);
  // All user content is inline text. Never allow a title to become a formula.
  return typeof v==="number"&&Number.isFinite(v)?'<c r="'+ref+'"><v>'+v+'</v></c>':
   '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(String(v))+'</t></is></c>';
 }).join("")+"</row>").join("");
 return '<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="9" width="22" customWidth="1"/></cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+last+'"/></worksheet>';
}
export function projectWorkbook(b:EventBundle,r:ReturnType<typeof projectReport>){
 const cur=b.event.baseCurrency;
 const phases=new Map(r.timeline.map(p=>[p.id,p.title]));
 const phase=(id?:string|null)=>phases.get(id??"")||"دون مرحلة";
 const costs=(p:{planned:number;spent:number;due:number})=>[p.planned,p.spent,p.due,cur];
 const tables:[string,Row[]][]=[
  ["الملخص",[["المشروع",b.event.name],["التاريخ",r.day],["العملة",cur],["الميزانية مع الاحتياطي",r.totals.plannedWithContingency],
   ["الفعلي",r.totals.actualTotal],["المتبقي المخطط",r.remaining],["منه متأخر",r.lateAmount],["التكلفة المتوقعة",r.forecast],
   ["التوقع ناقص الميزانية",r.gap],["الإنجاز (%)",Math.round(100*projectProgress(b.event.phases??[],b.tasks??[]))]]],
  ["المراحل",[["المرحلة","المخطط","الفعلي","المتبقي","العملة","الإنجاز (%)","البداية","النهاية"],
   ...r.timeline.map(p=>[p.title,...costs(p),p.progress,p.startDate||"",p.endDate||""]),...(r.unassigned?[["دون مرحلة",...costs(r.unassigned)]]:[])]],
  ["الجهات",[["الجهة","المخطط","الفعلي","المتبقي","العملة"],...r.vendors.map(v=>[v.name||"دون جهة",...costs(v)])]],
  ["الدفعات المفتوحة",[["البند","المرحلة","الجهة","الموعد","المتبقي","العملة"],...r.payments.map(i=>[i.title,phase(i.phaseId),i.vendor||"",i.dueDate||"",r.due(i),cur])]],
  ["المهام",[["المهمة","المرحلة","الحالة","البداية","الموعد"],...(b.tasks??[]).map(t=>[t.title,phase(t.phaseId),WORK_STATUS[t.status],t.startDate||"",t.dueDate||""])]]
 ];
 if(b.income){
  const net=netTotals(b);
  tables[0][1].push(["كل الدخل",net.income],["كل المصاريف",net.expenses],["الصافي",net.net],...(net.build?[["كلفة البناء",net.build] as Row]:[]));
  tables.splice(1,0,["الدخل والمصاريف",[["التاريخ","النوع","البيان","الجهة","المبلغ","العملة"],
   ...[...b.income.map(i=>["دخل",i] as const),...b.items.map(i=>[isBuildCost(b,i)?"بناء":"مصروف",i] as const)].filter(([,i])=>i.actualAmount!=null)
    .sort((x,y)=>entryDate(x[1]).localeCompare(entryDate(y[1])))
    .map(([kind,i])=>[entryDate(i),kind,i.title,i.vendor||"",itemActualBase(i,cur)??0,cur])]]);
 }
 const files:Record<string,Uint8Array>={};
 const relationships=(data:string)=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+data+'</Relationships>';
 files["_rels/.rels"]=strToU8(relationships('<Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/>'));
 let types='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="'+mime+'sheet.main+xml"/>';
 let sheets="",links="";
 tables.forEach(([name,rows],i)=>{
  const id=i+1,path="worksheets/sheet"+id+".xml";
  files["xl/"+path]=strToU8(sheet(rows));
  types+='<Override PartName="/xl/'+path+'" ContentType="'+mime+'worksheet+xml"/>';
  sheets+='<sheet name="'+name+'" sheetId="'+id+'" r:id="rId'+id+'"/>';
  links+='<Relationship Id="rId'+id+'" Type="'+rel+'/worksheet" Target="'+path+'"/>';
 });
 files["[Content_Types].xml"]=strToU8(types+"</Types>");
 files["xl/_rels/workbook.xml.rels"]=strToU8(relationships(links));
 files["xl/workbook.xml"]=strToU8('<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+sheets+'</sheets></workbook>');
 return zipSync(files,{level:1});
}
