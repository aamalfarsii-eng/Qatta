// Exact decimal multiplication only near a half-unit boundary.
export function minorUnits(amount:number,scale:number,rate=1):number {
 const raw=Math.abs(amount)*rate*scale;
 if(!Number.isFinite(raw))return 0;
 const sign=Math.sign(amount);
 if(Math.abs(raw%1-0.5)>Number.EPSILON*raw*3)return sign*Math.round(raw);
 function parts(value:number){
  const [mantissa,exponent]=String(value).split("e");
  const [whole,fraction=""]=mantissa.split(".");
  return {digits:BigInt(whole+fraction),power:Number(exponent||0)-fraction.length};
 }
 const a=parts(Math.abs(amount)),b=parts(rate);
 const power=a.power+b.power;
 const numerator=a.digits*b.digits*BigInt(scale);
 if(power>=0)return sign*Number(numerator*10n**BigInt(power));
 const divisor=10n**BigInt(-power);
 return sign*Number((numerator+divisor/2n)/divisor);
}
