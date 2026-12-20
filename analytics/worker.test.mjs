const store = new Map();
globalThis.caches = { default: {
  async match(req){ const e=store.get(req.url); if(!e) return null;
    if(Date.now()>e.exp){store.delete(req.url);return null;} return new Response(e.v); },
  async put(req,res){ const t=(res.headers.get('Cache-Control')||'').match(/max-age=(\d+)/);
    store.set(req.url,{v:await res.text(),exp:Date.now()+(t?+t[1]:60)*1000}); }
}};
const sent=[]; let nextId=100;
const realFetch=globalThis.fetch;
globalThis.fetch = async (u,o={})=>{
  u=String(u);
  if(u.includes('api.telegram.org')){
    sent.push({m:u.split('/').pop(),...JSON.parse(o.body)});
    return new Response(JSON.stringify({ok:true,result:{message_id:nextId++}}),{status:200});
  }
  if(u.includes('api.github.com')) return new Response(JSON.stringify(
    [4,4,3,3,5,3,5].map(d=>({assets:[{name:'MaroBC.apk',download_count:d},{name:'update.json',download_count:9}]}))),{status:200});
  return realFetch(u,o);
};
const w=(await import('./worker.js')).default;
const env={BOT_TOKEN:'x',CHAT_ID:'1',SALT:'s3cr3t'};
const ctx={waitUntil:p=>p};
const CHROME='Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36';
const cfIN={city:'Kolkata',region:'West Bengal',country:'IN',asOrganization:'Reliance Jio'};
function hit(body,{ip='49.37.1.2',ua=CHROME,cf=cfIN,origin='https://hakkanshah.github.io'}={}){
  const r=new Request('https://w.dev/e',{method:'POST',body:JSON.stringify(body),
    headers:{'Origin':origin,'User-Agent':ua,'CF-Connecting-IP':ip,'Content-Type':'text/plain'}});
  r.cf=cf; return w.fetch(r,env,ctx);
}
let fails=0;
const T=(name,cond)=>{ if(!cond) fails++; console.log((cond?'  PASS  ':'  FAIL  ')+name); };
const n=()=>sent.length;
const last=()=>sent.at(-1).text;

let k=n(); await hit({t:'visit',sid:'a.1',n:1,first:Date.now(),ref:'https://www.instagram.com/x'});
T('new visitor pings', n()===k+1 && /Naya visitor/.test(last()) && /instagram\.com se/.test(last()));
console.log('    ->',JSON.stringify(last()));

k=n(); await hit({t:'visit',sid:'a.2',n:1,first:Date.now()});
T('same IP again inside the window stays quiet', n()===k);
k=n(); await hit({t:'visit',sid:'b.1',n:1,first:Date.now()},{ua:'Mozilla/5.0 (compatible; Googlebot/2.1)'});
T('bot user agent dropped', n()===k);
k=n(); await hit({t:'visit',sid:'c.1',n:1,first:Date.now()},{ip:'3.3.3.3',cf:{country:'US',asOrganization:'AMAZON-AES'}});
T('datacenter network dropped', n()===k);
k=n(); await hit({t:'visit',sid:'d.1',n:1,first:Date.now()},{origin:'https://evil.example'});
T('wrong origin rejected', n()===k);

k=n(); await hit({t:'visit',sid:'p.1',n:1,first:Date.now()},
  {ip:'49.37.4.4',origin:'https://mbc-insight.hakkanparbej.workers.dev'});
T('the self-test page may post', n()===k+1);
k=n(); await hit({t:'visit',sid:'p.2',probe:1,n:1,first:Date.now()},{ip:'49.37.4.4'});
T('a probe ignores the dedupe window', n()===k+1 && last().includes('probe aaya'));
k=n(); await hit({t:'update',sid:'zz.9',s:{top:50,secs:10,vid:-1}});
T('update for an unknown session is ignored', n()===k);

k=n(); await hit({t:'update',sid:'a.1',s:{top:96,secs:154,vid:100}});
T('update edits the first message instead of sending a new one',
  n()===k+1 && sent.at(-1).m==='editMessageText' && /scroll 96%/.test(last()) && /trailer pura dekha/.test(last()));
console.log('    ->',JSON.stringify(last()));

k=n(); await hit({t:'download',sid:'a.1',n:1,s:{top:96,secs:160,vid:100}});
T('download shouts, with the running total', n()===k+1 && /DOWNLOAD APK DABAYA/.test(last()) && /Ab tak <b>27<\/b>/.test(last()));
console.log('    ->',JSON.stringify(last()));
k=n(); await hit({t:'download',sid:'a.1',n:1,s:{top:96,secs:162,vid:100}});
T('second click in the same session suppressed', n()===k);

k=n(); await hit({t:'visit',sid:'e.1',n:4,first:Date.now()-3*86400000},{ip:'49.37.9.9'});
T('returning visitor labelled, no stray "se"',
  n()===k+1 && /Wapas aaya<\/b> — 4th visit/.test(last()) && /3 din pehle/.test(last()) && /direct \/ link se\n/.test(last()) && !/se se/.test(last()));
console.log('    ->',JSON.stringify(last()));

k=n(); await hit({t:'visit',sid:'s.1',n:1,first:Date.now(),s:{top:0,secs:2,vid:-1}},{ip:'49.37.5.5'});
T('a visit that arrives with stats shows them straight away', /📊 scroll 0% · 2s/.test(last()), JSON.stringify(last()));

k=n(); await hit({t:'visit',sid:'f.1',n:22,first:Date.now()-40*86400000},{ip:'49.37.7.7'});
T('ordinal past twenty reads right', /22nd visit/.test(last()));
k=n(); await hit({t:'visit',sid:'g.1',n:11,first:Date.now()-40*86400000},{ip:'49.37.7.8'});
T('eleventh is not "11st"', /11th visit/.test(last()));

k=n(); await hit({t:'visit',sid:'h.1',n:1,first:Date.now()},{ip:'49.37.7.9'});
await hit({t:'update',sid:'h.1',s:{top:30,secs:8,vid:0}});
T('trailer started but not finished reads right', /trailer chalaya/.test(last()));

const kv={d:new Map(),async get(k){return this.d.get(k)},async put(k,v){this.d.set(k,v)}};
k=n(); await w.scheduled({},{...env,MBC:kv},ctx);
T('first cron run only records the baseline', n()===k && kv.d.get('apk_total')==='27');
kv.d.set('apk_total','25');
k=n(); await w.scheduled({},{...env,MBC:kv},ctx);
T('cron reports the rise', n()===k+1 && /\+2 naya APK download/.test(last()));
k=n(); await w.scheduled({},{...env,MBC:kv},ctx);
T('cron silent when nothing changed', n()===k);

const st=await w.fetch(new Request('https://w.dev/stats'),env,ctx);
T('/stats returns the total', (await st.json()).apk_downloads===27);
console.log(fails? '\n'+fails+' FAILED' : '\nall green');
process.exit(fails?1:0);
