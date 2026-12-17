// قياس وقت قارئ الصور المحلي (tesseract بالإنجليزي فقط كما في billReader.ts:24) على صفحة عربية وإنجليزية.
// التشغيل: node qa/claude/perf/ocr-timing.mjs <مجلد فيه en-1.png و ar-1.png>
import {createWorker} from "tesseract.js";
import {tmpdir} from "node:os";
const dir=process.argv[2];
const t0=performance.now();
const w=await createWorker("eng",1,{langPath:new URL("../../../public/bill-reader",import.meta.url).pathname,cachePath:tmpdir()});
console.log("تجهيز القارئ",Math.round(performance.now()-t0)+"ms");
for(const f of ["en-1.png","ar-1.png"]){
  const s=performance.now();const r=await w.recognize(dir+"/"+f);
  console.log(f,Math.round(performance.now()-s)+"ms",JSON.stringify(r.data.text.trim().replace(/\s+/g," ").slice(0,140)));
}
await w.terminate();
