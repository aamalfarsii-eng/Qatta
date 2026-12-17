import test from "node:test";
import assert from "node:assert/strict";
import {savingTips} from "../src/lib/plan.ts";

const L=(o:Record<string,unknown>)=>({kind:"variable",title:"x",planned:0,actual:null,monthKey:"2026-12",isPrivate:false,householdId:"h",recurring:false,...o}) as never;

test("فرص التوفير: الاشتراكات السنوية، تجاوز السقف المتكرر، وخفض 10٪",()=>{
 const lines=[
  L({kind:"fixed",title:"نتفلكس",planned:45,recurring:true}),
  L({kind:"fixed",title:"إيجار",planned:3000,recurring:true}),
  L({kind:"fixed",title:"مرة واحدة",planned:500,recurring:false}),
  L({kind:"fixed",title:"خاص",planned:99,recurring:true,isPrivate:true}),
  L({title:"مطاعم",planned:800,actual:1000,monthKey:"2026-11"}),
  L({title:"مطاعم ",planned:800,actual:900,monthKey:"2026-10"}),
  L({title:"مطاعم",planned:800,actual:700,monthKey:"2026-09"}),
  L({title:"وقود",planned:400,actual:450,monthKey:"2026-11"}),
  L({title:"بقالة",planned:2000,actual:1500,monthKey:"2026-12"}),
  L({title:"مطاعم",planned:800,actual:300,monthKey:"2026-12"}),
  L({title:"أخرى",householdId:"z",planned:1,actual:9999,monthKey:"2026-12"}),
 ];
 const s=savingTips(lines,"2026-12","h");
 assert.deepEqual(s.recurring.map(r=>r.title),["إيجار","نتفلكس"]);
 assert.equal(s.recurringYearly,36540);
 assert.deepEqual(s.overCap,[{title:"مطاعم",months:2,excess:300}]);
 assert.deepEqual(s.trim,{title:"بقالة",actual:1500,yearly:1800});
 assert.equal(s.count,3);
 assert.equal(savingTips([],"2026-12","h").count,0);
});
