import { writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const catalogueDir = resolve(import.meta.dirname, 'catalogue');

/** Dev only: lets the viewer's YAML editor write a catalogue file back to disk. */
function saveCatalogue(): Plugin {
  return {
    name: 'osw-save-catalogue',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__osw/save', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const { path, text } = JSON.parse(body) as { path: string; text: string };
            const target = resolve(catalogueDir, path);
            if (!target.startsWith(catalogueDir + sep) || !target.endsWith('.yaml')) throw new Error('Only catalogue YAML files can be saved');
            writeFileSync(target, text, 'utf8');
            res.statusCode = 200;
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end((e as Error).message);
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveCatalogue()],
  server: {
    host: '127.0.0.1',
    port: 4200,
    // Files written from Windows into the WSL file system don't always raise file events:
    // poll, so new catalogue files show up on reload.
    watch: { usePolling: true, interval: 1000, ignored: ['**/node_modules/**', '**/dist/**', '**/.git/**'] },
  },
  build: {
    // Inline material maps so the offline viewer is one self-contained file.
    assetsInlineLimit: 1024 * 1024,
    chunkSizeWarningLimit: 8000,
    target: 'es2022',
    // The Pages build (docs/PUBLISHING.md) also builds the Explorer; the default build is the
    // viewer alone, which the offline export inlines.
    ...(process.env.OSW_PAGES ? { rollupOptions: { input: { index: resolve(import.meta.dirname, 'index.html'), explorer: resolve(import.meta.dirname, 'explorer.html') } } } : {}),
  },
});
