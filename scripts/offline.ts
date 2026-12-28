/**
 * Turns the production build (dist/) into one self-contained HTML file that opens without a
 * server: dist/openSwissWorld-viewer.html. Run: npm run offline
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './node-catalogue.ts';

const dist = join(ROOT, 'dist');
let html = readFileSync(join(dist, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet"[^>]*href="\/?([^"]+)"[^>]*>/g, (_, href: string) => `<style>\n${readFileSync(join(dist, href), 'utf8')}\n</style>`);
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
html = html.replace(/<script type="module"[^>]*src="\/?([^"]+)"[^>]*><\/script>/g, (_, src: string) => {
  // A literal "</script>" inside the code would end the tag early.
  const code = readFileSync(join(dist, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${code}\n</script>`;
});

const out = join(dist, 'openSwissWorld-viewer.html');
writeFileSync(out, html);
console.log(`${out} (${(html.length / 1e6).toFixed(1)} MB)`);
