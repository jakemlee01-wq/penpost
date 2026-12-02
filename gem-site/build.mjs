// Builds the two GEM & Co. sites from the design files in design/.
//   dist/a  Version A, launch site
//   dist/b  Version B, full vision
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const design = (f) => readFileSync(join(here, 'design', f), 'utf8');

const SITES = {
  a: {
    pages: [
      { route: '/', desk: 'Main', phone: 'A-Home-Phone' },
      { route: '/coach/', desk: 'A-Coach', phone: 'A-Coach-Phone' },
      { route: '/collective/', desk: 'A-Collective', phone: 'A-Collective-Phone' },
      { route: '/consult/', desk: 'A-Consult', phone: 'A-Consult-Phone' },
      { route: '/about/', desk: 'A-About', phone: 'A-About-Phone' },
      { route: '/contact/', desk: 'A-Contact', phone: 'A-Contact-Phone' },
    ],
  },
  b: {
    pages: [
      { route: '/', desk: 'B-Home', phone: 'B-Home-Phone' },
      { route: '/career/', desk: 'B-Career', phone: 'B-Career-Phone' },
      { route: '/serv/', desk: 'B-Serv', phone: 'B-Serv-Phone' },
      { route: '/coach/', desk: 'B-Coach', phone: 'B-Coach-Phone' },
      { route: '/collective/', desk: 'B-Collective', phone: 'B-Collective-Phone' },
      { route: '/consult/', desk: 'B-Consult', phone: 'B-Consult-Phone' },
      { route: '/about/', desk: 'B-About', phone: 'B-About-Phone' },
      { route: '/contact/', desk: 'B-Contact', phone: 'B-Contact-Phone' },
    ],
  },
};

const DESCRIPTION =
  'GEM & Co. connects women in every phase of life to growth-based, empowering and meaningful opportunities and resources. Based in the Twin Cities.';

function between(src, start, end) {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i + start.length);
  if (i < 0 || j < 0) throw new Error(`missing ${start} … ${end}`);
  return src.slice(i + start.length, j);
}

function rewrite(text, routeOf) {
  return text
    .replace(/([A-Za-z-]+)\.dc\.html/g, (m, name) => {
      const r = routeOf[name];
      if (!r) throw new Error(`unknown link ${m}`);
      return r;
    })
    .replace(/\/_blob\/42348a6e1a7947b4c66235ffe8edb3fc/g, '/img/greta.jpg');
}

function parse(file, routeOf) {
  const src = design(file + '.dc.html');
  const title = between(src, '<title>', '</title>');
  const helmet = between(src, '<helmet>', '</helmet>');
  const body = between(src, '</helmet>', '</x-dc>');
  let script = between(src, 'data-dc-script', '</script>');
  script = script.slice(script.indexOf('>') + 1);
  const send = "send: (e) => { stop(e); this.setState({ sent: true }); }";
  const sendNl = "sendNl: (e) => { stop(e); this.setState({ nlSent: true }); }";
  if (!script.includes(send) || !script.includes(sendNl)) throw new Error(`${file}: form handlers changed`);
  script = script
    .replace(send, "send: (e) => { stop(e); this.submitForm(e, '/api/contact', 'sent'); }")
    .replace(sendNl, "sendNl: (e) => { stop(e); this.submitForm(e, '/api/subscribe', 'nlSent'); }");
  return {
    title,
    helmet: rewrite(helmet, routeOf),
    body: rewrite(body, routeOf).trim(),
    script: rewrite(script, routeOf).trim(),
  };
}

const runtime = readFileSync(join(here, 'src/dc.js'), 'utf8');

for (const [key, site] of Object.entries(SITES)) {
  const out = join(here, 'dist', key);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'public'), out, { recursive: true });
  writeFileSync(join(out, 'dc.js'), runtime);

  const routeOf = {};
  for (const p of site.pages) { routeOf[p.desk] = p.route; routeOf[p.phone] = p.route; }

  for (const p of site.pages) {
    const d = parse(p.desk, routeOf);
    const ph = parse(p.phone, routeOf);
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${d.title}</title>
<meta name="description" content="${DESCRIPTION}">
<meta property="og:title" content="${d.title}">
<meta property="og:description" content="${DESCRIPTION}">
<meta property="og:image" content="/img/greta.jpg">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${d.helmet.trim()}
</head>
<body>
<div id="app"></div>
<noscript><p style="font-family:system-ui,sans-serif;padding:24px">Please turn on JavaScript to view this site.</p></noscript>
<template id="tpl-desktop">${d.body}</template>
<template id="tpl-phone">${ph.body}</template>
<script src="/dc.js"></script>
<script>
${d.script}
mountDC(Component);
</script>
</body>
</html>
`;
    const dir = join(out, p.route);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
  }
  console.log(`built dist/${key}: ${site.pages.map((p) => p.route).join(' ')}`);
}
