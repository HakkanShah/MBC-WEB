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

## Setup A — from the Cloudflare dashboard, phone only

No terminal needed. Cloudflare builds this folder straight from GitHub and
redeploys on every push.

**1. Telegram bot.** In Telegram, talk to **@BotFather** -> `/newbot` -> pick a
name and a username ending in `bot`. It gives you a token like
`8123456789:AAH...`. Never paste that token into a chat or a commit.

**2. Chat id.** Send your new bot any message, then open
`https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and read
`result[0].message.chat.id`.

**3. Create the Worker from this repo.** At `dash.cloudflare.com` (free plan,
no card), go to **Workers & Pages** -> **Create application** -> **GitHub** ->
authorise -> pick `HakkanShah/MBC-WEB`. Then, before deploying:

| Field | Value |
|---|---|
| Worker name | `mbc-insight` — must match `name` in `wrangler.toml` or the build fails |
| Root directory | `analytics` |
| Build command | leave empty |
| Deploy command | `npx wrangler deploy` |

Select **Save and Deploy**. The Worker appears at
`https://mbc-insight.<your-subdomain>.workers.dev`. The cron trigger in
`wrangler.toml` is applied by the same deploy.

**4. Add the three secrets.** On the Worker: **Settings** -> under **Variables
and Secrets** select **Add** -> type **Secret** -> add each of these, then
**Deploy**:

| Variable name | Value |
|---|---|
| `BOT_TOKEN` | the BotFather token |
| `CHAT_ID` | the chat id from step 2 |
| `SALT` | any long random string, used to hash visitor IPs |

**5. Check it.** Open `https://mbc-insight.<your-subdomain>.workers.dev/stats`
in a browser: it should return `{"apk_downloads":27}` or similar.

**6. Switch the page on.** Put the Worker URL in `ENDPOINT` at the top of
`../insight.js` (no trailing slash) and push. That one line is the on/off
switch: leave it empty and the script does nothing at all.

**7. Optional — the "+N new downloads" ping.** It needs somewhere to remember
the previous total. On the Worker: **Settings** -> **Bindings** -> **Add** ->
**KV Namespace**, create or pick a namespace, and set the variable name to
`MBC`. Without this the hourly cron still runs but stays quiet, and the
running total still appears on every download message.

**8. Optional — a GitHub token.** Unauthenticated GitHub API calls are capped
at 60 an hour per IP, shared across Cloudflare. The cron needs 24 a day, so
this is rarely necessary; if the totals come back empty, add a `GH_TOKEN`
secret the same way as step 4, using a fine-grained token with no permissions.

## Setup B — from a terminal

```bash
cd analytics
npm install
npx wrangler login
npx wrangler secret put BOT_TOKEN
npx wrangler secret put CHAT_ID
npx wrangler secret put SALT
npx wrangler deploy
```

For the optional KV namespace: `npx wrangler kv namespace create MBC`, paste
the printed id into `wrangler.toml`, uncomment the three `kv_namespaces`
lines, and deploy again.

## Before you go live — say so on the site

The FAQ tells visitors that only GitHub sees their request details. Once the
Worker is on, that is no longer the whole story. Add this to the
*What stays private?* answer:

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
