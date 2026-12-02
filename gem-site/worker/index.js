// Serves one GEM & Co. site (pages bundled into worker/gen by bundle.mjs) and takes its form posts.
// Submissions land in the D1 table `submissions`; SITE says which version sent them.
const MAX = { name: 200, email: 320, organization: 200, branch: 60, message: 5000, page: 200 };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function clean(v, max) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function decode(f) {
  if (f.text !== undefined) return f.text;
  const bin = atob(f.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function serve(files, url) {
  let path = decodeURIComponent(url.pathname);
  if (!path.endsWith('/') && files[path + '/index.html']) {
    return Response.redirect(new URL(path + '/' + url.search, url).toString(), 301);
  }
  if (path.endsWith('/')) path += 'index.html';
  const f = files[path];
  if (!f) {
    return new Response('<!doctype html><meta charset="utf-8"><title>Not found</title><p style="font-family:system-ui;padding:32px">Page not found. <a href="/">Go to the home page</a>.</p>', {
      status: 404, headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
  const cache = f.type.startsWith('text/html') ? 'public, max-age=300' : 'public, max-age=86400';
  return new Response(decode(f), { headers: { 'content-type': f.type, 'cache-control': cache } });
}

export function makeHandler(files) {
  return {
    fetch: (request, env) => handle(request, env, files),
  };
}

async function handle(request, env, files) {
    const url = new URL(request.url);
    if (url.pathname === '/api/contact' || url.pathname === '/api/subscribe') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
      const kind = url.pathname === '/api/contact' ? 'contact' : 'newsletter';
      const f = {};
      for (const k of Object.keys(MAX)) f[k] = clean(body[k], MAX[k]);
      if (!EMAIL.test(f.email)) return json({ error: 'a valid email is required' }, 400);
      if (kind === 'contact' && (!f.name || !f.message)) return json({ error: 'name and message are required' }, 400);
      await env.DB.prepare(
        'INSERT INTO submissions (site, kind, name, email, organization, branch, message, page, created_at) VALUES (?,?,?,?,?,?,?,?,?)'
      ).bind(env.SITE, kind, f.name, f.email, f.organization, f.branch, f.message, f.page, new Date().toISOString()).run();
      return json({ ok: true });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('method not allowed', { status: 405 });
    return serve(files, url);
}
