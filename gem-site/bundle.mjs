// Packs dist/<a|b> into worker/gen/<a|b>.js so each Worker serves its pages without the asset upload step.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css; charset=utf-8' };
const walk = (d) => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
mkdirSync('worker/gen', { recursive: true });
for (const key of ['a', 'b']) {
  const root = join('dist', key);
  const files = {};
  for (const f of walk(root)) {
    const type = TYPES[extname(f)] || 'application/octet-stream';
    const text = type.startsWith('text/') || type === 'image/svg+xml';
    files['/' + relative(root, f).split('\\').join('/')] = text
      ? { type, text: readFileSync(f, 'utf8') }
      : { type, b64: readFileSync(f).toString('base64') };
  }
  writeFileSync(`worker/gen/${key}.js`, `export default ${JSON.stringify(files)};\n`);
  console.log(`worker/gen/${key}.js: ${Object.keys(files).length} files`);
}
