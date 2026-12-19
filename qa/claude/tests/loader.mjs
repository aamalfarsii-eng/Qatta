// Resolve hook for running app sources under `node --experimental-strip-types`:
// maps "@/..." to src/... and adds ".ts"/".tsx" to extensionless relative imports.
import {existsSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../..");
export async function resolve(spec,ctx,next){
  let s=spec;
  if(s.startsWith("@/"))s=pathToFileURL(path.join(root,"src",s.slice(2))).href;
  if(s.startsWith("file:")||s.startsWith(".")){
    const base=s.startsWith("file:")?fileURLToPath(s):path.resolve(path.dirname(fileURLToPath(ctx.parentURL)),s);
    if(!path.extname(base)||!existsSync(base)){
      for(const ext of [".ts",".tsx","/index.ts"]) if(existsSync(base+ext)) return next(pathToFileURL(base+ext).href,ctx);
    }
    if(s.startsWith("file:"))return next(s,ctx);
  }
  return next(s,ctx);
}
