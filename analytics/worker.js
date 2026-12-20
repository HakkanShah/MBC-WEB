/*  MARO BC — Telegram relay for site visits.
 *  Cloudflare Worker. No database: de-duplication uses the edge Cache API,
 *  and the only stored value is the running APK download total in KV.
 *
 *  Secrets (wrangler secret put ...):  BOT_TOKEN  CHAT_ID  SALT  [GH_TOKEN]
 *  Optional KV binding: MBC   (only used to spot new APK downloads on the cron)
 */

const SITE   = 'https://hakkanshah.github.io';
const REPO   = 'HakkanShah/MBC-WEB';
const DEDUPE = 1800;   // seconds: same IP + browser inside this window = one visit
const MAXBODY = 1200;  // bytes

// user agents that are never a person looking at the page
const BOTS = /bot|crawl|spider|slurp|scrape|fetch|monitor|preview|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|curl|wget|python|java\/|go-http|okhttp|axios|node-fetch|libwww|httpclient|facebookexternalhit|whatsapp|telegram|discord|slack|twitter|linkedin|embedly|pinterest|redditbot|applebot|yandex|baidu|sogou|bingpreview|duckduck|semrush|ahrefs|mj12|dotbot|petal|bytespider|gptbot|claudebot|perplexity|amazonbot|ccbot/i;

// networks real phone and home visitors do not come from
const DC = /amazon|aws|google|microsoft|azure|digitalocean|linode|hetzner|ovh|vultr|oracle|alibaba|tencent|scaleway|contabo|leaseweb|choopa|cloudflare|fastly|akamai|datacamp|m247|hostinger/i;

const enc = new TextEncoder();
const esc = s => String(s == null ? '' : s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join('');
}

const CACHE = 'https://mbc.internal/';
async function seen(key, ttl) {
  const cache = caches.default, k = new Request(CACHE + key);
  if (await cache.match(k)) return true;
  await cache.put(k, new Response('1', { headers: { 'Cache-Control': 'max-age=' + ttl } }));
  return false;
}
async function remember(key, value, ttl) {
  await caches.default.put(new Request(CACHE + key),
    new Response(String(value), { headers: { 'Cache-Control': 'max-age=' + ttl } }));
}
async function recall(key) {
  const hit = await caches.default.match(new Request(CACHE + key));
  return hit ? await hit.text() : null;
}

async function tg(env, method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.CHAT_ID, parse_mode: 'HTML', ...payload })
  });
  return r.ok ? (await r.json()).result : null;
}

// total MaroBC.apk downloads across every release
async function apkTotal(env, force) {
  if (!force) { const c = await recall('apk'); if (c !== null) return Number(c); }
  const h = { 'User-Agent': 'mbc-insight', 'Accept': 'application/vnd.github+json' };
  if (env.GH_TOKEN) h.Authorization = 'Bearer ' + env.GH_TOKEN;
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, { headers: h });
  if (!r.ok) return null;
  let n = 0;
  for (const rel of await r.json())
    for (const a of rel.assets || []) if (/\.apk$/i.test(a.name)) n += a.download_count || 0;
  await remember('apk', n, 600);
  return n;
}

