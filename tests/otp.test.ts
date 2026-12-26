import test from "node:test";
import assert from "node:assert/strict";
import {cleanCode,clock,isAlreadyRegistered,noteSend,noteSuccess,noteWrong,openedBySms,otpError,readLedger,saudiMobile,sendWait,MAX_SENDS_PER_HOUR,RESEND_SECONDS} from "../src/lib/otp.ts";

const mem=()=>{const m=new Map<string,string>();return{getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)}}};

test("saudi mobiles only",()=>{
 assert.equal(saudiMobile("0501234567"),"+966501234567");
 assert.equal(saudiMobile("٠٥٠١٢٣٤٥٦٧"),"+966501234567");
 assert.equal(saudiMobile("+966 50 123 4567"),"+966501234567");
 assert.equal(saudiMobile("0111234567"),null);
 assert.equal(saudiMobile("+971501234567"),null);
 assert.equal(saudiMobile("05012345"),null);
});

test("resend waits 60 seconds and caps per hour",()=>{
 const s=mem(),p="+966501234567";let t=1_000_000;
 assert.equal(sendWait(readLedger(s,p),t),0);
 noteSend(s,p,t);
 assert.equal(sendWait(readLedger(s,p),t+1000),RESEND_SECONDS-1);
 assert.equal(sendWait(readLedger(s,p),t+RESEND_SECONDS*1000),0);
 for(let i=1;i<MAX_SENDS_PER_HOUR;i++){t+=RESEND_SECONDS*1000;noteSend(s,p,t)}
 const w=sendWait(readLedger(s,p),t+RESEND_SECONDS*1000);
 assert.ok(w>RESEND_SECONDS,"hour cap applies");
 assert.equal(sendWait(readLedger(s,p),1_000_000+3600_000+1),0);
});

test("five wrong codes lock for ten minutes, success clears",()=>{
 const s=mem(),p="+966501234567",t=5_000_000;
 for(let i=0;i<4;i++)noteWrong(s,p,t);
 assert.equal(readLedger(s,p).lockedUntil,0);
 noteWrong(s,p,t);
 assert.ok(sendWait(readLedger(s,p),t)>=599);
 noteSuccess(s,p);
 assert.equal(readLedger(s,p).lockedUntil,0);
});

test("raw supabase errors become arabic messages",()=>{
 assert.equal(otpError({message:"Token has expired or is invalid",code:"otp_expired"}).kind,"expired");
 assert.equal(otpError({message:"Signups not allowed for otp"}).kind,"no_account");
 assert.equal(otpError({message:"For security purposes, you can only request this after 42 seconds.",status:429}).kind,"rate");
 assert.equal(otpError({message:"Error sending sms OTP to provider",status:500}).kind,"unavailable");
 assert.equal(otpError({message:"Invalid phone number format"}).kind,"phone");
 for(const e of [otpError({message:"weird"}),otpError({message:"Token has expired"})])assert.doesNotMatch(e.message,/[a-z]{4}/i);
});

test("already-registered phone is detected for duplicate release",()=>{
 assert.equal(isAlreadyRegistered({message:"Phone number already registered"}),true);
 assert.equal(isAlreadyRegistered({code:"phone_exists",message:"exists"}),true);
 assert.equal(isAlreadyRegistered({message:"Token has expired"}),false);
 assert.equal(isAlreadyRegistered(null),false);
});

test("code cleaning and clock",()=>{
 assert.equal(cleanCode("١٢٣ 456x7"),"123456");
 assert.equal(clock(65),"1:05");
});

test("only a session opened by an SMS code may settle the old password",()=>{
 const jwt=(p:object)=>"h."+Buffer.from(JSON.stringify(p)).toString("base64url")+".s";
 assert.equal(openedBySms(jwt({amr:[{method:"otp",timestamp:1}]})),true);
 assert.equal(openedBySms(jwt({amr:[{method:"password",timestamp:1}]})),false);
 for(const t of [jwt({}),"","a.b.c"])assert.equal(openedBySms(t),false);
});
