import { test } from "node:test";
import assert from "node:assert/strict";
import { plannerBudget, plannerRoom, fitsPlannerRoom } from "../src/lib/accounting.ts";
import type { EventBundle, ExpenseItem } from "../src/types/budget.ts";
const row=(plannedAmount:number,actualAmount:number|null=null)=>({plannedAmount,actualAmount,exchangeRate:1} as ExpenseItem);
test("trip suggestions exclude contingency and count actual overruns",()=>{
 const b={event:{budgetMode:"top_down",totalBudget:6000,baseCurrency:"SAR",contingencyPercent:10},participants:[],items:[row(4860,4830),row(450)]} as unknown as EventBundle;
 assert.equal(plannerRoom(b),690);
 assert.equal(fitsPlannerRoom(b,[row(690)]),true);
 assert.equal(fitsPlannerRoom(b,[row(690.01)]),false);
 assert.equal(fitsPlannerRoom(b,[row(1290)]),false);
 b.items=[row(4860,5500),row(450)];
 assert.equal(plannerRoom(b),50);
 b.items=[row(6100)];
 assert.equal(plannerRoom(b),0);
});

test("Abha: paid savings offset overruns without releasing contingency or unspent plan",()=>{
 const paid=(plan:number, actual:number):ExpenseItem=>({...row(plan,actual), status:"paid"});
 const b={event:{budgetMode:"top_down",totalBudget:6000,baseCurrency:"SAR",contingencyPercent:10},participants:[],items:[paid(2100,1980),paid(2400,2550),paid(300,240),paid(60,60),row(450)]} as unknown as EventBundle;
 assert.equal(plannerRoom(b),690);
 assert.equal(fitsPlannerRoom(b,[row(690.01)]),false);
 b.items[1]=paid(2400,2700);
 assert.equal(plannerRoom(b),570);
 b.items[4]=row(450,100);
 assert.equal(plannerRoom(b),570);
});

test("a trip without a total budget offers nothing to split: its plan is already allocated",()=>{
 const b={event:{budgetMode:"bottom_up",totalBudget:0,baseCurrency:"SAR",contingencyPercent:0},participants:[],items:[row(1420),row(2250,2250)]} as unknown as EventBundle;
 assert.equal(plannerBudget(b),null);
 b.event={...b.event,budgetMode:"top_down",totalBudget:6000};
 assert.equal(plannerBudget(b),2330);
 b.event={...b.event,totalBudget:3000};
 assert.equal(plannerBudget(b),null);
});
