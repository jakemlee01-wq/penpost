// gem-co-portal-beta: serves the bundled static files (files.js) the way Workers static assets would,
// with html_handling "auto-trailing-slash" and not_found_handling "404-page".
import files from './files.js';

// The rules from public/_headers (path "/*"), added to every response.
const HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const bodies = new Map();
function body(path) {
  const f = files[path];
  if (f.text !== undefined) return f.text;
  if (!bodies.has(path)) {
    const bin = atob(f.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    bodies.set(path, bytes);
  }
  return bodies.get(path);
}

function respond(status, path, extra = {}, head = false) {
  const h = new Headers(HEADERS);
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  if (path) {
    h.set('Content-Type', files[path].type);
    h.set('Cache-Control', path.endsWith('.html') ? 'public, max-age=0, must-revalidate' : 'public, max-age=3600');
  }
  return new Response(head || !path ? null : body(path), { status, headers: h });
}

function redirect(url, pathname) {
  return respond(307, null, { Location: pathname + url.search });
}

// Nearest 404.html walking up from the requested path, as 404-page handling does.
function notFound(pathname, head) {
  const parts = pathname.split('/').slice(1, -1);
  for (let i = parts.length; i >= 0; i--) {
    const p = '/' + parts.slice(0, i).map((s) => s + '/').join('') + '404.html';
    if (files[p]) return respond(404, p, {}, head);
  }
  return respond(404, null, { 'Content-Type': 'text/plain; charset=utf-8' });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const head = request.method === 'HEAD';
    if (request.method !== 'GET' && !head) return respond(405, null, { Allow: 'GET, HEAD' });
    let p;
    try { p = decodeURIComponent(url.pathname); } catch { return notFound('/', head); }

    // auto-trailing-slash: canonical URLs drop index.html / .html
    if (p.endsWith('/index.html') && files[p]) return redirect(url, p.slice(0, -'index.html'.length));
    if (p.endsWith('.html') && files[p]) return redirect(url, p.slice(0, -'.html'.length));

    if (p.endsWith('/')) {
      if (files[p + 'index.html']) return respond(200, p + 'index.html', {}, head);
      if (p !== '/' && files[p.slice(0, -1) + '.html']) return redirect(url, p.slice(0, -1));
      return notFound(p, head);
    }
    if (files[p]) return respond(200, p, {}, head);
    if (files[p + '.html']) return respond(200, p + '.html', {}, head);
    if (files[p + '/index.html']) return redirect(url, p + '/');
    return notFound(p, head);
  },
};
