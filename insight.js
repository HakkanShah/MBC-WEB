/*! MARO BC — visit insight.
    Anonymous: no cookies, no ad network, no third party. One POST to your own
    Cloudflare Worker, which relays a message to your Telegram and keeps nothing.
    Switch it on by pasting your Worker URL into ENDPOINT below. */
(function () {
  'use strict';

  var ENDPOINT = 'https://mbc-insight.hakkanparbej.workers.dev';
  var WINDOW   = 30 * 60 * 1000; // a reload inside this window is the SAME visit

  if (!ENDPOINT) return;                        // not configured yet
  if (navigator.webdriver) return;              // automated browser
  if (navigator.globalPrivacyControl) return;   // visitor asked not to be measured

  if (document.prerendering) {
    document.addEventListener('prerenderingchange', boot, { once: true });
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else { boot(); }

  function rid() {
    var a = new Uint8Array(8);
    (self.crypto || {}).getRandomValues ? crypto.getRandomValues(a)
      : a.forEach(function (_, i) { a[i] = Math.random() * 256 | 0; });
    return Array.from(a, function (b) { return (b + 256).toString(16).slice(1); }).join('');
  }
  function load() { try { return JSON.parse(localStorage.getItem('mbc.v') || 'null'); } catch (e) { return null; } }
  function save(r) { try { localStorage.setItem('mbc.v', JSON.stringify(r)); } catch (e) {} }

  function post(body, beacon) {
    var s = JSON.stringify(body);
    // text/plain keeps it a simple CORS request: no preflight, works from sendBeacon
    if (beacon && navigator.sendBeacon) {
      try { if (navigator.sendBeacon(ENDPOINT + '/e', new Blob([s], { type: 'text/plain' }))) return; } catch (e) {}
    }
    try { fetch(ENDPOINT + '/e', { method: 'POST', body: s, keepalive: true, mode: 'cors',
                                   headers: { 'Content-Type': 'text/plain' } }).catch(function () {}); } catch (e) {}
  }

  function boot() {
    var now = Date.now();
    var rec = load();
    if (!rec || !rec.id) rec = { id: rid(), first: now, last: 0, n: 0 };

    var isVisit = (now - rec.last) > WINDOW;   // false when it is a reload or a second tab
    var sid     = rec.id + '.' + (isVisit ? now : rec.last);
    if (isVisit) rec.n = (rec.n || 0) + 1;
    rec.last = now; save(rec);

    var t0 = now, top = 0, vid = document.getElementById('reel');
    var played = false, watched = 0, done = false, lastKey = '';

    // keep the session warm, so a reload after a long read is still the same visit
    setInterval(function () { if (!document.hidden) { rec.last = Date.now(); save(rec); } }, 20000);

    function depth() {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      return h > 0 ? Math.min(100, Math.round((window.scrollY / h) * 100)) : 100;
    }
    function dwell() { return Math.round((Date.now() - t0) / 1000); }
    function stats() {
      return { top: top, secs: dwell(), vid: played ? Math.round(watched) : -1 };
    }

    // ---- the visit ping waits for a sign of a human: bots and prefetchers never get here
    var armed = false, seen = 0, shownAt = document.hidden ? 0 : Date.now(), tick;
    function shown() { return seen + (shownAt ? Date.now() - shownAt : 0); }
    function human(leaving) {
      if (armed) return; armed = true;
      off(); clearInterval(tick);
      if (!isVisit) return;                     // reload: counted, not announced
      var pl = { t: 'visit', sid: sid, n: rec.n, first: rec.first, ref: document.referrer || '',
                 scr: innerWidth + 'x' + innerHeight, lang: navigator.language || '',
                 tz: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || '' };
      if (leaving) pl.s = stats();              // opened and left again: send what we have
      post(pl, !!leaving);
    }
    // a wrapper: an event listener would pass the event itself as `leaving`, and a
    // pointer event on a tab nobody can see is never a person
    function wake() { if (!document.hidden) human(); }
    var EV = ['pointerdown', 'touchstart', 'keydown', 'scroll', 'wheel', 'click', 'pointermove'];
    function on()  { EV.forEach(function (e) { addEventListener(e, wake, { passive: true }); }); }
    function off() { EV.forEach(function (e) { removeEventListener(e, wake); }); }
    on();
    // three seconds of a genuinely visible tab is a person too. Counted from the
    // clock, not from ticks, because a background tab has its timers throttled.
    tick = setInterval(function () { if (!document.hidden && shown() >= 3000) human(); }, 400);

    // ---- scroll depth
    addEventListener('scroll', function () {
      var d = depth(); if (d > top) top = d;
      if (top >= 50 && lastKey !== '50' && top < 95) { lastKey = '50'; update(); }
      if (top >= 95 && lastKey !== '95') { lastKey = '95'; update(); }
    }, { passive: true });

    // ---- trailer
    if (vid) {
      vid.addEventListener('play', function () { if (!played) { played = true; update(); } }, { once: false });
      vid.addEventListener('timeupdate', function () {
        if (vid.duration) watched = Math.max(watched, (vid.currentTime / vid.duration) * 100);
      });
      vid.addEventListener('ended', function () { watched = 100; update(); });
    }

    // ---- the one that matters
    var dl = document.getElementById('download');
    if (dl) dl.addEventListener('click', function () {
      post({ t: 'download', sid: sid, n: rec.n, s: stats() }, true);
    });

    function update() {
      if (!armed || !isVisit) return;
      post({ t: 'update', sid: sid, s: stats() }, true);
    }
    // opened, looked for a second, switched away: still a visit worth knowing about
    function leave() {
      if (shownAt) { seen += Date.now() - shownAt; shownAt = 0; }
      if (!armed) { if (seen >= 900) { human(true); done = true; } return; }
      if (!done) { done = true; update(); }
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) leave();
      else if (!shownAt) shownAt = Date.now();
    });
    addEventListener('pagehide', leave);
  }
})();
