import {mkdirSync,copyFileSync} from "node:fs";
const root="public/bill-reader/";
mkdirSync(root,{recursive:true});
for(const [src,dst] of [
 ["tesseract.js/LICENSE.md","tesseract-LICENSE.txt"],
 ["pdfjs-dist/legacy/build/pdf.min.mjs","pdf.min.mjs"],
 ["pdfjs-dist/legacy/build/pdf.worker.min.mjs","pdf.worker.min.mjs"],
 ["tesseract.js/dist/worker.min.js","worker.min.js"],
 ["tesseract.js-core/tesseract-core-lstm.wasm.js","core.wasm.js"],
 ["@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz","ara.traineddata.gz"],
 ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz","eng.traineddata.gz"],
 ...["pdfjs-dist","tesseract.js-core"].map(p=>[p+"/LICENSE",p+"-LICENSE.txt"])
])copyFileSync("node_modules/"+src,root+dst);
