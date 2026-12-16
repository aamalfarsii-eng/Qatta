import test from "node:test";
import assert from "node:assert/strict";
import {strFromU8,unzipSync} from "fflate";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {projectReport} from "../src/lib/projectReport.ts";
import {projectWorkbook} from "../src/lib/projectWorkbook.ts";
test("XLSX exports numeric currency values and protects literal titles",()=>{
 const b=createEventBundle({id:"p",displayName:"owner",phoneNormalized:"",createdAt:""},{type:"project",name:"=1+1 & <test>"});
 b.event.baseCurrency="KWD";
 b.items=[createItem(b.event,{title:"=2+2",categoryKey:"supplies",plannedAmount:1.237,currency:"KWD",exchangeRate:1})];
 const files=unzipSync(projectWorkbook(b,projectReport(b)));
 assert.equal(Object.keys(files).length,9);
 const xml=strFromU8(files["xl/worksheets/sheet4.xml"]);
 assert.match(xml,/<v>1.237<\/v>/);
 assert.match(xml,/rightToLeft="1"/);
 assert.match(xml,/=2\+2/);
 assert.doesNotMatch(xml,/<f[ >]/);
 assert.match(strFromU8(files["xl/worksheets/sheet1.xml"]),/&amp; &lt;test&gt;/);
});
