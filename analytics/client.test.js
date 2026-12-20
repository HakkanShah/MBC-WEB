const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch(); let fails=0;
 const T=(n,c,x)=>{ if(!c) fails++; console.log((c?'  PASS  ':'  FAIL  ')+n+(x!==undefined?'   got: '+x:'')); };
 const VP={viewport:{width:412,height:915},isMobile:true,hasTouch:true};

 // hiddenFromStart: the tab is hidden before any page script runs, like a prefetch
 async function open(ctx,{hiddenFromStart,noMouse}={}){
   await ctx.addInitScript(()=>Object.defineProperty(navigator,'webdriver',{get:()=>false}));
   // a phone has no mouse; Chromium emits a synthetic pointermove on load, so hide it
   if(noMouse) await ctx.addInitScript(()=>addEventListener('pointermove',e=>e.stopImmediatePropagation(),true));
   if(hiddenFromStart) await ctx.addInitScript(()=>{
     Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true});
     Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});
   });
   const p=await ctx.newPage(); const got=[];
   await p.route('**/mbc-insight.hakkanparbej.workers.dev/**', async r=>{
     const buf=r.request().postDataBuffer();
     got.push(JSON.parse(buf?buf.toString('utf8'):'{}'));
     await r.fulfill({status:200,body:'ok',headers:{'Access-Control-Allow-Origin':'*'}});
   });
   await p.goto('http://localhost:8777/',{waitUntil:'domcontentloaded'});
   return {p,got};
 }
 const hide = p=>p.evaluate(()=>{Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true});
   Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});document.dispatchEvent(new Event('visibilitychange',{bubbles:true}))});
 const types = g=>JSON.stringify(g.map(x=>x.t));

 let ctx=await b.newContext(VP); let {p,got}=await open(ctx,{noMouse:true});
 await p.waitForTimeout(1500); await hide(p); await p.waitForTimeout(700);
 T('open, touch nothing, leave after 1.5s -> one visit', got.length===1 && got[0].t==='visit', types(got));
 T('   that visit carries the session stats', !!(got[0]&&got[0].s), JSON.stringify(got[0]&&got[0].s));
 await ctx.close();

 ctx=await b.newContext(VP); ({p,got}=await open(ctx,{noMouse:true}));
 await p.waitForTimeout(600); await hide(p); await p.waitForTimeout(900);
 T('open and leave inside 1s -> nothing (too brief to be a read)', got.length===0, types(got));
 await ctx.close();

 ctx=await b.newContext(VP); ({p,got}=await open(ctx,{noMouse:true}));
 await p.waitForTimeout(4000);
 T('open and just read for 4s -> one visit', got.length===1 && got[0].t==='visit', types(got));
 await ctx.close();

 ctx=await b.newContext(VP); ({p,got}=await open(ctx));
 await p.touchscreen.tap(206,760); await p.waitForTimeout(700);
 T('tap -> visit at once', got.filter(x=>x.t==='visit').length===1, types(got));
 await ctx.close();

 ctx=await b.newContext(VP); ({p,got}=await open(ctx,{hiddenFromStart:true}));
 await p.waitForTimeout(5000);
 T('tab hidden from the start (prefetch) -> nothing ever sent', got.length===0, types(got));
 await ctx.close();

 ctx=await b.newContext(VP);
 let a=await open(ctx); await a.p.touchscreen.tap(206,760); await a.p.waitForTimeout(700); await a.p.close();
 let c=await open(ctx); await c.p.waitForTimeout(4200);
 T('reload a minute later -> no second visit', c.got.filter(x=>x.t==='visit').length===0, types(c.got));
 await ctx.close();

 await b.close();
 console.log(fails?'\n'+fails+' FAILED':'\nall green'); process.exit(fails?1:0);
})();
