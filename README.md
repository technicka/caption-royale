# Caption Royale — deploy guide

This is a plain static site (`index.html`) plus one serverless function
(`api/kv.js`) that reads/writes a Redis store. No build step, no framework —
Vercel deploys this as-is.

## What changed from the Claude artifact version

The app used to store data via `window.storage`, which only exists inside
Claude.ai's artifact sandbox. Every place that called `window.storage` has
been swapped to call `/api/kv` instead, which is now backed by real Redis.
The app logic itself — rooms, passwords, voting, the filter, everything — is
completely unchanged.

## 1. Push this to GitHub (recommended) or deploy directly

**Option A — GitHub (recommended, gives you auto-deploys on every push):**
```bash
git init
git add .
git commit -m "Caption Royale v1"
gh repo create caption-royale --private --source=. --push
```
Then in the Vercel dashboard: **Add New → Project → Import** your repo.

**Option B — deploy straight from this folder without GitHub:**
```bash
npm install -g vercel   # if you don't have it
vercel login
vercel --prod
```
Follow the prompts (link to a new project, accept defaults — no build
command needed).

## 2. Connect Redis (this is the part that changed since "Vercel KV")

Vercel KV as a standalone product was sunset in Dec 2024. Redis now comes
through the **Marketplace**:

1. In your Vercel project → **Storage** tab → **Marketplace**
2. Search **Redis**, pick **Upstash** (the standard option, generous free tier)
3. Create a database, connect it to this project
4. Vercel automatically injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`
   into your project's environment variables — you don't need to copy
   anything manually

`api/kv.js` already reads those exact variable names (with a fallback to
`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` if you ever connect
Upstash directly instead of through the Marketplace).

**Redeploy after connecting Redis** so the new env vars take effect
(Vercel dashboard → Deployments → ⋯ → Redeploy, or just `vercel --prod` again).

## 3. (Optional) Lock the API down a notch

By default `api/kv.js` is open to anyone who finds the URL — same trust
level as the teacher passwords already baked into the app (visible in page
source either way, nothing here is "secure" in a strict sense). If you want
one extra speed bump against bots/scrapers hammering your Redis quota:

1. Vercel project → Settings → Environment Variables → add
   `API_SHARED_SECRET` = any random string
2. Redeploy
3. In `index.html`, find this line near the top of the `<body>`:
   ```js
   window.__CAPTION_ROYALE_API_SECRET__ = '';
   ```
   Replace `''` with the same string, redeploy again.

This is optional — skip it entirely for tonight if you just want it live.

## 4. Test it

Once deployed, Vercel gives you a URL like `caption-royale.vercel.app`.
Open it, hit "Judge Mode Unlocked," log in with one of the two teacher
passwords, start a room, and try submitting/voting from a second
browser tab (or your phone) to confirm the Redis round-trip works.

## 5. Point your real domain at it

Once `captionroyale.com` is registered:
Vercel project → Settings → Domains → add `captionroyale.com` → follow the
DNS instructions (usually just an A record or CNAME at your registrar).

## Known limitations, carried over from the artifact version

- **No real accounts.** Both teacher passwords are shared secrets, visible
  in the page source to anyone who looks. Fine for keeping casual crossover
  out; not real access control. A proper multi-teacher rollout later would
  want real auth (e.g. NextAuth or Clerk) — a bigger lift, intentionally
  skipped for tonight's deadline.
- **Vote de-duplication is per-browser-session**, not per-login — a refresh
  technically allows a re-vote. Same tradeoff as before.
- **The word filter is English/Spanish, keyword-based** — not comprehensive,
  not a replacement for the teacher approval queue.
- **`redis.scan` in `api/kv.js`** is a straightforward SCAN loop — fine at
  classroom scale (dozens to low hundreds of keys per room). If this ever
  needs to support hundreds of concurrent rooms with thousands of keys,
  switch prefix-listing to a maintained Redis SET index instead of SCAN.
