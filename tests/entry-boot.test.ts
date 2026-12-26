import {test} from "node:test";
import assert from "node:assert/strict";
import {AUTH_KEY,DEMO_FLAG,ENTRY_BOOT,LOCAL_DB_KEY,hasStoredSession} from "../src/lib/boot.ts";

const store=(o:Record<string,string>)=>({getItem:(k:string)=>o[k]??null});
function boot({local={},session={},lang="ar",href="https://x.test/"}:{local?:Record<string,string>;session?:Record<string,string>;lang?:string;href?:string}={}){
 const html={lang,dataset:{} as Record<string,string>};
 let submit:(e:unknown)=>void=()=>{};
 const document={documentElement:html,addEventListener:(k:string,f:(e:unknown)=>void)=>{if(k==="submit")submit=f}};
 new Function("document","localStorage","sessionStorage","location",ENTRY_BOOT)(document,store(local),store(session),{href});
 return {splash:html.dataset.boot==="splash",submit};
}

test("a first visit gets the login screen straight from the HTML",()=>{
 assert.equal(boot().splash,false);
 assert.equal(boot({local:{[LOCAL_DB_KEY]:'{"currentProfileId":null}'}}).splash,false);
});

test("a stored session, open sample, English or a sign-in link waits on the splash",()=>{
 assert.equal(boot({local:{[AUTH_KEY]:"{}"}}).splash,true);
 assert.equal(boot({local:{[LOCAL_DB_KEY]:'{"currentProfileId":"p1"}'}}).splash,true);
 assert.equal(boot({session:{[DEMO_FLAG]:"1"}}).splash,true);
 assert.equal(boot({lang:"en"}).splash,true);
 assert.equal(boot({href:"https://x.test/#access_token=a"}).splash,true);
 assert.equal(hasStoredSession(store({[AUTH_KEY]:"{}"})),true);
 assert.equal(hasStoredSession(store({})),false);
});

test("submitting the login form before the app is ready never reaches the address bar",()=>{
 const {submit}=boot();
 let stopped=0;
 const event=(inside:boolean)=>({target:{closest:(s:string)=>inside&&s===".boot-login"?{}:null},preventDefault:()=>{stopped++}});
 submit(event(true));assert.equal(stopped,1);
 submit(event(false));assert.equal(stopped,1);
});
