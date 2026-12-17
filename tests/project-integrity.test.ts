import test from "node:test";
import assert from "node:assert/strict";
import { createEventBundle,createItem } from "../src/lib/factory.ts";
import {computeTransfers} from "../src/lib/accounting.ts";
import {myRole,finishTask,newTask,projectProgress,projectAlerts,visibleTasks,canManage} from "../src/lib/project.ts";
import type {Profile,ProjectPhase} from "../src/types/budget.ts";
const owner:Profile={id:"o",displayName:"owner",phoneNormalized:"",createdAt:""};
const create=(type:"trip"|"project"="project")=>{
 const b=createEventBundle(owner,{name:"test",type,participants:[{name:"worker"},{name:"contractor"}]});
 b.items=[createItem(b.event,{categoryKey:"supplies",title:"parts",status:"paid",actualAmount:900,plannedAmount:900,paidByParticipantId:b.participants[0].id})];
 return b;
};
test("project team members start as non-paying viewers, trips stay shared",()=>{
 const b=create();
 assert.deepEqual(b.participants.map(p=>p.weight),[1,0,0]);
 assert.equal(b.participants[1].projectRole,"viewer");
 b.participants[1].projectRole="worker";b.participants[2].projectRole="contractor";
 assert.deepEqual(computeTransfers(b),[]);
 b.participants[2].weight=1;
 assert.deepEqual(computeTransfers(b).map(t=>t.amount),[450]);
 assert.deepEqual(computeTransfers(create("trip")).map(t=>t.amount),[300,300]);
});
test("missing role or explicit read-only never grants managerial access",()=>{
 const b=create(),user={...owner,id:"member"};
 const m=b.participants[1];m.profileId=user.id;m.projectRole=null;
 assert.equal(myRole(b,user),"viewer");
 m.projectRole="manager";m.access="view";assert.equal(myRole(b,user),"viewer");
 assert.equal(myRole(b,owner),"owner");
});
test("only assigned work for worker, supervisor approves separately",()=>{
 const b=create(),user={...owner,id:"member"},m=b.participants[1];m.profileId=user.id;m.projectRole="worker";
 const task=newTask(b.event.id,{title:"one",assigneeId:m.id});
 b.tasks=[task,newTask(b.event.id,{title:"other"})];
 assert.deepEqual(visibleTasks(b,user),[task]);
 assert.equal(canManage(myRole(b,user)),false);
 const review=finishTask(task,"worker","worker");
 assert.equal(review.status,"review");assert.equal(finishTask(review,"supervisor","lead").status,"done");
 assert.equal(projectAlerts([],[{...review,dueDate:"2026-01-01"}],"2026-01-02").length,1);
});
test("unstarted phases count, weighted progress is not task count",()=>{
 const phases:ProjectPhase[]=[{id:"1",title:"1",status:"done"},{id:"2",title:"2",status:"pending"}];
 const task=newTask("x",{title:"one",phaseId:"1",status:"done"});
 assert.equal(projectProgress(phases,[task]),.5);
 phases[1].progressWeight=3;
 assert.equal(projectProgress(phases,[task]),.25);
 assert.equal(projectProgress([],[]),0);
 assert.equal(projectProgress([],[task]),1);
});

import {projectReport} from "../src/lib/projectReport.ts";
test("settled below plan is closed, undated items last, foreign partial counted once",()=>{
 const b=create();
 b.event.phases=[{id:"a",title:"a",status:"active",endDate:"2026-01-01"},{id:"b",title:"b",status:"pending"}];
 const i=b.items[0];
 b.items=[{...i,actualAmount:750,vendor:" A ",phaseId:"a"},
 {...i,id:"2",vendor:"A",phaseId:"removed",status:"planned",plannedAmount:50,actualAmount:null,dueDate:null},
 {...i,id:"3",vendor:"B",phaseId:"a",currency:"USD",exchangeRate:3.75,status:"booked",plannedAmount:100,actualAmount:20,dueDate:"2026-01-02"}];
 const r=projectReport(b,"2026-01-03");
 assert.deepEqual(r.payments.map(i=>i.id),["3","2"]);
 assert.equal(r.lateAmount,300);
 assert.equal(r.forecast,1175);
 assert.equal(r.timeline[0].late,true);
 assert.equal(r.timeline[0].spent,825);
 assert.equal(r.unassigned?.due,50);
 assert.equal(r.vendors.length,2);
 assert.equal(r.vendors.find(v=>v.name==="A")?.due,50);
});
test("empty project, same-day deadlines and review queue",()=>{
 const b=create();b.items=[];
 assert.equal(projectReport(b).forecast,0);
 b.tasks=[newTask(b.event.id,{title:"approval",status:"review",dueDate:"2025-01-01"}),newTask(b.event.id,{title:"today",dueDate:"2026-01-01"})];
 const r=projectReport(b,"2026-01-01");
 assert.equal(r.lateTasks.length,0);
 assert.equal(r.review.length,1);
});
import {projectDates} from "../src/lib/projectDates.ts";
test("timeline includes same-day phases, leap days, excludes invalid ranges",()=>{
 const p:ProjectPhase={id:"x",title:"x",status:"pending",startDate:"2024-02-29",endDate:"2024-02-29"};
 const d=projectDates([p,{...p,startDate:"2024-02-28"},{...p,endDate:"2024-02-26"}],"2024-02-29")!;
 assert.equal(d.rows.length,2);assert.equal(d.rows[1].width,50);assert.equal(d.marker,75);
 assert.equal(projectDates([{...p,startDate:"2024-02-30"}],"2024-02-28"),null);
});

import {contractTotals} from "../src/lib/contract.ts";
test("contract installments across phases count existing expenses once",()=>{
 const b=create(),c={id:"c",title:"a",amount:100000,phase:null};
 b.items=[40000,35000,25000].map((n,i)=>({...b.items[0],id:String(i),phaseId:String(i),contractId:c.id,plannedAmount:n,actualAmount:i===0?15000:null}));
 b.items.push({...b.items[0],id:"extra",contractId:null});
 const r=contractTotals(b,c);
 assert.equal(r.planned,100000);assert.equal(r.balance,85000);assert.equal(r.unallocated,0);assert.equal(r.items.length,3);
});

import {progressClaim,withChanges} from "../src/lib/contract.ts";
test("المستخلص: المستحق حسب نسب الإنجاز ناقص المحتجز والمدفوع، وأوامر التغيير ترفع قيمة العقد",()=>{
 const b=create(),c={id:"c",title:"a",amount:100000,phase:null};
 b.items=[40000,60000].map((n,i)=>({...b.items[0],id:String(i),phaseId:"p"+i,contractId:c.id,plannedAmount:n,actualAmount:i===0?10000:null,currency:b.event.baseCurrency}));
 const r=progressClaim(b,c,{p0:50,p1:10},10);
 assert.equal(r.earned,26000); // 20000 + 6000
 assert.equal(r.retention,2600);
 assert.equal(r.paid,10000);
 assert.equal(r.net,13400);
 assert.equal(progressClaim(b,c,{p0:150},0).rows.find(x=>x.phaseId==="p0")!.percent,100);
 assert.equal(withChanges(c,[{amount:5000},{amount:null}]).amount,105000);
 assert.equal(withChanges({...c,amount:null},[{amount:5000}]).amount,null);
});
