# MARO BC — visit insight

Telegram pings for the landing page. No database, no analytics company, no cookies.

```
browser (insight.js)  ->  Cloudflare Worker  ->  your Telegram
```

The Worker holds the bot token, so it never reaches the page source. The page
only ever talks to your own Worker.

## What you get

| When | Message |
|---|---|
| A real person opens the page | `👀 Naya visitor` — city, network, device, where they came from |
| They scroll / play the trailer / leave | **the same message updates** — scroll %, trailer %, time on page |
| They come back later | `🔁 Wapas aaya — 4th visit`, and when they first came |
| They press DOWNLOAD APK | `🔥 DOWNLOAD APK DABAYA` + the running download total |
| Every hour, if the count moved | `📦 +2 naya APK download` from the GitHub release counts |

One message per visitor, not one per event. `GET /stats` returns the download
total as JSON.

## What is filtered out

- **Bots**: a long user-agent deny list (crawlers, link previewers, headless
  browsers, HTTP libraries), plus requests from datacenter networks (AWS,
  Google Cloud, Hetzner…), which real phone and home visitors never use.
- **Anything that never acts like a person**: the visit ping only fires after a
  real pointer move, touch, scroll or keypress — or ten seconds with the tab
  actually visible. Prefetchers and most headless runs never get that far.
- **Reloads and second tabs**: `insight.js` keeps a visit id in `localStorage`
  with a 30-minute window. Reload, open a second tab, come back after five
  minutes — all one visit, one message.
- **Cleared storage and incognito**: the Worker also drops a repeat from the
  same `hash(IP + user agent)` within 30 minutes. The IP is salted and hashed
  immediately and the raw address is never stored or sent to Telegram.

Come back after the window and you are announced again, as a returning visitor.
That is the behaviour you asked for: recurring visits yes, reloads no.

## Setup (about ten minutes)

**1. Make the bot.** In Telegram talk to **@BotFather** → `/newbot` → choose a
name. It gives you a token like `8123456789:AAH…`. Keep it off-screen.

**2. Get your chat id.** Send your new bot any message, then open
`https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and read
`result[0].message.chat.id`. For a group, add the bot to the group first; group
ids start with `-100`.

**3. Deploy the Worker.**

```bash
cd analytics
npx wrangler login
npx wrangler secret put BOT_TOKEN     # paste the BotFather token
npx wrangler secret put CHAT_ID       # paste the chat id
npx wrangler secret put SALT          # any long random string, e.g. openssl rand -hex 32
npx wrangler deploy
```

Wrangler prints the URL, something like
`https://mbc-insight.<your-subdomain>.workers.dev`.

**4. Switch the page on.** Put that URL in `ENDPOINT` at the top of
`../insight.js`, commit, push. That one line is the on/off switch — leave it
empty and the script does nothing at all.

**5. Optional — "+N new downloads" pings.**

```bash
npx wrangler kv namespace create MBC
```

Paste the id into `wrangler.toml`, uncomment the three `kv_namespaces` lines,
`npx wrangler deploy` again. Without this the hourly cron still runs but stays
quiet, and the running total still appears on every download message.

**6. Optional — a GitHub token.** Unauthenticated GitHub API calls are capped at
60 an hour per IP, shared across Cloudflare. The cron only needs 24 a day, so
this is rarely necessary, but if the totals start coming back empty:
`npx wrangler secret put GH_TOKEN` with a fine-grained token that has no
permissions at all (public read is enough).

**7. Required before you go live — say so on the site.** The FAQ currently tells
visitors that only GitHub sees their request details. Once the Worker is on,
that is no longer the whole story. Add this to the *What stays private?* answer:

> This site also sends an anonymous visit note to a private endpoint I own:
> country, network, device type, where you came from, how far you scrolled and
> whether you played the trailer. Your IP address is hashed the moment it
> arrives and the raw address is never stored. No cookies, no ad networks, no
> third-party analytics, and nothing that identifies you.

## What it cannot do

- **People who block scripts are invisible.** Ad blockers, Brave's shields and
  Firefox strict mode will stop the request. Every client-side measurement has
  this hole; there is no way around it on a static site.
- **Same person, different device or browser** counts as a new visitor.
- **The de-duplication cache is per Cloudflare location.** Someone whose two
  requests land in different cities inside the window could be announced twice.
  Rare, and it costs nothing when it happens.
- **A download *click* is not a download.** The click message is instant; the
  hourly `📦` message comes from GitHub's real per-asset counts, which is the
  number to trust.

## Running the tests

Run `node worker.test.mjs` from this folder. It stubs the Workers cache,
Telegram and GitHub, then drives sixteen cases: bot filtering, the dedupe
window, message editing, ordinals, the download shout and the cron.

## Cost

Cloudflare Workers free plan: 100,000 requests a day, cron included, no card.
A visit costs two or three requests.
