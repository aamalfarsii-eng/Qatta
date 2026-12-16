export function taxFields(encoded:string){
 try{
  const bytes=Uint8Array.from(atob(encoded.trim()),x=>x.charCodeAt(0));
  const fields:string[]=[];let i=0;
  for(let tag=1;tag<=5;tag++){
   if(bytes[i++]!==tag)return null;
   const n=bytes[i++];if(!n||i+n>bytes.length)return null;
   fields[tag]=new TextDecoder().decode(bytes.slice(i,i+n));i+=n;
  }
  if(!/^\d{15}$/.test(fields[2])||!/^\d{4}-\d\d-\d\d/.test(fields[3])||!/^\d{1,9}(\.\d{1,2})?$/.test(fields[4]))return null;
  return {vendor:fields[1],amount:Number(fields[4]),date:fields[3].slice(0,10)};
 }catch{return null}
}
export async function readTaxCode(canvas:HTMLCanvasElement){
 const {default:decode}=await import("jsqr");
 const small=document.createElement("canvas"),factor=Math.min(1,1450/Math.max(canvas.width,canvas.height));
 small.width=canvas.width*factor;small.height=canvas.height*factor;
 const ctx=small.getContext("2d")!;
 ctx.drawImage(canvas,0,0,small.width,small.height);
 const {data,width,height}=ctx.getImageData(0,0,small.width,small.height);
 const code=decode(data,width,height,{inversionAttempts:"dontInvert"});
 return code?taxFields(code.data):null;
}
