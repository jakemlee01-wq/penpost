# GEM & Co. website

Built from the "GEM & Co. Website" design canvas. Two sites, one codebase:

| Site | Design page | Live link | Pages |
|---|---|---|---|
| Version A · Launch site | `design/Main.dc.html`, `design/A-*` | https://gem-co-launch.jakemlee01.workers.dev | Home, gemCOACH, gemCOLLECTIVE, gemCONSULT, About, Contact |
| Version B · Full vision | `design/B-*` | https://gem-co-vision.jakemlee01.workers.dev | Home, gemCAREER, gemSERV, gemCOACH, gemCOLLECTIVE, gemCONSULT, About, Contact |

Each page carries the desktop and the phone design; `src/dc.js` shows the phone one below 760px wide and runs the season picker, the phone menu and the forms.

## Forms

The contact forms post to `/api/contact` and the newsletter sign-up to `/api/subscribe`. Both go into the `submissions` table of the D1 database `gem-co` (column `site` is `launch` or `vision`). Read them in the Cloudflare dashboard (Storage & Databases → D1 → gem-co → Console) or with:

```bash
npx wrangler d1 execute gem-co --remote -c gem-site/wrangler.launch.toml \
  --command "select * from submissions order by id desc"
```

## Change and redeploy

Edit the files in `design/` (or re-export them from the canvas), then from `gem-site/`:

```bash
node build.mjs && node bundle.mjs
npx wrangler deploy -c wrangler.launch.toml
npx wrangler deploy -c wrangler.vision.toml
```

The pages are bundled into the Worker (`bundle.mjs`) instead of using Workers static assets.
