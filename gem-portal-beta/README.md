# GEM & Co. portal beta: Worker wrapper

Deploys the static site from `gem-co-portal-beta.zip` as the Worker `gem-co-portal-beta`:
https://gem-co-portal-beta.jakemlee01.workers.dev

- `/` is Version B (full site plus member portal); `/launch/` is Version A.
- `public/` is an exact copy of the zip's `public/` folder (the site files, all invented sample data). Edit the site there.

## Why a wrapper

The zip's own `wrangler.jsonc` uses Workers static assets. Its upload step fails from Claude's cloud sessions (401 on `workers/assets/upload`), so this wrapper packs `public/` into the Worker script instead:

- `bundle.mjs` reads a `public/` folder and writes `files.js` (generated, not committed). It skips `_headers` and `_redirects`.
- `worker.js` serves `files.js` like static assets would: `/launch` redirects to `/launch/`, `/x.html` and `/x/index.html` redirect to the clean URL, and unknown paths get the nearest `404.html` with status 404.
- Every response, 404s and redirects included, carries the `public/_headers` rules: `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. If `_headers` changes, update `HEADERS` in `worker.js` to match.

## Redeploy

From this folder:

```bash
node bundle.mjs ./public
npx wrangler@4 deploy
```

The script must stay under 3 MB gzipped (Workers Free plan); it is about 1.3 MB now.

On your own computer you can instead deploy the original zip directly: `cd gem-co-portal-beta && npx wrangler@4 deploy`. That uses static assets and the zip's own `_headers` file. Either way the Worker name is `gem-co-portal-beta`; `gem-co-launch` and `gem-co-vision` are separate and are not touched.

## Check locally

```bash
node bundle.mjs ./public
npx wrangler@4 dev --port 8831
curl -sI localhost:8831/ | grep -i robots
```