function device(ua) {
  const os = /android/i.test(ua) ? 'Android' : /iphone|ipad|ipod/i.test(ua) ? 'iOS'
    : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac'
    : /linux/i.test(ua) ? 'Linux' : '?';
  const br = /edg\//i.test(ua) ? 'Edge' : /opr\/|opera/i.test(ua) ? 'Opera'
    : /samsungbrowser/i.test(ua) ? 'Samsung' : /firefox/i.test(ua) ? 'Firefox'
    : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : '?';
  return os + ' · ' + br;
}
function source(ref) {
  if (!ref) return null;
  try {
    const h = new URL(ref).hostname.replace(/^www\./, '');
    return h.endsWith('hakkanshah.github.io') ? null : h;
  } catch (e) { return null; }
}
function ord(n) {
  const t = n % 100;
  if (t >= 11 && t <= 13) return n + 'th';
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}
function human(sec) {
  if (sec < 60) return sec + 's';
  return Math.floor(sec / 60) + 'm ' + (sec % 60) + 's';
}
function line(cf, ua) {
  const where = [cf.city, cf.region, cf.country].filter(Boolean).join(', ') || 'unknown';
  const net = cf.asOrganization ? ' · ' + cf.asOrganization : '';
  return `🌍 ${esc(where)}${esc(net)}\n📱 ${esc(device(ua))}`;
}
function tail(s) {
  if (!s) return '';
  const bits = [];
  if (s.top != null) bits.push(`scroll ${s.top}%`);
  if (s.vid > 0) bits.push(s.vid >= 95 ? 'trailer pura dekha' : `trailer ${Math.round(s.vid)}%`);
  else if (s.vid === 0) bits.push('trailer chalaya');
  if (s.secs != null) bits.push(human(s.secs));
  return bits.length ? '\n📊 ' + esc(bits.join(' · ')) : '';
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = {
      'Access-Control-Allow-Origin': SITE,
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    if (url.pathname === '/stats') {
      const n = await apkTotal(env, false);
      return Response.json({ apk_downloads: n }, { headers: cors });
    }
    // /t — open this in a phone browser to see exactly what the Worker decides
    if (url.pathname === '/t') {
      const ua = req.headers.get('User-Agent') || '';
      const cf = req.cf || {};
      const isBot = BOTS.test(ua);
      const isDC = !!(cf.asOrganization && DC.test(cf.asOrganization));
      const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true,
        day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      let verdict;
      if (isBot) verdict = 'BLOCKED — your browser\'s user agent matched the bot list.';
      else if (isDC) verdict = 'BLOCKED — your network matched the datacenter list.';
      else {
        const r = await tg(env, 'sendMessage', { text:
          `🧪 <b>Self test</b>\n${line(cf, ua)}\n🕐 ${esc(when)}` });
        verdict = r ? 'OK — a test message was just sent to your Telegram.'
                    : 'FAILED — Telegram refused the message. Check BOT_TOKEN and CHAT_ID.';
      }
      return new Response(
        verdict + '\n\n' +
        'where   : ' + ([cf.city, cf.region, cf.country].filter(Boolean).join(', ') || 'unknown') + '\n' +
        'network : ' + (cf.asOrganization || 'unknown') + '\n' +
        'bot list: ' + (isBot ? 'MATCHED' : 'no') + '\n' +
        'dc list : ' + (isDC ? 'MATCHED' : 'no') + '\n' +
        'agent   : ' + ua + '\n',
        { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...cors } });
    }

    if (url.pathname !== '/e' || req.method !== 'POST')
      return new Response('ok', { headers: cors });

    // --- gate: only our own page, only a plausible browser
    const origin = req.headers.get('Origin') || '';
    if (origin && origin !== SITE) return new Response('no', { status: 403, headers: cors });
    const ua = req.headers.get('User-Agent') || '';
    if (!ua || BOTS.test(ua)) return new Response('ok', { headers: cors });

    const cf = req.cf || {};
    if (cf.asOrganization && DC.test(cf.asOrganization)) return new Response('ok', { headers: cors });

    const raw = await req.text();
    if (!raw || raw.length > MAXBODY) return new Response('ok', { headers: cors });
    let e; try { e = JSON.parse(raw); } catch (_) { return new Response('ok', { headers: cors }); }
    if (!e || !e.sid) return new Response('ok', { headers: cors });

    const ip = req.headers.get('CF-Connecting-IP') || '';
    const who = await sha(env.SALT + '|' + ip + '|' + ua);
    const sid = await sha(env.SALT + '|' + e.sid);
    const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true,
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

    if (e.t === 'download') {
      // one shout per session, however many times the button is hit
      if (await seen('dl.' + sid, 900)) return new Response('ok', { headers: cors });
      const total = await apkTotal(env, false);
      ctx.waitUntil(tg(env, 'sendMessage', { text:
        `🔥 <b>DOWNLOAD APK DABAYA</b>\n${line(cf, ua)}${tail(e.s)}\n` +
        (total == null ? '' : `📦 Ab tak <b>${total}</b> APK download\n`) +
        `🕐 ${esc(when)}`,
        disable_notification: false }));
      return new Response('ok', { headers: cors });
    }

    if (e.t === 'visit') {
      // same IP + browser again within the window: already announced, stay quiet
      if (await seen('v.' + who, DEDUPE)) return new Response('ok', { headers: cors });

      const n = Number(e.n) || 1;
      const back = n > 1 && e.first
        ? Math.max(0, Math.round((Date.now() - Number(e.first)) / 86400000)) : null;
      const src = source(e.ref);
      const head = n > 1 ? `🔁 <b>Wapas aaya</b> — ${ord(n)} visit` : `👀 <b>Naya visitor</b>`;
      const first = back === null ? '' :
        `\n📅 Pehli baar ${back === 0 ? 'aaj' : back === 1 ? 'kal' : back + ' din pehle'}`;
      const body = `${head}${first}\n${line(cf, ua)}` +
        `\n🔗 ${src ? esc(src) + ' se' : 'direct / link se'}` +
        `\n🕐 ${esc(when)}`;

      const msg = await tg(env, 'sendMessage', { text: body + tail(e.s), disable_notification: false });
      if (msg && msg.message_id) {
        await remember('m.' + sid, msg.message_id, 3600);
        await remember('b.' + sid, body, 3600);
      }
      return new Response('ok', { headers: cors });
    }

    if (e.t === 'update') {
      // fold the session summary into the message we already sent: no second ping
      const id = await recall('m.' + sid), body = await recall('b.' + sid);
      if (!id || !body) return new Response('ok', { headers: cors });
      ctx.waitUntil(tg(env, 'editMessageText',
        { message_id: Number(id), text: body + tail(e.s) }));
      return new Response('ok', { headers: cors });
    }

    return new Response('ok', { headers: cors });
  },

  async scheduled(event, env, ctx) {
    const total = await apkTotal(env, true);
    if (total == null) return;
    if (!env.MBC) return;                       // no KV bound: nothing to compare against
    const prev = Number(await env.MBC.get('apk_total'));
    await env.MBC.put('apk_total', String(total));
    if (prev && total > prev)
      await tg(env, 'sendMessage', { text:
        `📦 <b>+${total - prev} naya APK download</b>\nTotal ab <b>${total}</b>` });
  }
};
