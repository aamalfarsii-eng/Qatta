import { test } from "node:test";
import assert from "node:assert/strict";
import { pushBack, backDepth } from "../src/lib/backStack.ts";

test("nested dialog preserves event URL and event close restores list", async () => {
  const url = "https://example.test/?lang=ar&event=42";
  const location = {href:url};
  let pop = () => {};
  const stack: [unknown,string][] = [];
  const history = {
    state: null as unknown,
    replaceState(state:unknown, _:string, href:string){ this.state=state; location.href=href; },
    pushState(state:unknown, _:string, href=location.href){stack.push([this.state,location.href]);this.replaceState(state,"",href);},
    back(){const [state,href]=stack.pop()!;this.replaceState(state,"",href);pop();}
  };
  Object.assign(globalThis,{history,window:{location,addEventListener:(_:string,fn:()=>void)=>{pop=fn;}}});
  const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
  try {
    const close=pushBack(()=>assert.fail(),true);
    await tick();
    assert.equal(location.href,url);
    const dialog=pushBack(()=>assert.fail());
    await tick();
    dialog();
    assert.equal(location.href,url);
    close();
    assert.equal(location.href,"https://example.test/?lang=ar");
    assert.equal(backDepth(),0);
    let closed=false;
    location.href=url;
    pushBack(()=>{closed=true;},true);
    await tick();
    history.back();
    assert.ok(closed);
    assert.equal(location.href,"https://example.test/?lang=ar");
  } finally {
    Reflect.deleteProperty(globalThis,"window");
    Reflect.deleteProperty(globalThis,"history");
  }
});
