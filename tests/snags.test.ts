import test from "node:test";
import assert from "node:assert/strict";
import {newTask} from "../src/lib/project.ts";
import {SNAG_PREFIX,isSnag,snagState,snagSummary,sortSnags,snagReport,snagTitle} from "../src/lib/snags.ts";

test("العيوب: الحالة والملخص والترتيب ومحضر الاستلام",()=>{
 const a=newTask("e",{title:SNAG_PREFIX+"تسريب في الحمام",dueDate:"2026-12-10",assigneeId:"p1",phaseId:"ph"},1);
 const b=newTask("e",{title:SNAG_PREFIX+"شرخ في الجدار",dueDate:"2026-12-30"},2);
 const c={...newTask("e",{title:SNAG_PREFIX+"باب لا يقفل"},3),status:"review" as const};
 const d={...newTask("e",{title:SNAG_PREFIX+"دهان",notes:"الغرفة 2"},4),status:"done" as const,approvedBy:"أحمد"};
 const normal=newTask("e",{title:"صب السقف"},5);
 const all=[normal,d,c,b,a];
 assert.equal(isSnag(normal),false);assert.equal(snagTitle(a),"تسريب في الحمام");
 assert.deepEqual([a,c,d].map(snagState),["open","fixed","closed"]);
 const s=snagSummary(all,"2026-12-17");
 assert.deepEqual({...s},{total:4,open:2,fixed:1,closed:1,late:1,readyForHandover:false});
 assert.deepEqual(sortSnags(all,"2026-12-17").map(snagTitle),["تسريب في الحمام","شرخ في الجدار","باب لا يقفل","دهان"]);
 const r=snagReport(all,[{id:"ph",title:"التشطيب",status:"active"}],{p1:"مقاول السباكة"},"2026-12-17");
 assert.equal(r.rows.length,4);
 assert.deepEqual(r.rows[0].slice(1,6),["تسريب في الحمام","التشطيب","مقاول السباكة","2026-12-10","مفتوح"]);
 assert.equal(r.rows[3][1],"دهان — الغرفة 2");assert.equal(r.rows[3][6],"أحمد");
 assert.equal(snagSummary([d],"2026-12-17").readyForHandover,true);
 assert.equal(snagSummary([normal],"2026-12-17").readyForHandover,false);
});

test("العيوب: صور قبل وبعد داخل قائمة التحقق ولا تُحسب خطوات",async()=>{
 const {addSnagPhoto,removeSnagPhoto,snagPhotos,snagPhotoRoom,taskSteps,MAX_SNAG_PHOTOS}=await import("../src/lib/snags.ts");
 let t={...newTask("e",{title:SNAG_PREFIX+"تسريب"},1),checklist:[{id:"s1",title:"فك المغسلة",done:false}]};
 t=addSnagPhoto(t,"before","e/1.jpg","a");t=addSnagPhoto(t,"after","e/2.jpg","b");t=addSnagPhoto(t,"before","e/3.jpg","c");
 assert.deepEqual(snagPhotos(t).map(p=>[p.stage,p.path]),[["before","e/1.jpg"],["after","e/2.jpg"],["before","e/3.jpg"]]);
 assert.deepEqual(taskSteps(t).map(s=>s.id),["s1"]);
 const r=snagReport([t],[],{},"2026-12-17");assert.equal(r.head.at(-1),"صور قبل/بعد");assert.equal(r.rows[0].at(-1),"2/1");
 t=removeSnagPhoto(t,snagPhotos(t)[0].id);assert.equal(snagPhotos(t).length,2);
 // الحد لكل مرحلة: أكثر من صورة قبل وأكثر من صورة بعد
 for(let i=0;i<10;i++)t=addSnagPhoto(t,"after","x"+i,"z"+i);
 assert.equal(snagPhotos(t).filter(p=>p.stage==="after").length,MAX_SNAG_PHOTOS);
 assert.equal(snagPhotoRoom(t,"after"),0);assert.equal(snagPhotoRoom(t,"before"),MAX_SNAG_PHOTOS-1);
 for(let i=0;i<3;i++)t=addSnagPhoto(t,"before","y"+i,"w"+i);
 assert.equal(snagPhotos(t).filter(p=>p.stage==="before").length,4);
});
