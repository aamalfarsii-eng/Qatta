import { test } from "node:test";
import assert from "node:assert/strict";
import { plannerRoom, fitsPlannerRoom } from "../src/lib/accounting.ts";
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
