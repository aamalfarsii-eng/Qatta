export function digitsFor(currency:string){
 return currency==="JPY"?0:["KWD","BHD","OMR"].includes(currency)?3:2;
}
export function receiptSummary(rows:{amount:number;phaseId?:string|null}[],currency:string,total:number|null,defaultPhase=""){
 const factor=10**digitsFor(currency);
 const units=(n:number)=>Math.round((n+Number.EPSILON)*factor);
 const sum=rows.reduce((s,r)=>s+units(r.amount),0);
 const phases=new Set(rows.map(r=>r.phaseId??defaultPhase));
 return {sum:sum/factor,gap:total==null?null:(units(total)-sum)/factor,mixed:phases.size>1,phase:rows.length?(rows[0].phaseId??defaultPhase):defaultPhase};
}
