// Packs a public/ folder into files.js (read-only; the source folder is not changed).
// Usage: node bundle.mjs <path-to-public>
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
const root = process.argv[2];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const walk = (d) => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
const files = {};
for (const f of walk(root)) {
  const rel = '/' + relative(root, f).split('\\').join('/');
  if (rel === '/_headers' || rel === '/_redirects') continue; // config files, never served
  const type = TYPES[extname(f).toLowerCase()] || 'application/octet-stream';
  const textual = /^(text\/|application\/json|image\/svg)/.test(type);
  files[rel] = textual ? { type, text: readFileSync(f, 'utf8') } : { type, b64: readFileSync(f).toString('base64') };
}
writeFileSync('files.js', `export default ${JSON.stringify(files)};\n`);
console.log(`files.js: ${Object.keys(files).length} files`);
